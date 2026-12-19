import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type {
  Account,
  AccountTypeIconKey,
  AccountTypeItem,
  BudgetItem,
  CategoryKey,
  CategoryLimits,
  CurrencyCode,
  DefaultAccountType,
  Deposit,
  Expense,
  MonthlyBudget,
  UserWorkspace,
} from '../types/budget';
import {
  ACCOUNT_TYPES_CATEGORY_KEY,
  ACCOUNT_TYPES_SENTINEL_MONTH,
  ACCOUNT_TYPE_MAP_CATEGORY_KEY,
  ACCOUNT_TYPE_MAP_SENTINEL_MONTH,
  DEFAULT_ACCOUNT_TYPES,
  DEFAULT_CATEGORY_LIMITS,
  toBaseAccountType,
} from '../utils/formatters';
import { VALIDATION_LIMITS } from '../types/budget';

export const LOCAL_GUEST_UID = '__local_guest__';
const LOCAL_GUEST_STORAGE_KEY = 'grihakosh_local_guest_v1';

export function isLocalGuest(uid: string): boolean {
  return uid === LOCAL_GUEST_UID;
}

export function getLocalGuestBackupSnapshot(): {
  hasData: boolean;
  totalRecords: number;
  workspace: { familyName: string; currency: CurrencyCode };
  accounts: Omit<Account, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  budgets: Omit<MonthlyBudget, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  budgetItems: Omit<BudgetItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  expenses: Omit<Expense, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  deposits: Omit<Deposit, 'ownerId' | 'createdAt'>[];
} {
  const store = readLocalStore();
  const accounts = store.accounts.map(({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest);
  const budgets = store.budgets.map(({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest);
  const budgetItems = store.budgetItems.map(
    ({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest,
  );
  const expenses = store.expenses.map(({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest);
  const deposits = store.deposits.map(({ ownerId: _o, createdAt: _c, ...rest }) => rest);
  const totalRecords = accounts.length + budgets.length + expenses.length + deposits.length;
  return {
    hasData: totalRecords > 0,
    totalRecords,
    workspace: {
      familyName: store.workspace?.familyName || 'আমার পরিবার',
      currency: store.workspace?.currency || 'BDT',
    },
    accounts,
    budgets,
    budgetItems,
    expenses,
    deposits,
  };
}

interface LocalGuestStoreData {
  workspace: UserWorkspace | null;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  deposits: Deposit[];
}

function createEmptyLocalStore(): LocalGuestStoreData {
  return {
    workspace: null,
    accounts: [],
    budgets: [],
    budgetItems: [],
    expenses: [],
    deposits: [],
  };
}

let inMemoryLocalStore: LocalGuestStoreData | null = null;
const localGuestListeners = new Set<() => void>();
let localStorageSyncBound = false;

function ensureStorageSyncListener(): void {
  if (localStorageSyncBound || typeof window === 'undefined') return;
  localStorageSyncBound = true;
  window.addEventListener('storage', (e) => {
    if (e.key === LOCAL_GUEST_STORAGE_KEY) {
      inMemoryLocalStore = null;
      for (const listener of localGuestListeners) {
        listener();
      }
    }
  });
}

function readLocalStore(): LocalGuestStoreData {
  ensureStorageSyncListener();
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(LOCAL_GUEST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalGuestStoreData>;
        const normalized: LocalGuestStoreData = {
          workspace: parsed.workspace ?? null,
          accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
          budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
          budgetItems: Array.isArray(parsed.budgetItems) ? parsed.budgetItems : [],
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
        };
        inMemoryLocalStore = normalized;
        return normalized;
      }
    } catch {
      // Fallback to in-memory copy when localStorage is unavailable or corrupted
    }
  }
  if (!inMemoryLocalStore) {
    inMemoryLocalStore = createEmptyLocalStore();
  }
  return inMemoryLocalStore;
}

function writeLocalStore(next: LocalGuestStoreData): void {
  inMemoryLocalStore = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_GUEST_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy mode errors; inMemoryLocalStore stays intact
    }
  }
  for (const listener of localGuestListeners) {
    listener();
  }
}

function subscribeLocalStore(onUpdate: () => void): Unsubscribe {
  ensureStorageSyncListener();
  localGuestListeners.add(onUpdate);
  return () => {
    localGuestListeners.delete(onUpdate);
  };
}

function generateLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

const OFFLINE_LOCAL_COMMIT_GRACE_MS = 60;
const ONLINE_WRITE_ACK_TIMEOUT_MS = 3500;

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function isOfflineFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  const msg = (error as { message?: string }).message?.toLowerCase() || '';
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('offline') ||
    msg.includes('failed to get document')
  );
}

async function getDocCacheFirst(
  ref: DocumentReference<DocumentData>,
): Promise<DocumentSnapshot<DocumentData> | null> {
  try {
    const cached = await getDocFromCache(ref);
    return cached;
  } catch {
    if (!isBrowserOnline()) {
      return null;
    }
    try {
      return await getDoc(ref);
    } catch (err) {
      if (isOfflineFirestoreError(err)) {
        return null;
      }
      throw err;
    }
  }
}

async function commitWrite(
  writePromise: Promise<unknown>,
  operationType: OperationType,
  path: string,
): Promise<void> {
  let timedOut = false;

  const handled = writePromise.then(
    () => undefined,
    (error) => {
      if (!timedOut) {
        handleFirestoreError(error, operationType, path);
      } else {
        console.error('Delayed Firestore sync error:', operationType, path, error);
      }
    },
  );

  const timeoutMs = isBrowserOnline()
    ? ONLINE_WRITE_ACK_TIMEOUT_MS
    : OFFLINE_LOCAL_COMMIT_GRACE_MS;

  await Promise.race([
    handled,
    new Promise<void>((resolve) => {
      setTimeout(() => {
        timedOut = true;
        resolve();
      }, timeoutMs);
    }),
  ]);
}

export async function ensureWorkspace(uid: string, displayName?: string | null): Promise<UserWorkspace> {
  const defaultName = displayName?.trim()
    ? `${clampString(displayName, 40)} পরিবার`
    : 'আমার পরিবার';

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    if (store.workspace) {
      return store.workspace;
    }
    const nowIso = new Date().toISOString();
    const initialWs: UserWorkspace = {
      ownerId: uid,
      familyName: clampString(defaultName, VALIDATION_LIMITS.MAX_FAMILY_NAME_LENGTH),
      currency: 'BDT',
      seeded: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    writeLocalStore({ ...store, workspace: initialWs });
    return initialWs;
  }

  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const fallbackInitial: UserWorkspace = {
    ownerId: uid,
    familyName: clampString(defaultName, VALIDATION_LIMITS.MAX_FAMILY_NAME_LENGTH),
    currency: 'BDT',
    seeded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  let snap: DocumentSnapshot<DocumentData> | null = null;
  try {
    snap = await getDocCacheFirst(ref);
    if (snap && snap.exists()) {
      return snap.data() as UserWorkspace;
    }
    if (!isBrowserOnline()) {
      return fallbackInitial;
    }
    // Verify against server before creating so an empty local cache never overwrites an existing workspace
    const serverSnap = await getDocFromServer(ref);
    if (serverSnap.exists()) {
      return serverSnap.data() as UserWorkspace;
    }
  } catch (error) {
    if (isOfflineFirestoreError(error) || !isBrowserOnline()) {
      return fallbackInitial;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    await commitWrite(setDoc(ref, fallbackInitial), OperationType.WRITE, path);
    return fallbackInitial;
  } catch (error) {
    if (isOfflineFirestoreError(error) || !isBrowserOnline()) {
      return fallbackInitial;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateWorkspaceProfile(
  uid: string,
  familyName: string,
  currency: CurrencyCode,
): Promise<void> {
  const cleanName = clampString(familyName || 'আমার পরিবার', VALIDATION_LIMITS.MAX_FAMILY_NAME_LENGTH);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const nextWs: UserWorkspace = {
      ownerId: uid,
      familyName: cleanName,
      currency,
      seeded: store.workspace?.seeded ?? false,
      createdAt: store.workspace?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    writeLocalStore({ ...store, workspace: nextWs });
    return;
  }

  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  await commitWrite(
    updateDoc(ref, {
      familyName: cleanName,
      currency,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
}

export function subscribeWorkspace(
  uid: string,
  onData: (workspace: UserWorkspace | null) => void,
  onError: (err: Error) => void,
  onMeta?: (hasPendingWrites: boolean) => void,
): Unsubscribe {
  if (isLocalGuest(uid)) {
    const emit = () => {
      onMeta?.(false);
      onData(readLocalStore().workspace);
    };
    emit();
    return subscribeLocalStore(emit);
  }

  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    { includeMetadataChanges: true },
    (snap) => {
      onMeta?.(snap.metadata.hasPendingWrites);
      onData(snap.exists() ? (snap.data() as UserWorkspace) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeAccounts(
  uid: string,
  onData: (accounts: Account[]) => void,
  onError: (err: Error) => void,
  onMeta?: (hasPendingWrites: boolean) => void,
): Unsubscribe {
  if (isLocalGuest(uid)) {
    const emit = () => {
      onMeta?.(false);
      const items = [...readLocalStore().accounts];
      items.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
      onData(items);
    };
    emit();
    return subscribeLocalStore(emit);
  }

  const path = `users/${uid}/accounts`;
  const q = query(
    collection(db, 'users', uid, 'accounts'),
    where('ownerId', '==', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onMeta?.(snap.metadata.hasPendingWrites);
      const items: Account[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Account, 'id'>),
      }));
      items.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeBudgets(
  uid: string,
  onData: (budgets: MonthlyBudget[]) => void,
  onError: (err: Error) => void,
  onMeta?: (hasPendingWrites: boolean) => void,
): Unsubscribe {
  if (isLocalGuest(uid)) {
    const emit = () => {
      onMeta?.(false);
      const items = [...readLocalStore().budgets];
      items.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
      onData(items);
    };
    emit();
    return subscribeLocalStore(emit);
  }

  const path = `users/${uid}/budgets`;
  const q = query(
    collection(db, 'users', uid, 'budgets'),
    where('ownerId', '==', uid),
    limit(60),
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onMeta?.(snap.metadata.hasPendingWrites);
      const items: MonthlyBudget[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MonthlyBudget, 'id'>),
      }));
      items.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeExpenses(
  uid: string,
  onData: (expenses: Expense[]) => void,
  onError: (err: Error) => void,
  onMeta?: (hasPendingWrites: boolean) => void,
): Unsubscribe {
  if (isLocalGuest(uid)) {
    const emit = () => {
      onMeta?.(false);
      const items = [...readLocalStore().expenses];
      items.sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    };
    emit();
    return subscribeLocalStore(emit);
  }

  const path = `users/${uid}/expenses`;
  const q = query(
    collection(db, 'users', uid, 'expenses'),
    where('ownerId', '==', uid),
    limit(5000),
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onMeta?.(snap.metadata.hasPendingWrites);
      const items: Expense[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Expense, 'id'>),
      }));
      items.sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeDeposits(
  uid: string,
  onData: (deposits: Deposit[]) => void,
  onError: (err: Error) => void,
  onMeta?: (hasPendingWrites: boolean) => void,
): Unsubscribe {
  if (isLocalGuest(uid)) {
    const emit = () => {
      onMeta?.(false);
      const items = [...readLocalStore().deposits];
      items.sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    };
    emit();
    return subscribeLocalStore(emit);
  }

  const path = `users/${uid}/deposits`;
  const q = query(
    collection(db, 'users', uid, 'deposits'),
    where('ownerId', '==', uid),
    limit(250),
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onMeta?.(snap.metadata.hasPendingWrites);
      const items: Deposit[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Deposit, 'id'>),
      }));
      items.sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export async function addAccountType(
  uid: string,
  name: string,
  iconKey: AccountTypeIconKey,
): Promise<string> {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  const typeKey = `type_${ts}${rand}`;
  const itemId = `${ACCOUNT_TYPES_SENTINEL_MONTH}_${typeKey}`;
  const cleanName =
    clampString(name, VALIDATION_LIMITS.MAX_ACCOUNT_TYPE_NAME_LENGTH) || 'কাস্টম ধরন';

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const newItem: BudgetItem = {
      id: itemId,
      ownerId: uid,
      monthKey: ACCOUNT_TYPES_SENTINEL_MONTH,
      categoryKey: ACCOUNT_TYPES_CATEGORY_KEY,
      nodeId: typeKey,
      parentId: iconKey,
      level: 1,
      name: cleanName,
      limit: 0,
      hidden: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    writeLocalStore({
      ...store,
      budgetItems: [...store.budgetItems.filter((item) => item.id !== itemId), newItem],
    });
    return typeKey;
  }

  const path = `users/${uid}/budgetItems/${itemId}`;
  const ref = doc(db, 'users', uid, 'budgetItems', itemId);

  await commitWrite(
    setDoc(ref, {
      ownerId: uid,
      monthKey: ACCOUNT_TYPES_SENTINEL_MONTH,
      categoryKey: ACCOUNT_TYPES_CATEGORY_KEY,
      nodeId: typeKey,
      parentId: iconKey,
      level: 1,
      name: cleanName,
      limit: 0,
      hidden: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path,
  );
  return typeKey;
}

export async function deleteOrHideAccountType(
  uid: string,
  params: {
    typeKey: string;
    name: string;
    iconKey: AccountTypeIconKey;
    isCustom: boolean;
    savedItemId?: string;
  },
): Promise<void> {
  const docId = params.savedItemId || `${ACCOUNT_TYPES_SENTINEL_MONTH}_${params.typeKey}`;

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    if (params.isCustom) {
      writeLocalStore({
        ...store,
        budgetItems: store.budgetItems.filter((item) => item.id !== docId),
      });
      return;
    }
    const cleanName =
      clampString(params.name, VALIDATION_LIMITS.MAX_ACCOUNT_TYPE_NAME_LENGTH) || params.typeKey;
    const nowIso = new Date().toISOString();
    const existing = store.budgetItems.find((item) => item.id === docId);
    const updatedItem: BudgetItem = existing
      ? { ...existing, name: cleanName, limit: 0, hidden: true, updatedAt: nowIso }
      : {
          id: docId,
          ownerId: uid,
          monthKey: ACCOUNT_TYPES_SENTINEL_MONTH,
          categoryKey: ACCOUNT_TYPES_CATEGORY_KEY,
          nodeId: params.typeKey,
          parentId: params.iconKey,
          level: 1,
          name: cleanName,
          limit: 0,
          hidden: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
    writeLocalStore({
      ...store,
      budgetItems: [...store.budgetItems.filter((item) => item.id !== docId), updatedItem],
    });
    return;
  }

  const path = `users/${uid}/budgetItems/${docId}`;
  const ref = doc(db, 'users', uid, 'budgetItems', docId);

  if (params.isCustom) {
    await commitWrite(deleteDoc(ref), OperationType.DELETE, path);
    return;
  }

  // Built-in account type: mark hidden inside budgetItems
  const cleanName =
    clampString(params.name, VALIDATION_LIMITS.MAX_ACCOUNT_TYPE_NAME_LENGTH) || params.typeKey;
  let snap: DocumentSnapshot<DocumentData> | null = null;
  try {
    snap = await getDocCacheFirst(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  if (snap?.exists() || params.savedItemId) {
    await commitWrite(
      updateDoc(ref, {
        name: cleanName,
        limit: 0,
        hidden: true,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      path,
    );
  } else {
    await commitWrite(
      setDoc(ref, {
        ownerId: uid,
        monthKey: ACCOUNT_TYPES_SENTINEL_MONTH,
        categoryKey: ACCOUNT_TYPES_CATEGORY_KEY,
        nodeId: params.typeKey,
        parentId: params.iconKey,
        level: 1,
        name: cleanName,
        limit: 0,
        hidden: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path,
    );
  }
}

export async function restoreDefaultAccountTypes(
  uid: string,
  accountTypes: AccountTypeItem[],
): Promise<void> {
  const defaultKeys = new Set<string>(DEFAULT_ACCOUNT_TYPES.map((d) => d.key));
  const hiddenDefaults = accountTypes.filter(
    (t) => t.hidden && defaultKeys.has(t.typeKey || t.id),
  );
  if (hiddenDefaults.length === 0) return;

  if (isLocalGuest(uid)) {
    const removeIds = new Set(hiddenDefaults.map((item) => item.id));
    const store = readLocalStore();
    writeLocalStore({
      ...store,
      budgetItems: store.budgetItems.filter((item) => !removeIds.has(item.id)),
    });
    return;
  }

  const batch = writeBatch(db);
  for (const item of hiddenDefaults) {
    batch.delete(doc(db, 'users', uid, 'budgetItems', item.id));
  }
  await commitWrite(batch.commit(), OperationType.DELETE, `users/${uid}/budgetItems`);
}

async function syncAccountTypeBinding(
  uid: string,
  accountId: string,
  customBinding?: { typeKey: string; name: string } | null,
): Promise<void> {
  const bindingId = `${ACCOUNT_TYPE_MAP_SENTINEL_MONTH}_${accountId}`;
  const path = `users/${uid}/budgetItems/${bindingId}`;
  const ref = doc(db, 'users', uid, 'budgetItems', bindingId);

  let snap: DocumentSnapshot<DocumentData> | null = null;
  try {
    snap = await getDocCacheFirst(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  if (!customBinding) {
    if (snap?.exists()) {
      await commitWrite(deleteDoc(ref), OperationType.DELETE, path);
    }
    return;
  }

  const cleanName =
    clampString(customBinding.name, VALIDATION_LIMITS.MAX_ACCOUNT_TYPE_NAME_LENGTH) ||
    'কাস্টম ধরন';

  if (snap?.exists()) {
    const existingData = snap.data() as { parentId?: string };
    if (existingData.parentId !== customBinding.typeKey) {
      // parentId is immutable in Firestore rules, so recreate when switching custom types
      await commitWrite(deleteDoc(ref), OperationType.DELETE, path);
      await commitWrite(
        setDoc(ref, {
          ownerId: uid,
          monthKey: ACCOUNT_TYPE_MAP_SENTINEL_MONTH,
          categoryKey: ACCOUNT_TYPE_MAP_CATEGORY_KEY,
          nodeId: accountId,
          parentId: customBinding.typeKey,
          level: 1,
          name: cleanName,
          limit: 0,
          hidden: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        OperationType.CREATE,
        path,
      );
    } else {
      await commitWrite(
        updateDoc(ref, {
          name: cleanName,
          limit: 0,
          hidden: false,
          updatedAt: serverTimestamp(),
        }),
        OperationType.UPDATE,
        path,
      );
    }
  } else {
    await commitWrite(
      setDoc(ref, {
        ownerId: uid,
        monthKey: ACCOUNT_TYPE_MAP_SENTINEL_MONTH,
        categoryKey: ACCOUNT_TYPE_MAP_CATEGORY_KEY,
        nodeId: accountId,
        parentId: customBinding.typeKey,
        level: 1,
        name: cleanName,
        limit: 0,
        hidden: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path,
    );
  }
}

function applyLocalAccountTypeBinding(
  uid: string,
  budgetItems: BudgetItem[],
  accountId: string,
  customBinding?: { typeKey: string; name: string } | null,
): BudgetItem[] {
  const bindingId = `${ACCOUNT_TYPE_MAP_SENTINEL_MONTH}_${accountId}`;
  const rest = budgetItems.filter((item) => item.id !== bindingId);
  if (!customBinding) {
    return rest;
  }
  const existing = budgetItems.find((item) => item.id === bindingId);
  const cleanName =
    clampString(customBinding.name, VALIDATION_LIMITS.MAX_ACCOUNT_TYPE_NAME_LENGTH) ||
    'কাস্টম ধরন';
  const nowIso = new Date().toISOString();
  const bindingItem: BudgetItem = {
    id: bindingId,
    ownerId: uid,
    monthKey: ACCOUNT_TYPE_MAP_SENTINEL_MONTH,
    categoryKey: ACCOUNT_TYPE_MAP_CATEGORY_KEY,
    nodeId: accountId,
    parentId: customBinding.typeKey,
    level: 1,
    name: cleanName,
    limit: 0,
    hidden: false,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  return [...rest, bindingItem];
}

export async function createAccount(
  uid: string,
  name: string,
  accountType: DefaultAccountType,
  initialBalance: number,
  customBinding?: { typeKey: string; name: string } | null,
): Promise<string> {
  const cleanBalance = Math.max(0, Math.min(VALIDATION_LIMITS.MAX_BALANCE_AMOUNT, roundMoney(initialBalance)));
  const cleanName = clampString(name, VALIDATION_LIMITS.MAX_ACCOUNT_NAME_LENGTH);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const id = generateLocalId('acc');
    const nowIso = new Date().toISOString();
    const newAccount: Account = {
      id,
      ownerId: uid,
      name: cleanName,
      accountType,
      balance: cleanBalance,
      initialBalance: cleanBalance,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextItems = customBinding
      ? applyLocalAccountTypeBinding(uid, store.budgetItems, id, customBinding)
      : store.budgetItems;
    writeLocalStore({
      ...store,
      accounts: [...store.accounts, newAccount],
      budgetItems: nextItems,
    });
    return id;
  }

  const colRef = collection(db, 'users', uid, 'accounts');
  const newRef = doc(colRef);
  const path = `users/${uid}/accounts/${newRef.id}`;
  await commitWrite(
    setDoc(newRef, {
      ownerId: uid,
      name: cleanName,
      accountType,
      balance: cleanBalance,
      initialBalance: cleanBalance,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path,
  );

  if (customBinding) {
    await syncAccountTypeBinding(uid, newRef.id, customBinding);
  }
  return newRef.id;
}

export async function updateAccountInfo(
  uid: string,
  accountId: string,
  name: string,
  accountType: DefaultAccountType,
  customBinding?: { typeKey: string; name: string } | null,
): Promise<void> {
  const cleanName = clampString(name, VALIDATION_LIMITS.MAX_ACCOUNT_NAME_LENGTH);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const nextAccounts = store.accounts.map((acc) =>
      acc.id === accountId
        ? { ...acc, name: cleanName, accountType, updatedAt: nowIso }
        : acc,
    );
    const nextItems = applyLocalAccountTypeBinding(uid, store.budgetItems, accountId, customBinding);
    writeLocalStore({
      ...store,
      accounts: nextAccounts,
      budgetItems: nextItems,
    });
    return;
  }

  const path = `users/${uid}/accounts/${accountId}`;
  await commitWrite(
    updateDoc(doc(db, 'users', uid, 'accounts', accountId), {
      name: cleanName,
      accountType,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
  await syncAccountTypeBinding(uid, accountId, customBinding);
}

export async function deleteAccount(uid: string, accountId: string): Promise<void> {
  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const bindingId = `${ACCOUNT_TYPE_MAP_SENTINEL_MONTH}_${accountId}`;
    writeLocalStore({
      ...store,
      accounts: store.accounts.filter((acc) => acc.id !== accountId),
      budgetItems: store.budgetItems.filter((item) => item.id !== bindingId),
    });
    return;
  }

  const path = `users/${uid}/accounts/${accountId}`;
  await commitWrite(
    deleteDoc(doc(db, 'users', uid, 'accounts', accountId)),
    OperationType.DELETE,
    path,
  );
  const bindingId = `${ACCOUNT_TYPE_MAP_SENTINEL_MONTH}_${accountId}`;
  const bindingRef = doc(db, 'users', uid, 'budgetItems', bindingId);
  try {
    const snap = await getDocCacheFirst(bindingRef);
    if (snap?.exists()) {
      await commitWrite(deleteDoc(bindingRef), OperationType.DELETE, `users/${uid}/budgetItems/${bindingId}`);
    }
  } catch {
    // Binding cleanup is best-effort after account deletion
  }
}

export async function saveMonthlyBudget(
  uid: string,
  monthKey: string,
  totalLimit: number,
  categoryLimits: CategoryLimits,
  notes: string,
  isExisting: boolean,
): Promise<void> {
  const path = `users/${uid}/budgets/${monthKey}`;
  const ref = doc(db, 'users', uid, 'budgets', monthKey);

  const sanitizedLimits: CategoryLimits = {
    food: Math.max(0, roundMoney(categoryLimits.food || 0)),
    housing: Math.max(0, roundMoney(categoryLimits.housing || 0)),
    utilities: Math.max(0, roundMoney(categoryLimits.utilities || 0)),
    education: Math.max(0, roundMoney(categoryLimits.education || 0)),
    health: Math.max(0, roundMoney(categoryLimits.health || 0)),
    transport: Math.max(0, roundMoney(categoryLimits.transport || 0)),
    shopping: Math.max(0, roundMoney(categoryLimits.shopping || 0)),
    others: Math.max(0, roundMoney(categoryLimits.others || 0)),
  };

  const cleanTotal = Math.max(0, Math.min(VALIDATION_LIMITS.MAX_BALANCE_AMOUNT, roundMoney(totalLimit)));
  const cleanNotes = clampString(notes || '', VALIDATION_LIMITS.MAX_BUDGET_NOTES_LENGTH);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const existingBudget = store.budgets.find((b) => b.monthKey === monthKey || b.id === monthKey);
    const nextBudget: MonthlyBudget = {
      id: monthKey,
      ownerId: uid,
      monthKey,
      totalLimit: cleanTotal,
      categoryLimits: sanitizedLimits,
      notes: cleanNotes,
      createdAt: existingBudget?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    writeLocalStore({
      ...store,
      budgets: [
        ...store.budgets.filter((b) => b.monthKey !== monthKey && b.id !== monthKey),
        nextBudget,
      ],
    });
    return;
  }

  if (isExisting) {
    await commitWrite(
      updateDoc(ref, {
        totalLimit: cleanTotal,
        categoryLimits: sanitizedLimits,
        notes: cleanNotes,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      path,
    );
  } else {
    await commitWrite(
      setDoc(ref, {
        ownerId: uid,
        monthKey,
        totalLimit: cleanTotal,
        categoryLimits: sanitizedLimits,
        notes: cleanNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path,
    );
  }
}

export function subscribeBudgetItems(
  uid: string,
  onData: (items: BudgetItem[]) => void,
  onError: (err: Error) => void,
  onMeta?: (hasPendingWrites: boolean) => void,
): Unsubscribe {
  if (isLocalGuest(uid)) {
    const emit = () => {
      onMeta?.(false);
      onData([...readLocalStore().budgetItems]);
    };
    emit();
    return subscribeLocalStore(emit);
  }

  const path = `users/${uid}/budgetItems`;
  const q = query(
    collection(db, 'users', uid, 'budgetItems'),
    where('ownerId', '==', uid),
    limit(500),
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onMeta?.(snap.metadata.hasPendingWrites);
      const items: BudgetItem[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<BudgetItem, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export async function saveBudgetItem(
  uid: string,
  params: {
    monthKey: string;
    categoryKey: CategoryKey;
    nodeId: string;
    parentId: string;
    level: 1 | 2 | 3;
    name: string;
    limit: number;
    hidden?: boolean;
    existingItemId?: string;
    knownExists?: boolean;
  },
): Promise<string> {
  const itemId = params.existingItemId || `${params.monthKey}_${params.nodeId}`;
  const cleanName = clampString(params.name, VALIDATION_LIMITS.MAX_NODE_NAME_LENGTH);
  const cleanLimit = Math.max(
    0,
    Math.min(VALIDATION_LIMITS.MAX_BALANCE_AMOUNT, roundMoney(params.limit || 0)),
  );
  const hiddenFlag = Boolean(params.hidden);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const existing = store.budgetItems.find((item) => item.id === itemId);
    const nextItem: BudgetItem = existing
      ? {
          ...existing,
          name: cleanName,
          limit: cleanLimit,
          hidden: hiddenFlag,
          updatedAt: nowIso,
        }
      : {
          id: itemId,
          ownerId: uid,
          monthKey: params.monthKey,
          categoryKey: params.categoryKey,
          nodeId: params.nodeId,
          parentId: params.parentId,
          level: params.level,
          name: cleanName,
          limit: cleanLimit,
          hidden: hiddenFlag,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
    writeLocalStore({
      ...store,
      budgetItems: [...store.budgetItems.filter((item) => item.id !== itemId), nextItem],
    });
    return itemId;
  }

  const path = `users/${uid}/budgetItems/${itemId}`;
  const ref = doc(db, 'users', uid, 'budgetItems', itemId);

  let snap: DocumentSnapshot<DocumentData> | null = null;
  try {
    snap = await getDocCacheFirst(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  const docExists = snap
    ? snap.exists()
    : (params.knownExists ?? Boolean(params.existingItemId));

  if (docExists) {
    await commitWrite(
      updateDoc(ref, {
        name: cleanName,
        limit: cleanLimit,
        hidden: hiddenFlag,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      path,
    );
  } else {
    await commitWrite(
      setDoc(ref, {
        ownerId: uid,
        monthKey: params.monthKey,
        categoryKey: params.categoryKey,
        nodeId: params.nodeId,
        parentId: params.parentId,
        level: params.level,
        name: cleanName,
        limit: cleanLimit,
        hidden: hiddenFlag,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path,
    );
  }
  return itemId;
}

export async function deleteOrHideBudgetNode(
  uid: string,
  params: {
    monthKey: string;
    categoryKey: CategoryKey;
    nodeId: string;
    parentId: string;
    level: 1 | 2 | 3;
    name: string;
    isCustom: boolean;
    savedItemId?: string;
    childSavedItemIds?: string[];
  },
): Promise<void> {
  if (isLocalGuest(uid)) {
    if (params.isCustom && params.savedItemId) {
      const removeIds = new Set([params.savedItemId, ...(params.childSavedItemIds || [])]);
      const store = readLocalStore();
      writeLocalStore({
        ...store,
        budgetItems: store.budgetItems.filter((item) => !removeIds.has(item.id)),
      });
      return;
    }

    await saveBudgetItem(uid, {
      monthKey: params.monthKey,
      categoryKey: params.categoryKey,
      nodeId: params.nodeId,
      parentId: params.parentId,
      level: params.level,
      name: params.name,
      limit: 0,
      hidden: true,
      existingItemId: params.savedItemId,
    });

    if (params.childSavedItemIds && params.childSavedItemIds.length > 0) {
      const childSet = new Set(params.childSavedItemIds);
      const store = readLocalStore();
      writeLocalStore({
        ...store,
        budgetItems: store.budgetItems.filter((item) => !childSet.has(item.id)),
      });
    }
    return;
  }

  if (params.isCustom && params.savedItemId) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'budgetItems', params.savedItemId));
    for (const childId of params.childSavedItemIds || []) {
      batch.delete(doc(db, 'users', uid, 'budgetItems', childId));
    }
    await commitWrite(
      batch.commit(),
      OperationType.DELETE,
      `users/${uid}/budgetItems/${params.savedItemId}`,
    );
    return;
  }

  // Built-in node: mark hidden for this month and clean up any custom children
  await saveBudgetItem(uid, {
    monthKey: params.monthKey,
    categoryKey: params.categoryKey,
    nodeId: params.nodeId,
    parentId: params.parentId,
    level: params.level,
    name: params.name,
    limit: 0,
    hidden: true,
    existingItemId: params.savedItemId,
  });

  if (params.childSavedItemIds && params.childSavedItemIds.length > 0) {
    const batch = writeBatch(db);
    for (const childId of params.childSavedItemIds) {
      batch.delete(doc(db, 'users', uid, 'budgetItems', childId));
    }
    await commitWrite(batch.commit(), OperationType.DELETE, `users/${uid}/budgetItems`);
  }
}

export async function deleteBudgetItem(uid: string, itemId: string): Promise<void> {
  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    writeLocalStore({
      ...store,
      budgetItems: store.budgetItems.filter((item) => item.id !== itemId),
    });
    return;
  }

  const path = `users/${uid}/budgetItems/${itemId}`;
  await commitWrite(deleteDoc(doc(db, 'users', uid, 'budgetItems', itemId)), OperationType.DELETE, path);
}

export interface ExpenseInput {
  accountId: string;
  category: CategoryKey;
  categoryName?: string;
  subCategoryId?: string;
  subCategoryName?: string;
  subSubCategoryId?: string;
  subSubCategoryName?: string;
  amount: number;
  date: string;
  title: string;
  location: string;
  member: string;
}

export async function addExpenseAtomic(
  uid: string,
  account: Account,
  input: ExpenseInput,
): Promise<string> {
  const cleanAmount = Math.max(0.01, Math.min(VALIDATION_LIMITS.MAX_MONETARY_AMOUNT, roundMoney(input.amount)));
  const monthKey = input.date.slice(0, 7);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const targetAcc = store.accounts.find((a) => a.id === account.id);
    if (!targetAcc) {
      throw new Error('নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।');
    }
    const id = generateLocalId('exp');
    const nowIso = new Date().toISOString();
    const newExpense: Expense = {
      id,
      ownerId: uid,
      accountId: targetAcc.id,
      accountName: clampString(targetAcc.name || account.name, VALIDATION_LIMITS.MAX_ACCOUNT_NAME_LENGTH),
      category: input.category,
      ...(input.categoryName ? { categoryName: clampString(input.categoryName, 60) } : {}),
      ...(input.subCategoryId ? { subCategoryId: clampString(input.subCategoryId, 80) } : {}),
      ...(input.subCategoryName ? { subCategoryName: clampString(input.subCategoryName, 60) } : {}),
      ...(input.subSubCategoryId ? { subSubCategoryId: clampString(input.subSubCategoryId, 80) } : {}),
      ...(input.subSubCategoryName ? { subSubCategoryName: clampString(input.subSubCategoryName, 60) } : {}),
      amount: cleanAmount,
      date: input.date,
      monthKey,
      title: clampString(input.title || '', VALIDATION_LIMITS.MAX_EXPENSE_TITLE_LENGTH),
      location: clampString(input.location || '', VALIDATION_LIMITS.MAX_LOCATION_LENGTH),
      member: clampString(input.member || 'পরিবার (যৌথ)', VALIDATION_LIMITS.MAX_MEMBER_LENGTH),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextAccounts = store.accounts.map((a) =>
      a.id === targetAcc.id
        ? { ...a, balance: roundMoney(a.balance - cleanAmount), updatedAt: nowIso }
        : a,
    );
    writeLocalStore({
      ...store,
      accounts: nextAccounts,
      expenses: [newExpense, ...store.expenses],
    });
    return id;
  }

  const expenseRef = doc(collection(db, 'users', uid, 'expenses'));
  const accountRef = doc(db, 'users', uid, 'accounts', account.id);
  const path = `users/${uid}/expenses/${expenseRef.id}`;

  let accountName = account.name;
  try {
    const accountSnap = await getDocCacheFirst(accountRef);
    if (accountSnap) {
      if (!accountSnap.exists()) {
        throw new Error('নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।');
      }
      const liveData = accountSnap.data() as Omit<Account, 'id'>;
      accountName = liveData.name || account.name;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('পাওয়া যায়নি')) {
      throw err;
    }
  }

  const batch = writeBatch(db);
  batch.set(expenseRef, {
    ownerId: uid,
    accountId: account.id,
    accountName: clampString(accountName, VALIDATION_LIMITS.MAX_ACCOUNT_NAME_LENGTH),
    category: input.category,
    ...(input.categoryName ? { categoryName: clampString(input.categoryName, 60) } : {}),
    ...(input.subCategoryId ? { subCategoryId: clampString(input.subCategoryId, 80) } : {}),
    ...(input.subCategoryName ? { subCategoryName: clampString(input.subCategoryName, 60) } : {}),
    ...(input.subSubCategoryId ? { subSubCategoryId: clampString(input.subSubCategoryId, 80) } : {}),
    ...(input.subSubCategoryName ? { subSubCategoryName: clampString(input.subSubCategoryName, 60) } : {}),
    amount: cleanAmount,
    date: input.date,
    monthKey,
    title: clampString(input.title || '', VALIDATION_LIMITS.MAX_EXPENSE_TITLE_LENGTH),
    location: clampString(input.location || '', VALIDATION_LIMITS.MAX_LOCATION_LENGTH),
    member: clampString(input.member || 'পরিবার (যৌথ)', VALIDATION_LIMITS.MAX_MEMBER_LENGTH),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(accountRef, {
    balance: increment(-cleanAmount),
    updatedAt: serverTimestamp(),
  });

  await commitWrite(batch.commit(), OperationType.CREATE, path);
  return expenseRef.id;
}

export async function updateExpenseMetadata(
  uid: string,
  expenseId: string,
  updates: {
    title: string;
    category: CategoryKey;
    categoryName?: string;
    subCategoryId?: string;
    subCategoryName?: string;
    subSubCategoryId?: string;
    subSubCategoryName?: string;
    location: string;
    member: string;
    date: string;
  },
): Promise<void> {
  const monthKey = updates.date.slice(0, 7);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    writeLocalStore({
      ...store,
      expenses: store.expenses.map((ex) =>
        ex.id === expenseId
          ? {
              ...ex,
              title: clampString(updates.title || '', VALIDATION_LIMITS.MAX_EXPENSE_TITLE_LENGTH),
              category: updates.category,
              categoryName: clampString(updates.categoryName || '', 60),
              subCategoryId: clampString(updates.subCategoryId || '', 80),
              subCategoryName: clampString(updates.subCategoryName || '', 60),
              subSubCategoryId: clampString(updates.subSubCategoryId || '', 80),
              subSubCategoryName: clampString(updates.subSubCategoryName || '', 60),
              location: clampString(updates.location || '', VALIDATION_LIMITS.MAX_LOCATION_LENGTH),
              member: clampString(updates.member || 'পরিবার (যৌথ)', VALIDATION_LIMITS.MAX_MEMBER_LENGTH),
              date: updates.date,
              monthKey,
              updatedAt: nowIso,
            }
          : ex,
      ),
    });
    return;
  }

  const path = `users/${uid}/expenses/${expenseId}`;
  const ref = doc(db, 'users', uid, 'expenses', expenseId);

  await commitWrite(
    updateDoc(ref, {
      title: clampString(updates.title || '', VALIDATION_LIMITS.MAX_EXPENSE_TITLE_LENGTH),
      category: updates.category,
      categoryName: clampString(updates.categoryName || '', 60),
      subCategoryId: clampString(updates.subCategoryId || '', 80),
      subCategoryName: clampString(updates.subCategoryName || '', 60),
      subSubCategoryId: clampString(updates.subSubCategoryId || '', 80),
      subSubCategoryName: clampString(updates.subSubCategoryName || '', 60),
      location: clampString(updates.location || '', VALIDATION_LIMITS.MAX_LOCATION_LENGTH),
      member: clampString(updates.member || 'পরিবার (যৌথ)', VALIDATION_LIMITS.MAX_MEMBER_LENGTH),
      date: updates.date,
      monthKey,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
}

export async function deleteExpenseAtomic(uid: string, expense: Expense): Promise<void> {
  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const restoreAmt = roundMoney(expense.amount);
    writeLocalStore({
      ...store,
      expenses: store.expenses.filter((ex) => ex.id !== expense.id),
      accounts: store.accounts.map((a) =>
        a.id === expense.accountId
          ? { ...a, balance: roundMoney(a.balance + restoreAmt), updatedAt: nowIso }
          : a,
      ),
    });
    return;
  }

  const expenseRef = doc(db, 'users', uid, 'expenses', expense.id);
  const accountRef = doc(db, 'users', uid, 'accounts', expense.accountId);
  const path = `users/${uid}/expenses/${expense.id}`;

  let accountExists = false;
  try {
    const accountSnap = await getDocCacheFirst(accountRef);
    accountExists = Boolean(accountSnap?.exists());
  } catch {
    accountExists = false;
  }

  const batch = writeBatch(db);
  batch.delete(expenseRef);
  if (accountExists) {
    batch.update(accountRef, {
      balance: increment(roundMoney(expense.amount)),
      updatedAt: serverTimestamp(),
    });
  }

  await commitWrite(batch.commit(), OperationType.DELETE, path);
}

export async function addDepositAtomic(
  uid: string,
  account: Account,
  amount: number,
  source: string,
  date: string,
): Promise<string> {
  const cleanAmount = Math.max(0.01, Math.min(VALIDATION_LIMITS.MAX_MONETARY_AMOUNT, roundMoney(amount)));
  const monthKey = date.slice(0, 7);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const targetAcc = store.accounts.find((a) => a.id === account.id);
    if (!targetAcc) {
      throw new Error('নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।');
    }
    const id = generateLocalId('dep');
    const nowIso = new Date().toISOString();
    const newDeposit: Deposit = {
      id,
      ownerId: uid,
      accountId: targetAcc.id,
      accountName: clampString(targetAcc.name || account.name, VALIDATION_LIMITS.MAX_ACCOUNT_NAME_LENGTH),
      amount: cleanAmount,
      source: clampString(source, VALIDATION_LIMITS.MAX_DEPOSIT_SOURCE_LENGTH),
      date,
      monthKey,
      createdAt: nowIso,
    };
    writeLocalStore({
      ...store,
      accounts: store.accounts.map((a) =>
        a.id === targetAcc.id
          ? { ...a, balance: roundMoney(a.balance + cleanAmount), updatedAt: nowIso }
          : a,
      ),
      deposits: [newDeposit, ...store.deposits],
    });
    return id;
  }

  const depositRef = doc(collection(db, 'users', uid, 'deposits'));
  const accountRef = doc(db, 'users', uid, 'accounts', account.id);
  const path = `users/${uid}/deposits/${depositRef.id}`;

  let accountName = account.name;
  try {
    const accountSnap = await getDocCacheFirst(accountRef);
    if (accountSnap) {
      if (!accountSnap.exists()) {
        throw new Error('নির্বাচিত অ্যাকাউন্টটি পাওয়া যায়নি।');
      }
      const liveData = accountSnap.data() as Omit<Account, 'id'>;
      accountName = liveData.name || account.name;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('পাওয়া যায়নি')) {
      throw err;
    }
  }

  const batch = writeBatch(db);
  batch.set(depositRef, {
    ownerId: uid,
    accountId: account.id,
    accountName: clampString(accountName, VALIDATION_LIMITS.MAX_ACCOUNT_NAME_LENGTH),
    amount: cleanAmount,
    source: clampString(source, VALIDATION_LIMITS.MAX_DEPOSIT_SOURCE_LENGTH),
    date,
    monthKey,
    createdAt: serverTimestamp(),
  });
  batch.update(accountRef, {
    balance: increment(cleanAmount),
    updatedAt: serverTimestamp(),
  });

  await commitWrite(batch.commit(), OperationType.CREATE, path);
  return depositRef.id;
}

export async function deleteDepositAtomic(uid: string, deposit: Deposit): Promise<void> {
  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const deductAmt = roundMoney(deposit.amount);
    writeLocalStore({
      ...store,
      deposits: store.deposits.filter((d) => d.id !== deposit.id),
      accounts: store.accounts.map((a) =>
        a.id === deposit.accountId
          ? { ...a, balance: roundMoney(a.balance - deductAmt), updatedAt: nowIso }
          : a,
      ),
    });
    return;
  }

  const depositRef = doc(db, 'users', uid, 'deposits', deposit.id);
  const accountRef = doc(db, 'users', uid, 'accounts', deposit.accountId);
  const path = `users/${uid}/deposits/${deposit.id}`;

  let accountExists = false;
  try {
    const accountSnap = await getDocCacheFirst(accountRef);
    accountExists = Boolean(accountSnap?.exists());
  } catch {
    accountExists = false;
  }

  const batch = writeBatch(db);
  batch.delete(depositRef);
  if (accountExists) {
    batch.update(accountRef, {
      balance: increment(-roundMoney(deposit.amount)),
      updatedAt: serverTimestamp(),
    });
  }

  await commitWrite(batch.commit(), OperationType.DELETE, path);
}

export async function seedSampleFamilyData(uid: string, monthKey: string): Promise<void> {
  const bankInit = 65000;
  const cashInit = 14000;
  const mobileInit = 11500;
  const totalBudget = Object.values(DEFAULT_CATEGORY_LIMITS).reduce((s, n) => s + n, 0);

  if (isLocalGuest(uid)) {
    const store = readLocalStore();
    const nowIso = new Date().toISOString();
    const bankAcc: Account = {
      id: generateLocalId('acc'),
      ownerId: uid,
      name: 'পারিবারিক ব্যাংক অ্যাকাউন্ট',
      accountType: 'bank',
      balance: bankInit,
      initialBalance: bankInit,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const cashAcc: Account = {
      id: generateLocalId('acc'),
      ownerId: uid,
      name: 'হাতের ক্যাশ (বাসা)',
      accountType: 'cash',
      balance: cashInit,
      initialBalance: cashInit,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const mobileAcc: Account = {
      id: generateLocalId('acc'),
      ownerId: uid,
      name: 'বিকাশ পারিবারিক ওয়ালেট',
      accountType: 'mobile',
      balance: mobileInit,
      initialBalance: mobileInit,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextWs: UserWorkspace = {
      ownerId: uid,
      familyName: store.workspace?.familyName || 'আমার পরিবার',
      currency: store.workspace?.currency || 'BDT',
      seeded: true,
      createdAt: store.workspace?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    const existingBudget = store.budgets.find((b) => b.monthKey === monthKey || b.id === monthKey);
    const nextBudget: MonthlyBudget = {
      id: monthKey,
      ownerId: uid,
      monthKey,
      totalLimit: totalBudget,
      categoryLimits: DEFAULT_CATEGORY_LIMITS,
      notes: 'নমুনা মাসিক পারিবারিক বাজেট পরিকল্পনা',
      createdAt: existingBudget?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    writeLocalStore({
      ...store,
      workspace: nextWs,
      accounts: [...store.accounts, bankAcc, cashAcc, mobileAcc],
      budgets: [
        ...store.budgets.filter((b) => b.monthKey !== monthKey && b.id !== monthKey),
        nextBudget,
      ],
    });

    await addExpenseAtomic(uid, bankAcc, {
      accountId: bankAcc.id,
      category: 'housing',
      subCategoryId: 'housing_rent',
      subCategoryName: 'বাসা ভাড়া ও সার্ভিস চার্জ',
      subSubCategoryId: 'housing_rent_main',
      subSubCategoryName: 'মূল বাসা ভাড়া',
      amount: 18000,
      date: `${monthKey}-01`,
      title: 'মাসিক বাসা ভাড়া',
      location: 'বাসা / বাড়িওয়ালা',
      member: 'পরিবার (যৌথ)',
    });
    await addExpenseAtomic(uid, mobileAcc, {
      accountId: mobileAcc.id,
      category: 'utilities',
      subCategoryId: 'util_home',
      subCategoryName: 'বাসাবাড়ির মূল বিল',
      subSubCategoryId: 'util_home_elec',
      subSubCategoryName: 'বিদ্যুৎ বিল',
      amount: 2450,
      date: `${monthKey}-03`,
      title: 'বিদ্যুৎ ও ওয়াইফাই বিল',
      location: 'অনলাইন পেমেন্ট',
      member: 'বাবা',
    });
    await addExpenseAtomic(uid, cashAcc, {
      accountId: cashAcc.id,
      category: 'food',
      subCategoryId: 'food_raw',
      subCategoryName: 'কাঁচাবাজার',
      subSubCategoryId: 'food_raw_meat',
      subSubCategoryName: 'মাছ ও মাংস',
      amount: 3200,
      date: `${monthKey}-04`,
      title: 'সাপ্তাহিক মাছ, মাংস ও সবজি বাজার',
      location: 'কাঁচাবাজার',
      member: 'মা',
    });
    await addExpenseAtomic(uid, bankAcc, {
      accountId: bankAcc.id,
      category: 'education',
      subCategoryId: 'edu_tuition',
      subCategoryName: 'প্রাতিষ্ঠানিক খরচ',
      subSubCategoryId: 'edu_tuition_school',
      subSubCategoryName: 'স্কুল / কলেজ বেতন',
      amount: 4500,
      date: `${monthKey}-05`,
      title: 'স্কুল বেতন ও বই-খাতা',
      location: 'স্কুল ক্যাম্পাস',
      member: 'সন্তান',
    });
    await addExpenseAtomic(uid, cashAcc, {
      accountId: cashAcc.id,
      category: 'health',
      subCategoryId: 'health_med',
      subCategoryName: 'ওষুধ ও স্বাস্থ্যসেবা',
      subSubCategoryId: 'health_med_regular',
      subSubCategoryName: 'নিয়মিত ওষুধ',
      amount: 1350,
      date: `${monthKey}-06`,
      title: 'নিয়মিত ওষুধ ও ভিটামিন',
      location: 'পাড়ার ফার্মেসি',
      member: 'মা',
    });
    return;
  }

  const userRef = doc(db, 'users', uid);
  const bankRef = doc(collection(db, 'users', uid, 'accounts'));
  const cashRef = doc(collection(db, 'users', uid, 'accounts'));
  const mobileRef = doc(collection(db, 'users', uid, 'accounts'));
  const budgetRef = doc(db, 'users', uid, 'budgets', monthKey);

  const batch = writeBatch(db);
  const existingUserSnap = await getDocCacheFirst(userRef);
  if (existingUserSnap?.exists()) {
    batch.update(userRef, {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(bankRef, {
    ownerId: uid,
    name: 'পারিবারিক ব্যাংক অ্যাকাউন্ট',
    accountType: 'bank',
    balance: bankInit,
    initialBalance: bankInit,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(cashRef, {
    ownerId: uid,
    name: 'হাতের ক্যাশ (বাসা)',
    accountType: 'cash',
    balance: cashInit,
    initialBalance: cashInit,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(mobileRef, {
    ownerId: uid,
    name: 'বিকাশ পারিবারিক ওয়ালেট',
    accountType: 'mobile',
    balance: mobileInit,
    initialBalance: mobileInit,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const existingBudgetSnap = await getDocCacheFirst(budgetRef);
  if (existingBudgetSnap?.exists()) {
    batch.update(budgetRef, {
      totalLimit: totalBudget,
      categoryLimits: DEFAULT_CATEGORY_LIMITS,
      notes: 'নমুনা মাসিক পারিবারিক বাজেট পরিকল্পনা',
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(budgetRef, {
      ownerId: uid,
      monthKey,
      totalLimit: totalBudget,
      categoryLimits: DEFAULT_CATEGORY_LIMITS,
      notes: 'নমুনা মাসিক পারিবারিক বাজেট পরিকল্পনা',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await commitWrite(batch.commit(), OperationType.WRITE, `users/${uid}`);

  const bankAcc: Account = {
    id: bankRef.id,
    ownerId: uid,
    name: 'পারিবারিক ব্যাংক অ্যাকাউন্ট',
    accountType: 'bank',
    balance: bankInit,
    initialBalance: bankInit,
  };
  const cashAcc: Account = {
    id: cashRef.id,
    ownerId: uid,
    name: 'হাতের ক্যাশ (বাসা)',
    accountType: 'cash',
    balance: cashInit,
    initialBalance: cashInit,
  };
  const mobileAcc: Account = {
    id: mobileRef.id,
    ownerId: uid,
    name: 'বিকাশ পারিবারিক ওয়ালেট',
    accountType: 'mobile',
    balance: mobileInit,
    initialBalance: mobileInit,
  };

  await addExpenseAtomic(uid, bankAcc, {
    accountId: bankAcc.id,
    category: 'housing',
    subCategoryId: 'housing_rent',
    subCategoryName: 'বাসা ভাড়া ও সার্ভিস চার্জ',
    subSubCategoryId: 'housing_rent_main',
    subSubCategoryName: 'মূল বাসা ভাড়া',
    amount: 18000,
    date: `${monthKey}-01`,
    title: 'মাসিক বাসা ভাড়া',
    location: 'বাসা / বাড়িওয়ালা',
    member: 'পরিবার (যৌথ)',
  });

  await addExpenseAtomic(uid, mobileAcc, {
    accountId: mobileAcc.id,
    category: 'utilities',
    subCategoryId: 'util_home',
    subCategoryName: 'বাসাবাড়ির মূল বিল',
    subSubCategoryId: 'util_home_elec',
    subSubCategoryName: 'বিদ্যুৎ বিল',
    amount: 2450,
    date: `${monthKey}-03`,
    title: 'বিদ্যুৎ ও ওয়াইফাই বিল',
    location: 'অনলাইন পেমেন্ট',
    member: 'বাবা',
  });

  await addExpenseAtomic(uid, cashAcc, {
    accountId: cashAcc.id,
    category: 'food',
    subCategoryId: 'food_raw',
    subCategoryName: 'কাঁচাবাজার',
    subSubCategoryId: 'food_raw_meat',
    subSubCategoryName: 'মাছ ও মাংস',
    amount: 3200,
    date: `${monthKey}-04`,
    title: 'সাপ্তাহিক মাছ, মাংস ও সবজি বাজার',
    location: 'কাঁচাবাজার',
    member: 'মা',
  });

  await addExpenseAtomic(uid, bankAcc, {
    accountId: bankAcc.id,
    category: 'education',
    subCategoryId: 'edu_tuition',
    subCategoryName: 'প্রাতিষ্ঠানিক খরচ',
    subSubCategoryId: 'edu_tuition_school',
    subSubCategoryName: 'স্কুল / কলেজ বেতন',
    amount: 4500,
    date: `${monthKey}-05`,
    title: 'স্কুল বেতন ও বই-খাতা',
    location: 'স্কুল ক্যাম্পাস',
    member: 'সন্তান',
  });

  await addExpenseAtomic(uid, cashAcc, {
    accountId: cashAcc.id,
    category: 'health',
    subCategoryId: 'health_med',
    subCategoryName: 'ওষুধ ও স্বাস্থ্যসেবা',
    subSubCategoryId: 'health_med_regular',
    subSubCategoryName: 'নিয়মিত ওষুধ',
    amount: 1350,
    date: `${monthKey}-06`,
    title: 'নিয়মিত ওষুধ ও ভিটামিন',
    location: 'পাড়ার ফার্মেসি',
    member: 'মা',
  });
}

export async function restoreBackupToFirestore(
  uid: string,
  backup: {
    workspace: { familyName: string; currency: CurrencyCode };
    accounts: Omit<Account, 'ownerId' | 'createdAt' | 'updatedAt'>[];
    budgets: Omit<MonthlyBudget, 'ownerId' | 'createdAt' | 'updatedAt'>[];
    budgetItems: Omit<BudgetItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
    expenses: Omit<Expense, 'ownerId' | 'createdAt' | 'updatedAt'>[];
    deposits: Omit<Deposit, 'ownerId' | 'createdAt'>[];
  },
  existing: {
    accounts: Account[];
    budgets: MonthlyBudget[];
    budgetItems?: BudgetItem[];
    expenses: Expense[];
    deposits: Deposit[];
  },
): Promise<{ importedExpenses: number; importedDeposits: number; importedBudgets: number }> {
  await updateWorkspaceProfile(
    uid,
    backup.workspace?.familyName || 'আমার পরিবার',
    backup.workspace?.currency || 'BDT',
  );

  const existingAccMap = new Map(existing.accounts.map((a) => [a.id, a]));
  const existingBudgetKeys = new Set(existing.budgets.map((b) => b.monthKey));
  const existingExpenseIds = new Set(existing.expenses.map((e) => e.id));
  const existingExpenseSigs = new Set(
    existing.expenses.map((e) => `${e.date}|${e.amount}|${e.title}|${e.accountId}`),
  );
  const existingDepositIds = new Set(existing.deposits.map((d) => d.id));
  const existingDepositSigs = new Set(
    existing.deposits.map((d) => `${d.date}|${d.amount}|${d.source}|${d.accountId}`),
  );

  const missingDeposits = (backup.deposits || []).filter(
    (d) =>
      !existingDepositIds.has(d.id) &&
      !existingDepositSigs.has(`${d.date}|${d.amount}|${d.source}|${d.accountId}`),
  );
  const missingExpenses = (backup.expenses || []).filter(
    (e) =>
      !existingExpenseIds.has(e.id) &&
      !existingExpenseSigs.has(`${e.date}|${e.amount}|${e.title}|${e.accountId}`),
  );

  const liveAccMap = new Map<string, Account>();
  for (const a of existing.accounts) {
    liveAccMap.set(a.id, a);
  }

  for (const acc of backup.accounts || []) {
    const safeType = toBaseAccountType(acc.accountType);
    const cleanAccName = clampString(acc.name, VALIDATION_LIMITS.MAX_ACCOUNT_NAME_LENGTH);
    if (existingAccMap.has(acc.id)) {
      if (isLocalGuest(uid)) {
        const store = readLocalStore();
        const nowIso = new Date().toISOString();
        writeLocalStore({
          ...store,
          accounts: store.accounts.map((a) =>
            a.id === acc.id
              ? { ...a, name: cleanAccName, accountType: safeType, updatedAt: nowIso }
              : a,
          ),
        });
      } else {
        const path = `users/${uid}/accounts/${acc.id}`;
        await commitWrite(
          updateDoc(doc(db, 'users', uid, 'accounts', acc.id), {
            name: cleanAccName,
            accountType: safeType,
            updatedAt: serverTimestamp(),
          }),
          OperationType.UPDATE,
          path,
        );
      }
    } else {
      const sumExp = missingExpenses
        .filter((e) => e.accountId === acc.id)
        .reduce((s, e) => s + e.amount, 0);
      const sumDep = missingDeposits
        .filter((d) => d.accountId === acc.id)
        .reduce((s, d) => s + d.amount, 0);
      const startingBal = Math.max(0, roundMoney(acc.balance + sumExp - sumDep));

      if (isLocalGuest(uid)) {
        const store = readLocalStore();
        const nowIso = new Date().toISOString();
        const createdAcc: Account = {
          id: acc.id,
          ownerId: uid,
          name: cleanAccName,
          accountType: safeType,
          balance: startingBal,
          initialBalance: startingBal,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        writeLocalStore({
          ...store,
          accounts: [...store.accounts, createdAcc],
        });
        liveAccMap.set(acc.id, createdAcc);
      } else {
        const accPath = `users/${uid}/accounts/${acc.id}`;
        await commitWrite(
          setDoc(doc(db, 'users', uid, 'accounts', acc.id), {
            ownerId: uid,
            name: cleanAccName,
            accountType: safeType,
            balance: startingBal,
            initialBalance: startingBal,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          OperationType.CREATE,
          accPath,
        );
        liveAccMap.set(acc.id, {
          id: acc.id,
          ownerId: uid,
          name: acc.name,
          accountType: safeType,
          balance: startingBal,
          initialBalance: startingBal,
        });
      }
    }
  }

  let importedBudgets = 0;
  for (const b of backup.budgets || []) {
    await saveMonthlyBudget(
      uid,
      b.monthKey,
      b.totalLimit,
      b.categoryLimits,
      b.notes || '',
      existingBudgetKeys.has(b.monthKey),
    );
    importedBudgets += 1;
  }

  const existingBudgetItemIds = new Set((existing.budgetItems || []).map((b) => b.id));
  const uniqueBudgetItems = new Map<string, Omit<BudgetItem, 'ownerId' | 'createdAt' | 'updatedAt'>>();
  for (const item of backup.budgetItems || []) {
    uniqueBudgetItems.set(item.id, item);
  }
  const budgetItemsToSave = Array.from(uniqueBudgetItems.values());

  if (isLocalGuest(uid)) {
    for (const item of budgetItemsToSave) {
      await saveBudgetItem(uid, {
        monthKey: item.monthKey,
        categoryKey: item.categoryKey,
        nodeId: item.nodeId,
        parentId: item.parentId,
        level: item.level,
        name: item.name,
        limit: item.limit,
        hidden: Boolean(item.hidden),
        existingItemId: item.id,
        knownExists: existingBudgetItemIds.has(item.id),
      });
    }
  } else {
    const CHUNK_SIZE = 10;
    for (let i = 0; i < budgetItemsToSave.length; i += CHUNK_SIZE) {
      const chunk = budgetItemsToSave.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        chunk.map((item) =>
          saveBudgetItem(uid, {
            monthKey: item.monthKey,
            categoryKey: item.categoryKey,
            nodeId: item.nodeId,
            parentId: item.parentId,
            level: item.level,
            name: item.name,
            limit: item.limit,
            hidden: Boolean(item.hidden),
            existingItemId: item.id,
            knownExists: existingBudgetItemIds.has(item.id),
          }),
        ),
      );
    }
  }

  let importedDeposits = 0;
  for (const dep of missingDeposits) {
    const targetAcc = liveAccMap.get(dep.accountId);
    if (!targetAcc) continue;
    await addDepositAtomic(uid, targetAcc, dep.amount, dep.source, dep.date);
    importedDeposits += 1;
  }

  let importedExpenses = 0;
  for (const ex of missingExpenses) {
    const targetAcc = liveAccMap.get(ex.accountId);
    if (!targetAcc) continue;
    await addExpenseAtomic(uid, targetAcc, {
      accountId: targetAcc.id,
      category: ex.category,
      categoryName: ex.categoryName,
      subCategoryId: ex.subCategoryId,
      subCategoryName: ex.subCategoryName,
      subSubCategoryId: ex.subSubCategoryId,
      subSubCategoryName: ex.subSubCategoryName,
      amount: ex.amount,
      date: ex.date,
      title: ex.title,
      location: ex.location || '',
      member: ex.member || 'পরিবার (যৌথ)',
    });
    importedExpenses += 1;
  }

  return { importedExpenses, importedDeposits, importedBudgets };
}
