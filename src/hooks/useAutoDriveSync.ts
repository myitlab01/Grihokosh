import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Account,
  BudgetItem,
  Deposit,
  Expense,
  MonthlyBudget,
  UserWorkspace,
} from '../types/budget';
import {
  getDriveAccessToken,
  setDriveAccessToken,
  trySilentNativeDriveConnect,
} from '../services/googleDriveAuthService';
import {
  isAppsScriptBridgeConfigured,
  loadAppsScriptBridgeConfig,
  uploadBackupViaAppsScript,
} from '../services/appsScriptBridgeService';
import { loadPickerSyncTarget } from '../services/googlePickerService';
import {
  ensureValidDropboxAccessToken,
  isDropboxConfiguredAndLinked,
  loadDropboxConfig,
  uploadDropboxBackup,
} from '../services/dropboxSyncService';
import {
  buildFamilyBudgetBackupPayload,
  uploadDriveBackup,
  type DriveBackupFileMeta,
} from '../services/driveSyncService';

export interface AutoSyncSettingsState {
  enabled: boolean;
  enabledAt: number;
  lastSyncedCycle: string | null;
  lastSyncedAt: string | null;
  lastSyncedFileName: string | null;
  lastStatus: 'idle' | 'success' | 'error' | 'auth_required';
  lastError: string | null;
}

const DEFAULT_AUTO_SYNC_STATE: AutoSyncSettingsState = {
  enabled: false,
  enabledAt: 0,
  lastSyncedCycle: null,
  lastSyncedAt: null,
  lastSyncedFileName: null,
  lastStatus: 'idle',
  lastError: null,
};

function getStorageKey(uid: string): string {
  return `grihakosh_auto_sync_${uid}`;
}

function loadAutoSyncState(uid?: string): AutoSyncSettingsState {
  if (!uid || typeof window === 'undefined') return DEFAULT_AUTO_SYNC_STATE;
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return DEFAULT_AUTO_SYNC_STATE;
    const parsed = JSON.parse(raw) as Partial<AutoSyncSettingsState>;
    return {
      enabled: Boolean(parsed.enabled),
      enabledAt: typeof parsed.enabledAt === 'number' ? parsed.enabledAt : 0,
      lastSyncedCycle: typeof parsed.lastSyncedCycle === 'string' ? parsed.lastSyncedCycle : null,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      lastSyncedFileName:
        typeof parsed.lastSyncedFileName === 'string' ? parsed.lastSyncedFileName : null,
      lastStatus:
        parsed.lastStatus === 'success' ||
        parsed.lastStatus === 'error' ||
        parsed.lastStatus === 'auth_required'
          ? parsed.lastStatus
          : 'idle',
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
    };
  } catch {
    return DEFAULT_AUTO_SYNC_STATE;
  }
}

function saveAutoSyncState(uid: string, state: AutoSyncSettingsState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface AutoSyncCycleInfo {
  cycleKey: string;
  cycleStartMs: number;
  nextTriggerMs: number;
  isAfter11PmToday: boolean;
}

export function getAutoSyncCycleInfo(now = new Date()): AutoSyncCycleInfo {
  const today23 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 0, 0, 0);
  if (now.getTime() >= today23.getTime()) {
    const tomorrow23 = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      23,
      0,
      1,
      0,
    );
    return {
      cycleKey: getLocalDateKey(now),
      cycleStartMs: today23.getTime(),
      nextTriggerMs: tomorrow23.getTime(),
      isAfter11PmToday: true,
    };
  }

  const yesterday23 = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
    23,
    0,
    0,
    0,
  );
  return {
    cycleKey: getLocalDateKey(yesterday23),
    cycleStartMs: yesterday23.getTime(),
    nextTriggerMs: today23.getTime() + 1000,
    isAfter11PmToday: false,
  };
}

interface UseAutoDriveSyncParams {
  uid?: string;
  dataLoading: boolean;
  workspace: UserWorkspace | null;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  deposits: Deposit[];
}

export interface AutoDriveSyncController {
  settings: AutoSyncSettingsState;
  autoSyncing: boolean;
  pendingNeedReconnect: boolean;
  isCurrentCycleSynced: boolean;
  syncCompletedCount: number;
  toggleAutoSync: (nextEnabled: boolean) => void;
  notifyDriveConnected: () => void;
  markManualSyncSuccess: (file: DriveBackupFileMeta) => void;
}

export function useAutoDriveSync({
  uid,
  dataLoading,
  workspace,
  accounts,
  budgets,
  budgetItems,
  expenses,
  deposits,
}: UseAutoDriveSyncParams): AutoDriveSyncController {
  const [settings, setSettings] = useState<AutoSyncSettingsState>(() => loadAutoSyncState(uid));
  const [autoSyncing, setAutoSyncing] = useState(false);
  const [pendingNeedReconnect, setPendingNeedReconnect] = useState(false);
  const [driveSignal, setDriveSignal] = useState(0);
  const [syncCompletedCount, setSyncCompletedCount] = useState(0);

  const runningRef = useRef(false);
  const lastErrorAtRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const dataRef = useRef({
    workspace,
    accounts,
    budgets,
    budgetItems,
    expenses,
    deposits,
  });
  dataRef.current = {
    workspace,
    accounts,
    budgets,
    budgetItems,
    expenses,
    deposits,
  };

  useEffect(() => {
    setSettings(loadAutoSyncState(uid));
    setPendingNeedReconnect(false);
    lastErrorAtRef.current = 0;
  }, [uid]);

  const commitSettings = useCallback(
    (updater: (prev: AutoSyncSettingsState) => AutoSyncSettingsState) => {
      setSettings((prev) => {
        const next = updater(prev);
        settingsRef.current = next;
        if (uid) {
          saveAutoSyncState(uid, next);
        }
        return next;
      });
    },
    [uid],
  );

  const runCheckAndSync = useCallback(async () => {
    if (!uid || dataLoading || runningRef.current) return;
    const current = settingsRef.current;
    if (!current.enabled) {
      setPendingNeedReconnect(false);
      return;
    }

    const now = new Date();
    const cycle = getAutoSyncCycleInfo(now);
    const isDue =
      cycle.cycleStartMs >= current.enabledAt &&
      now.getTime() >= cycle.cycleStartMs &&
      current.lastSyncedCycle !== cycle.cycleKey;

    if (!isDue) {
      setPendingNeedReconnect(false);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    const bridgeConfig = loadAppsScriptBridgeConfig(uid);
    const hasBridge = isAppsScriptBridgeConfigured(bridgeConfig);
    const hasDropbox = isDropboxConfiguredAndLinked(uid);
    const dropboxCfg = hasDropbox ? loadDropboxConfig(uid) : null;
    const useDropbox = hasDropbox && !hasBridge;

    let token: string | null = null;
    if (!hasBridge && !useDropbox) {
      token = getDriveAccessToken();
      if (!token) {
        token = await trySilentNativeDriveConnect(uid);
      }
    }
    if (!hasBridge && !useDropbox && !token) {
      setPendingNeedReconnect(true);
      commitSettings((prev) =>
        prev.lastStatus === 'auth_required'
          ? prev
          : {
              ...prev,
              lastStatus: 'auth_required',
              lastError: null,
            },
      );
      return;
    }

    if (Date.now() - lastErrorAtRef.current < 120_000) {
      return;
    }

    runningRef.current = true;
    setAutoSyncing(true);
    setPendingNeedReconnect(false);
    try {
      const syncDate = new Date();
      const snapshot = dataRef.current;
      const payload = buildFamilyBudgetBackupPayload({
        workspace: snapshot.workspace,
        accounts: snapshot.accounts,
        budgets: snapshot.budgets,
        budgetItems: snapshot.budgetItems,
        expenses: snapshot.expenses,
        deposits: snapshot.deposits,
        syncMode: 'auto',
        syncDate,
      });

      const pickedFolderId = loadPickerSyncTarget(uid)?.folderId;
      let uploaded: DriveBackupFileMeta;
      if (useDropbox) {
        const dbxToken = await ensureValidDropboxAccessToken(uid);
        uploaded = await uploadDropboxBackup(
          dbxToken,
          payload,
          dropboxCfg?.folderPath,
          'auto',
          syncDate,
        );
      } else if (hasBridge && bridgeConfig) {
        uploaded = await uploadBackupViaAppsScript(bridgeConfig, payload, 'auto', syncDate);
      } else {
        uploaded = await uploadDriveBackup(token as string, payload, 'auto', syncDate, pickedFolderId);
      }

      commitSettings((prev) => ({
        ...prev,
        lastSyncedCycle: cycle.cycleKey,
        lastSyncedAt: payload.syncedAt,
        lastSyncedFileName: uploaded.name,
        lastStatus: 'success',
        lastError: null,
      }));
      setSyncCompletedCount((c) => c + 1);
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message === 'DRIVE_AUTH_EXPIRED' || err.message === 'DROPBOX_AUTH_EXPIRED')
      ) {
        if (err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
        }
        setPendingNeedReconnect(true);
        commitSettings((prev) => ({
          ...prev,
          lastStatus: 'auth_required',
          lastError: null,
        }));
      } else {
        lastErrorAtRef.current = Date.now();
        const message =
          err instanceof Error ? err.message : 'অটো সিঙ্ক সম্পন্ন করা যায়নি।';
        commitSettings((prev) => ({
          ...prev,
          lastStatus: 'error',
          lastError: message,
        }));
      }
    } finally {
      runningRef.current = false;
      setAutoSyncing(false);
    }
  }, [uid, dataLoading, commitSettings]);

  useEffect(() => {
    if (!uid || dataLoading || !settings.enabled) return;

    void runCheckAndSync();

    const cycle = getAutoSyncCycleInfo();
    const delayMs = Math.max(1000, cycle.nextTriggerMs - Date.now());
    const timeoutId = window.setTimeout(() => {
      void runCheckAndSync();
    }, Math.min(delayMs, 2147483647));

    const intervalId = window.setInterval(() => {
      void runCheckAndSync();
    }, 30_000);

    const handleWakeOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void runCheckAndSync();
      }
    };

    window.addEventListener('focus', handleWakeOrFocus);
    window.addEventListener('online', handleWakeOrFocus);
    document.addEventListener('visibilitychange', handleWakeOrFocus);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleWakeOrFocus);
      window.removeEventListener('online', handleWakeOrFocus);
      document.removeEventListener('visibilitychange', handleWakeOrFocus);
    };
  }, [uid, dataLoading, settings.enabled, driveSignal, runCheckAndSync]);

  const toggleAutoSync = useCallback(
    (nextEnabled: boolean) => {
      lastErrorAtRef.current = 0;
      if (!nextEnabled) {
        setPendingNeedReconnect(false);
        commitSettings((prev) => ({
          ...prev,
          enabled: false,
          lastError: null,
        }));
        return;
      }

      commitSettings((prev) => ({
        ...prev,
        enabled: true,
        enabledAt: Date.now(),
        lastStatus: prev.lastStatus === 'error' ? 'idle' : prev.lastStatus,
        lastError: null,
      }));
    },
    [commitSettings],
  );

  const notifyDriveConnected = useCallback(() => {
    lastErrorAtRef.current = 0;
    setPendingNeedReconnect(false);
    setDriveSignal((n) => n + 1);
  }, []);

  const markManualSyncSuccess = useCallback(
    (file: DriveBackupFileMeta) => {
      const now = new Date();
      const cycle = getAutoSyncCycleInfo(now);
      if (cycle.isAfter11PmToday) {
        commitSettings((prev) => ({
          ...prev,
          lastSyncedCycle: cycle.cycleKey,
          lastSyncedAt: now.toISOString(),
          lastSyncedFileName: file.name,
          lastStatus: 'success',
          lastError: null,
        }));
        setPendingNeedReconnect(false);
      }
    },
    [commitSettings],
  );

  const currentCycle = getAutoSyncCycleInfo();
  const isCurrentCycleSynced =
    currentCycle.isAfter11PmToday && settings.lastSyncedCycle === currentCycle.cycleKey;

  return {
    settings,
    autoSyncing,
    pendingNeedReconnect,
    isCurrentCycleSynced,
    syncCompletedCount,
    toggleAutoSync,
    notifyDriveConnected,
    markManualSyncSuccess,
  };
}
