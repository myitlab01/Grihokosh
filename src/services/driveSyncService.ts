import type {
  Account,
  BudgetItem,
  CurrencyCode,
  Deposit,
  Expense,
  MonthlyBudget,
  UserWorkspace,
} from '../types/budget';

export type DriveSyncMode = 'manual' | 'auto';

export interface DriveBackupFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
  createdTime?: string;
  size?: string;
  appProperties?: {
    grihakoshApp?: string;
    syncMode?: DriveSyncMode;
    syncedAt?: string;
  };
}

export interface DriveUserProfile {
  displayName?: string;
  emailAddress?: string;
}

export interface FamilyBudgetBackupPayload {
  app: 'grihakosh-family-budget';
  version: 1;
  syncMode?: DriveSyncMode;
  syncedAt: string;
  syncedLocalDateTime?: string;
  workspace: {
    familyName: string;
    currency: CurrencyCode;
  };
  accounts: Omit<Account, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  budgets: Omit<MonthlyBudget, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  budgetItems: Omit<BudgetItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  expenses: Omit<Expense, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  deposits: Omit<Deposit, 'ownerId' | 'createdAt'>[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function get12HourParts(date: Date) {
  const rawHours = date.getHours();
  const ampm = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 || 12;
  return {
    hh: pad2(hours12),
    min: pad2(date.getMinutes()),
    ss: pad2(date.getSeconds()),
    ampm,
  };
}

export function formatLocalDateTimeStamp(date = new Date()): string {
  const dd = pad2(date.getDate());
  const mm = pad2(date.getMonth() + 1);
  const yyyy = date.getFullYear();
  const { hh, min, ss, ampm } = get12HourParts(date);
  return `${dd}-${mm}-${yyyy}(${hh}:${min}:${ss} ${ampm.toLowerCase()})`;
}

export function formatLocalDateTimeReadable(date = new Date()): string {
  const dd = pad2(date.getDate());
  const mm = pad2(date.getMonth() + 1);
  const yyyy = date.getFullYear();
  const { hh, min, ss, ampm } = get12HourParts(date);
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss} ${ampm}`;
}

export function buildDateTimeBackupFilename(date = new Date()): string {
  return `grihakosh-${formatLocalDateTimeStamp(date)}.json`;
}

export function buildFamilyBudgetBackupPayload(params: {
  workspace: UserWorkspace | null;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  deposits: Deposit[];
  syncMode?: DriveSyncMode;
  syncDate?: Date;
}): FamilyBudgetBackupPayload {
  const now = params.syncDate ?? new Date();

  const sortedAccounts = [...params.accounts].sort((a, b) => a.name.localeCompare(b.name));
  const sortedBudgets = [...params.budgets].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const sortedBudgetItems = [...params.budgetItems].sort(
    (a, b) =>
      a.monthKey.localeCompare(b.monthKey) ||
      a.level - b.level ||
      a.name.localeCompare(b.name),
  );
  const sortedExpenses = [...params.expenses].sort(
    (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
  const sortedDeposits = [...params.deposits].sort(
    (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );

  return {
    app: 'grihakosh-family-budget',
    version: 1,
    ...(params.syncMode ? { syncMode: params.syncMode } : {}),
    syncedAt: now.toISOString(),
    syncedLocalDateTime: formatLocalDateTimeReadable(now),
    workspace: {
      familyName: params.workspace?.familyName || 'আমার পরিবার',
      currency: params.workspace?.currency || 'BDT',
    },
    accounts: sortedAccounts.map((a) => ({
      id: a.id,
      name: a.name,
      accountType: a.accountType,
      balance: a.balance,
      initialBalance: a.initialBalance,
    })),
    budgets: sortedBudgets.map((b) => ({
      id: b.id,
      monthKey: b.monthKey,
      totalLimit: b.totalLimit,
      categoryLimits: b.categoryLimits,
      notes: b.notes,
    })),
    budgetItems: sortedBudgetItems.map((item) => ({
      id: item.id,
      monthKey: item.monthKey,
      categoryKey: item.categoryKey,
      nodeId: item.nodeId,
      parentId: item.parentId,
      level: item.level,
      name: item.name,
      limit: item.limit,
      ...(typeof item.hidden === 'boolean' ? { hidden: item.hidden } : {}),
    })),
    expenses: sortedExpenses.map((ex) => ({
      id: ex.id,
      accountId: ex.accountId,
      accountName: ex.accountName,
      category: ex.category,
      ...(ex.categoryName ? { categoryName: ex.categoryName } : {}),
      ...(ex.subCategoryId ? { subCategoryId: ex.subCategoryId } : {}),
      ...(ex.subCategoryName ? { subCategoryName: ex.subCategoryName } : {}),
      ...(ex.subSubCategoryId ? { subSubCategoryId: ex.subSubCategoryId } : {}),
      ...(ex.subSubCategoryName ? { subSubCategoryName: ex.subSubCategoryName } : {}),
      amount: ex.amount,
      date: ex.date,
      monthKey: ex.monthKey,
      title: ex.title,
      location: ex.location,
      member: ex.member,
    })),
    deposits: sortedDeposits.map((dep) => ({
      id: dep.id,
      accountId: dep.accountId,
      accountName: dep.accountName,
      amount: dep.amount,
      source: dep.source,
      date: dep.date,
      monthKey: dep.monthKey,
    })),
  };
}

export function serializeBackupToJson(payload: FamilyBudgetBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function parseBackupFromJson(rawText: string): FamilyBudgetBackupPayload {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  let parsed: Partial<FamilyBudgetBackupPayload>;
  try {
    parsed = JSON.parse(cleaned) as Partial<FamilyBudgetBackupPayload>;
  } catch {
    throw new Error('ফাইলটি সঠিক JSON ফরম্যাটে নেই। অনুগ্রহ করে একটি বৈধ গৃহকোষ .json ব্যাকআপ ফাইল নির্বাচন করুন।');
  }
  if (
    !parsed ||
    parsed.app !== 'grihakosh-family-budget' ||
    !Array.isArray(parsed.accounts) ||
    !Array.isArray(parsed.budgets) ||
    !Array.isArray(parsed.expenses)
  ) {
    throw new Error('ফাইলটি সঠিক গৃহকোষ JSON (.json) ব্যাকআপ ফরম্যাটে নেই।');
  }
  return parsed as FamilyBudgetBackupPayload;
}

async function throwDriveHttpError(
  res: Response,
  fallbackMessage: string,
): Promise<never> {
  if (res.status === 401) {
    throw new Error('DRIVE_AUTH_EXPIRED');
  }

  let details = '';
  let reason = '';
  try {
    const errJson = (await res.json()) as {
      error?: {
        status?: string;
        message?: string;
        errors?: { reason?: string }[];
      };
    };
    details = errJson.error?.message || '';
    reason = errJson.error?.errors?.[0]?.reason || '';
  } catch {
    // Ignore non-JSON error body
  }

  const lowerDetails = details.toLowerCase();
  if (
    res.status === 403 &&
    (reason === 'insufficientPermissions' ||
      reason === 'insufficientScope' ||
      lowerDetails.includes('insufficient authentication scopes') ||
      lowerDetails.includes('insufficient permission'))
  ) {
    throw new Error('DRIVE_AUTH_EXPIRED');
  }

  throw new Error(`${fallbackMessage} (${res.status}${details ? `: ${details}` : ''})`);
}

export async function getDriveUserProfile(
  accessToken: string,
): Promise<DriveUserProfile | null> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: DriveUserProfile };
    return data.user || null;
  } catch {
    return null;
  }
}

export async function listDriveBackupFiles(
  accessToken: string,
): Promise<DriveBackupFileMeta[]> {
  const q = encodeURIComponent("name contains 'grihakosh-' and trashed=false");
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime,createdTime,size,appProperties)&orderBy=modifiedTime%20desc&pageSize=30`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    await throwDriveHttpError(res, 'Google Drive ব্যাকআপ তালিকা আনা যায়নি');
  }

  const data = (await res.json()) as { files?: DriveBackupFileMeta[] };
  return data.files || [];
}

export async function uploadDriveBackup(
  accessToken: string,
  payload: FamilyBudgetBackupPayload,
  mode: DriveSyncMode = 'manual',
  syncDate = new Date(),
  folderId?: string,
): Promise<DriveBackupFileMeta> {
  const fileName = buildDateTimeBackupFilename(syncDate);
  const jsonContent = serializeBackupToJson(payload);
  const boundary = `grihakosh_${Date.now()}`;
  const validFolderId =
    folderId && /^[A-Za-z0-9_-]{6,200}$/.test(folderId.trim()) ? folderId.trim() : undefined;

  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
    ...(validFolderId ? { parents: [validFolderId] } : {}),
    description:
      mode === 'auto'
        ? `গৃহকোষ অটো সিঙ্ক (রাত ১১টা) — ${payload.syncedLocalDateTime || payload.syncedAt}`
        : `গৃহকোষ ম্যানুয়াল সিঙ্ক — ${payload.syncedLocalDateTime || payload.syncedAt}`,
    appProperties: {
      grihakoshApp: 'family-budget',
      syncMode: mode,
      syncedAt: payload.syncedAt,
    },
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonContent,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,createdTime,size,appProperties',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );

  if (!res.ok) {
    await throwDriveHttpError(res, 'Google Drive-এ ফাইল আপলোড করা যায়নি');
  }

  return (await res.json()) as DriveBackupFileMeta;
}

export async function updateDriveBackupFile(
  accessToken: string,
  fileId: string,
  payload: FamilyBudgetBackupPayload,
  mode: DriveSyncMode = 'manual',
): Promise<DriveBackupFileMeta> {
  const trimmedId = fileId.trim();
  if (!trimmedId || !/^[A-Za-z0-9_-]{6,200}$/.test(trimmedId)) {
    throw new Error('অবৈধ Google Drive ফাইল আইডি।');
  }

  const jsonContent = serializeBackupToJson(payload);
  const boundary = `grihakosh_${Date.now()}`;
  const metadata = JSON.stringify({
    mimeType: 'application/json',
    description:
      mode === 'auto'
        ? `গৃহকোষ Picker অটো সিঙ্ক — ${payload.syncedLocalDateTime || payload.syncedAt}`
        : `গৃহকোষ Picker সিঙ্ক — ${payload.syncedLocalDateTime || payload.syncedAt}`,
    appProperties: {
      grihakoshApp: 'family-budget',
      syncMode: mode,
      syncedAt: payload.syncedAt,
    },
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonContent,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(trimmedId)}?uploadType=multipart&fields=id,name,modifiedTime,createdTime,size,appProperties`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );

  if (!res.ok) {
    await throwDriveHttpError(res, 'নির্বাচিত Google Drive ফাইল আপডেট করা যায়নি');
  }

  return (await res.json()) as DriveBackupFileMeta;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string,
): Promise<FamilyBudgetBackupPayload> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!res.ok) {
    await throwDriveHttpError(res, 'Google Drive থেকে ব্যাকআপ নামানো যায়নি');
  }

  const rawText = await res.text();
  return parseBackupFromJson(rawText);
}

export async function deleteDriveBackupFile(
  accessToken: string,
  fileId: string,
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!res.ok && res.status !== 404) {
    await throwDriveHttpError(res, 'Google Drive ফাইল মুছা যায়নি');
  }
}

export interface DrivePickerEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  isFolder: boolean;
}

export async function listDriveItemsForPicker(
  accessToken: string,
  options: {
    mode: 'file' | 'folder';
    parentId?: string;
    search?: string;
  },
): Promise<DrivePickerEntry[]> {
  const safeParentId =
    options.parentId && /^[A-Za-z0-9_-]{3,200}$/.test(options.parentId.trim())
      ? options.parentId.trim()
      : 'root';

  const clauses: string[] = ['trashed = false'];
  const trimmedSearch = options.search?.trim();

  if (trimmedSearch) {
    const escaped = trimmedSearch.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    clauses.push(`name contains '${escaped}'`);
    if (options.mode === 'folder') {
      clauses.push("mimeType = 'application/vnd.google-apps.folder'");
    }
  } else {
    clauses.push(`'${safeParentId}' in parents`);
    if (options.mode === 'folder') {
      clauses.push("mimeType = 'application/vnd.google-apps.folder'");
    }
  }

  const q = encodeURIComponent(clauses.join(' and '));
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,modifiedTime)&orderBy=folder,modifiedTime%20desc&pageSize=60`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    await throwDriveHttpError(res, 'Google Drive ফাইল তালিকা আনা যায়নি');
  }

  const data = (await res.json()) as {
    files?: { id: string; name: string; mimeType: string; modifiedTime?: string }[];
  };
  const files = data.files || [];
  return files.map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    modifiedTime: f.modifiedTime,
    isFolder: f.mimeType === 'application/vnd.google-apps.folder',
  }));
}

