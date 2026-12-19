import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudDownload,
  CloudUpload,
  FileJson,
  FolderOpen,
  FolderSearch,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Unlink,
  X,
} from 'lucide-react';
import type {
  Account,
  BudgetItem,
  Deposit,
  Expense,
  MonthlyBudget,
  UserWorkspace,
} from '../types/budget';
import {
  cancelPendingApkOAuth,
  connectGoogleDrive,
  disconnectGoogleDrive,
  getDriveAccessToken,
  hasDrivePickerScope,
  isCapacitorNativeApp,
  setDriveAccessToken,
  subscribeDriveTokenChanges,
} from '../services/googleDriveAuthService';
import {
  loadPickerSyncTarget,
  openGoogleDriveBackupPicker,
  openGoogleDriveFolderPicker,
  savePickerSyncTarget,
  type PickerSyncTarget,
} from '../services/googlePickerService';
import { DriveBrowserModal } from './DriveBrowserModal';
import {
  buildFamilyBudgetBackupPayload,
  downloadDriveBackup,
  getDriveUserProfile,
  updateDriveBackupFile,
  uploadDriveBackup,
  type DriveBackupFileMeta,
  type DriveUserProfile,
  type FamilyBudgetBackupPayload,
} from '../services/driveSyncService';
import { toBnDigits } from '../utils/formatters';

interface GooglePickerSyncPanelProps {
  uid: string;
  isOnline: boolean;
  workspace: UserWorkspace | null;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  deposits: Deposit[];
  defaultEmail?: string;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
  onConnectedChange: (connected: boolean, profile: DriveUserProfile | null) => void;
  onManualSyncSuccess: (file: DriveBackupFileMeta) => void;
  onRequestRestore: (sourceLabel: string, backup: FamilyBudgetBackupPayload) => void;
  onSwitchToAppsScript?: () => void;
}

function formatPickerError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : fallback;
  if (msg === 'WEBVIEW_STORAGE_PARTITIONED') {
    return 'Android APK বা ইন-অ্যাপ WebView-এ Google Picker পপ-আপ লগইন সমর্থিত নয় (sessionStorage বিচ্ছিন্ন থাকে বলে "missing initial state" দেখায়)। Chrome ব্রাউজারে অ্যাপটি খুলুন অথবা APK থেকে সরাসরি "সহজ Apps Script" ব্যবহার করুন।';
  }
  if (msg === 'AUTH_MISSING_INITIAL_STATE') {
    return 'ব্রাউজারের sessionStorage ব্লক বা মুছে যাওয়ায় Google লগইন সম্পন্ন হয়নি ("missing initial state")। ইনকগনিটো/স্ট্রিক্ট প্রাইভেসি বন্ধ করে Chrome ব্রাউজারে আবার চেষ্টা করুন অথবা "সহজ Apps Script" ব্যবহার করুন।';
  }
  if (msg === 'DRIVE_SCOPE_MISSING') {
    return 'Google Drive ও Google Picker-এর সব অনুমতি দেওয়া হয়নি। অনুগ্রহ করে আবার চেষ্টা করে অনুমতি দিন।';
  }
  if (msg === 'OAUTH_ORIGIN_MISMATCH') {
    return 'বর্তমান ডোমেইনটি Firebase Authorized Domains-এ যুক্ত নেই। APK থেকে ঝামেলা ছাড়া সিঙ্ক করতে "সহজ Apps Script" ব্যবহার করুন।';
  }
  if (msg === 'OAUTH_ACCESS_DENIED') {
    return 'Google OAuth অনুমতি বাতিল বা ব্লক করা হয়েছে। Google Cloud Console-এ অ্যাপটি Testing মোডে থাকলে আপনার Gmail আইডিটি Test users-এ যুক্ত করুন।';
  }
  return msg;
}

export function GooglePickerSyncPanel({
  uid,
  isOnline,
  workspace,
  accounts,
  budgets,
  budgetItems,
  expenses,
  deposits,
  defaultEmail,
  onStatus,
  onError,
  onConnectedChange,
  onManualSyncSuccess,
  onRequestRestore,
}: GooglePickerSyncPanelProps) {
  const isNativeApk = isCapacitorNativeApp();
  const [connected, setConnected] = useState(() => Boolean(getDriveAccessToken()));
  const [profile, setProfile] = useState<DriveUserProfile | null>(null);
  const [target, setTarget] = useState<PickerSyncTarget | null>(() => loadPickerSyncTarget(uid));
  const [busyAction, setBusyAction] = useState<
    null | 'connect' | 'pick_file' | 'pick_folder' | 'pick_restore' | 'sync_file' | 'sync_folder' | 'create_file' | 'restore_linked'
  >(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [browserModal, setBrowserModal] = useState<{
    mode: 'file' | 'folder';
    purpose: 'link_file' | 'link_folder' | 'restore_any';
    token: string;
  } | null>(null);

  const onConnectedChangeRef = useRef(onConnectedChange);
  onConnectedChangeRef.current = onConnectedChange;

  useEffect(() => {
    setTarget(loadPickerSyncTarget(uid));
  }, [uid]);

  useEffect(() => {
    let active = true;
    const syncProfile = (token: string | null) => {
      if (!token) {
        setConnected(false);
        setProfile(null);
        return;
      }
      setConnected(true);
      void getDriveUserProfile(token).then((user) => {
        if (!active) return;
        if (user) {
          setProfile(user);
          onConnectedChangeRef.current(true, user);
        }
      });
    };

    const existing = getDriveAccessToken();
    if (existing) {
      syncProfile(existing);
    }

    const unsubscribe = subscribeDriveTokenChanges((nextToken) => {
      syncProfile(nextToken);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const ensurePickerToken = async (forceRefresh = false): Promise<string> => {
    const existing = forceRefresh ? null : getDriveAccessToken();
    if (existing && hasDrivePickerScope()) {
      setConnected(true);
      return existing;
    }
    const token = await connectGoogleDrive(defaultEmail || undefined, {
      forceConsent: Boolean(existing),
      selectAccount: Boolean(defaultEmail && !existing),
    });
    const user = await getDriveUserProfile(token);
    setProfile(user);
    setConnected(true);
    onConnectedChange(true, user);
    return token;
  };

  const handleConnect = async () => {
    onError(null);
    onStatus(null);
    setBusyAction('connect');
    try {
      await ensurePickerToken(true);
      onStatus('Google Picker এবং Google Drive সফলভাবে সংযুক্ত হয়েছে। এখন ফাইল বা ফোল্ডার নির্বাচন করুন।');
    } catch (err) {
      onError(formatPickerError(err, 'Google Drive সংযুক্ত করা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = () => {
    disconnectGoogleDrive();
    setConnected(false);
    setProfile(null);
    onConnectedChange(false, null);
    onError(null);
    onStatus('Google Picker সংযোগ বিচ্ছিন্ন করা হয়েছে।');
  };

  const persistTarget = (next: PickerSyncTarget | null) => {
    savePickerSyncTarget(uid, next);
    setTarget(next);
  };

  const handlePickSyncFile = async () => {
    onError(null);
    onStatus(null);
    setBusyAction('pick_file');
    try {
      const token = await ensurePickerToken();
      if (isNativeApk) {
        setBrowserModal({ mode: 'file', purpose: 'link_file', token });
        return;
      }
      let picked;
      try {
        picked = await openGoogleDriveBackupPicker(token);
      } catch {
        setBrowserModal({ mode: 'file', purpose: 'link_file', token });
        return;
      }
      if (!picked) return;

      const next: PickerSyncTarget = {
        ...target,
        fileId: picked.id,
        fileName: picked.name,
        linkedAt: new Date().toISOString(),
      };
      persistTarget(next);
      onStatus(`সিঙ্ক ফাইল লিংক হয়েছে: ${picked.name}`);
    } catch (err) {
      onError(formatPickerError(err, 'Google Picker থেকে ফাইল নির্বাচন করা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickSyncFolder = async () => {
    onError(null);
    onStatus(null);
    setBusyAction('pick_folder');
    try {
      const token = await ensurePickerToken();
      if (isNativeApk) {
        setBrowserModal({ mode: 'folder', purpose: 'link_folder', token });
        return;
      }
      let picked;
      try {
        picked = await openGoogleDriveFolderPicker(token);
      } catch {
        setBrowserModal({ mode: 'folder', purpose: 'link_folder', token });
        return;
      }
      if (!picked) return;

      const next: PickerSyncTarget = {
        ...target,
        folderId: picked.id,
        folderName: picked.name,
        linkedAt: new Date().toISOString(),
      };
      persistTarget(next);
      onStatus(`সিঙ্ক ফোল্ডার লিংক হয়েছে: ${picked.name} — এখন ম্যানুয়াল ও অটো ব্যাকআপ এই ফোল্ডারে সেভ হবে।`);
    } catch (err) {
      onError(formatPickerError(err, 'Google Picker থেকে ফোল্ডার নির্বাচন করা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateAndLinkFile = async () => {
    onError(null);
    onStatus(null);
    setBusyAction('create_file');
    try {
      const syncDate = new Date();
      const payload = buildFamilyBudgetBackupPayload({
        workspace,
        accounts,
        budgets,
        budgetItems,
        expenses,
        deposits,
        syncMode: 'manual',
        syncDate,
      });

      let token = await ensurePickerToken();
      let created: DriveBackupFileMeta;
      try {
        created = await uploadDriveBackup(token, payload, 'manual', syncDate, target?.folderId);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = await ensurePickerToken(true);
          created = await uploadDriveBackup(token, payload, 'manual', syncDate, target?.folderId);
        } else {
          throw err;
        }
      }

      persistTarget({
        ...target,
        fileId: created.id,
        fileName: created.name,
        linkedAt: new Date().toISOString(),
      });
      onManualSyncSuccess(created);
      onStatus(`নতুন ব্যাকআপ ফাইল তৈরি ও লিংক করা হয়েছে: ${created.name}`);
    } catch (err) {
      onError(formatPickerError(err, 'নতুন সিঙ্ক ফাইল তৈরি করা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmedSyncLinkedFile = async () => {
    if (!target?.fileId) return;
    setConfirmOverwrite(false);
    onError(null);
    onStatus(null);
    setBusyAction('sync_file');
    try {
      const syncDate = new Date();
      const payload = buildFamilyBudgetBackupPayload({
        workspace,
        accounts,
        budgets,
        budgetItems,
        expenses,
        deposits,
        syncMode: 'manual',
        syncDate,
      });

      let token = await ensurePickerToken();
      let updated: DriveBackupFileMeta;
      try {
        updated = await updateDriveBackupFile(token, target.fileId, payload, 'manual');
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = await ensurePickerToken(true);
          updated = await updateDriveBackupFile(token, target.fileId, payload, 'manual');
        } else {
          throw err;
        }
      }

      persistTarget({
        ...target,
        fileId: updated.id,
        fileName: updated.name,
        linkedAt: new Date().toISOString(),
      });
      onManualSyncSuccess(updated);
      onStatus(`লিংক করা ফাইলটি সফলভাবে আপডেট (সিঙ্ক) হয়েছে: ${updated.name}`);
    } catch (err) {
      onError(formatPickerError(err, 'লিংক করা ফাইলটি আপডেট করা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncToPickedFolder = async () => {
    if (!target?.folderId) return;
    onError(null);
    onStatus(null);
    setBusyAction('sync_folder');
    try {
      const syncDate = new Date();
      const payload = buildFamilyBudgetBackupPayload({
        workspace,
        accounts,
        budgets,
        budgetItems,
        expenses,
        deposits,
        syncMode: 'manual',
        syncDate,
      });

      let token = await ensurePickerToken();
      let created: DriveBackupFileMeta;
      try {
        created = await uploadDriveBackup(token, payload, 'manual', syncDate, target.folderId);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = await ensurePickerToken(true);
          created = await uploadDriveBackup(token, payload, 'manual', syncDate, target.folderId);
        } else {
          throw err;
        }
      }

      onManualSyncSuccess(created);
      onStatus(
        `"${target.folderName || 'নির্বাচিত ফোল্ডার'}" ফোল্ডারে নতুন ব্যাকআপ সেভ হয়েছে: ${created.name}`,
      );
    } catch (err) {
      onError(formatPickerError(err, 'নির্বাচিত ফোল্ডারে ব্যাকআপ সেভ করা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreLinkedFile = async () => {
    if (!target?.fileId) return;
    onError(null);
    onStatus(null);
    setBusyAction('restore_linked');
    try {
      let token = await ensurePickerToken();
      let backup: FamilyBudgetBackupPayload;
      try {
        backup = await downloadDriveBackup(token, target.fileId);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = await ensurePickerToken(true);
          backup = await downloadDriveBackup(token, target.fileId);
        } else {
          throw err;
        }
      }
      onRequestRestore(`Google Picker (${target.fileName || 'Linked File'})`, backup);
    } catch (err) {
      onError(formatPickerError(err, 'লিংক করা ফাইল থেকে ডাটা আনা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickAndRestoreAny = async () => {
    onError(null);
    onStatus(null);
    setBusyAction('pick_restore');
    try {
      const token = await ensurePickerToken();
      if (isNativeApk) {
        setBrowserModal({ mode: 'file', purpose: 'restore_any', token });
        return;
      }
      let picked;
      try {
        picked = await openGoogleDriveBackupPicker(token);
      } catch {
        setBrowserModal({ mode: 'file', purpose: 'restore_any', token });
        return;
      }
      if (!picked) return;
      const backup = await downloadDriveBackup(token, picked.id);
      onRequestRestore(`Google Picker (${picked.name})`, backup);
    } catch (err) {
      onError(formatPickerError(err, 'Google Picker থেকে ব্যাকআপ আনা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleBrowserModalSelect = async (picked: { id: string; name: string }) => {
    const active = browserModal;
    setBrowserModal(null);
    if (!active) return;

    if (active.purpose === 'link_file') {
      const next: PickerSyncTarget = {
        ...target,
        fileId: picked.id,
        fileName: picked.name,
        linkedAt: new Date().toISOString(),
      };
      persistTarget(next);
      onStatus(`সিঙ্ক ফাইল লিংক হয়েছে: ${picked.name}`);
      return;
    }

    if (active.purpose === 'link_folder') {
      const next: PickerSyncTarget = {
        ...target,
        folderId: picked.id,
        folderName: picked.name,
        linkedAt: new Date().toISOString(),
      };
      persistTarget(next);
      onStatus(`সিঙ্ক ফোল্ডার লিংক হয়েছে: ${picked.name} — এখন ম্যানুয়াল ও অটো ব্যাকআপ এই ফোল্ডারে সেভ হবে।`);
      return;
    }

    setBusyAction('pick_restore');
    try {
      const backup = await downloadDriveBackup(active.token, picked.id);
      onRequestRestore(`Google Drive (${picked.name})`, backup);
    } catch (err) {
      onError(formatPickerError(err, 'নির্বাচিত ব্যাকআপ ফাইল আনা যায়নি।'));
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = Boolean(busyAction);

  return (
    <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
      <div className="text-xs text-slate-600 leading-relaxed space-y-1">
        <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
          <FolderSearch className="w-4 h-4 text-[#0F766E]" />
          Google File Picker Synchronization
        </p>
        <p>
          Google Picker ব্যবহার করে সরাসরি আপনার Google Drive থেকে নির্দিষ্ট <strong>ব্যাকআপ ফাইল</strong> অথবা <strong>ফোল্ডার</strong> নির্বাচন করে দুই-মুখী সিঙ্ক ও রিস্টোর করুন।
        </p>
      </div>

      {isNativeApk && !connected && (
        <div className="p-3 bg-[#CCFBF1]/45 border border-[#0F766E]/25 rounded-xl flex items-start gap-2 text-xs text-slate-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#0F766E]" />
          <p className="leading-relaxed">
            Android APK থেকে সংযোগে ট্যাপ করলে <strong>Chrome ব্রাউজার</strong> খুলবে — অনুমতি দেওয়ার সাথে সাথেই স্বয়ংক্রিয়ভাবে অ্যাপে ফিরে এসে Google Picker ও Drive সিঙ্ক চালু হয়ে যাবে।
          </p>
        </div>
      )}

      {!connected ? (
        <div className="p-4 bg-white border border-slate-200 rounded-xl text-center space-y-3">
          <p className="text-xs text-slate-600">
            আপনার অনুমতি সাপেক্ষে Google Drive ও Google Picker অ্যাক্সেস করে ফাইল বা ফোল্ডার সিঙ্ক করা হবে।
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={isBusy || !isOnline}
              onClick={() => void handleConnect()}
              className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer shadow-xs"
            >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
              <span>
                {busyAction === 'connect'
                  ? isNativeApk
                    ? 'Chrome-এ অনুমতি অপেক্ষমাণ...'
                    : 'সংযুক্ত হচ্ছে...'
                  : 'Sign in with Google'}
              </span>
            </button>
            {busyAction === 'connect' && isNativeApk && (
              <button
                type="button"
                onClick={cancelPendingApkOAuth}
                className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                বাতিল
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="p-3 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {profile?.emailAddress ? `সংযুক্ত: ${profile.emailAddress}` : 'Google Picker সংযুক্ত'}
          </span>
          <button
            type="button"
            onClick={handleDisconnect}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            বিচ্ছিন্ন
          </button>
        </div>
      )}

      {/* Linked Sync File Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <FileJson className="w-4 h-4 text-[#0F766E]" />
            নির্বাচিত সিঙ্ক ফাইল (.json)
          </div>
          {target?.fileId && (
            <button
              type="button"
              onClick={() =>
                persistTarget(
                  target.folderId
                    ? { folderId: target.folderId, folderName: target.folderName, linkedAt: new Date().toISOString() }
                    : null,
                )
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
            >
              <Unlink className="w-3 h-3" />
              ফাইল আনলিংক
            </button>
          )}
        </div>

        {target?.fileId ? (
          <div className="space-y-2.5">
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-semibold text-slate-800 break-all">
              {target.fileName || target.fileId}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBusy || !isOnline}
                onClick={() => setConfirmOverwrite(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {busyAction === 'sync_file' ? 'সিঙ্ক হচ্ছে...' : 'এই ফাইলে সিঙ্ক (আপডেট)'}
              </button>
              <button
                type="button"
                disabled={isBusy || !isOnline}
                onClick={() => void handleRestoreLinkedFile()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] border border-[#0F766E]/20 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <CloudDownload className="w-3.5 h-3.5" />
                {busyAction === 'restore_linked' ? 'আনা হচ্ছে...' : 'এই ফাইল থেকে রিস্টোর'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            কোনো নির্দিষ্ট ফাইল এখনো লিংক করা হয়নি। Google Picker থেকে আগের একটি ফাইল বেছে নিন অথবা নতুন একটি তৈরি করে লিংক করুন।
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBusy || !isOnline}
            onClick={() => void handlePickSyncFile()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            {busyAction === 'pick_file' ? 'Picker খুলছে...' : 'Picker দিয়ে ফাইল বেছে নিন'}
          </button>
          <button
            type="button"
            disabled={isBusy || !isOnline}
            onClick={() => void handleCreateAndLinkFile()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F766E] bg-white border border-[#0F766E]/30 hover:bg-[#CCFBF1]/40 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {busyAction === 'create_file' ? 'তৈরি হচ্ছে...' : 'নতুন ফাইল তৈরি ও লিংক'}
          </button>
        </div>
      </div>

      {/* Linked Sync Folder Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <FolderOpen className="w-4 h-4 text-[#0F766E]" />
            নির্বাচিত সিঙ্ক ফোল্ডার (তারিখ ও সময় অনুযায়ী ব্যাকআপ)
          </div>
          {target?.folderId && (
            <button
              type="button"
              onClick={() =>
                persistTarget(
                  target.fileId
                    ? { fileId: target.fileId, fileName: target.fileName, linkedAt: new Date().toISOString() }
                    : null,
                )
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
            >
              <Unlink className="w-3 h-3" />
              ফোল্ডার আনলিংক
            </button>
          )}
        </div>

        {target?.folderId ? (
          <div className="space-y-2.5">
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 break-all">
              📁 {target.folderName || target.folderId}
            </div>
            <button
              type="button"
              disabled={isBusy || !isOnline}
              onClick={() => void handleSyncToPickedFolder()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'sync_folder' ? 'animate-spin' : ''}`} />
              {busyAction === 'sync_folder'
                ? 'ফোল্ডারে সেভ হচ্ছে...'
                : 'এই ফোল্ডারে নতুন ব্যাকআপ সিঙ্ক করুন'}
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            একটি Drive ফোল্ডার নির্বাচন করলে প্রতিটি ম্যানুয়াল ও অটো ব্যাকআপ (রাত ১১:০০) সরাসরি সেই ফোল্ডারে সংরক্ষিত হবে।
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBusy || !isOnline}
            onClick={() => void handlePickSyncFolder()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {busyAction === 'pick_folder' ? 'Picker খুলছে...' : 'Picker দিয়ে ফোল্ডার বেছে নিন'}
          </button>
          <button
            type="button"
            disabled={isBusy || !isOnline}
            onClick={() => void handlePickAndRestoreAny()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            {busyAction === 'pick_restore' ? 'Picker খুলছে...' : 'যেকোনো ফাইল Picker থেকে রিস্টোর'}
          </button>
        </div>
      </div>

      {/* Mandatory Confirmation Dialog Before Overwriting Linked Drive File */}
      {confirmOverwrite && target?.fileId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">
                Google Drive ফাইল আপডেট নিশ্চিত করুন
              </h3>
              <button
                type="button"
                onClick={() => setConfirmOverwrite(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              আপনি কি আপনার Google Drive-এর <strong className="font-mono text-slate-900 break-all">{target.fileName || target.fileId}</strong> ফাইলটি বর্তমান ডাটা ({toBnDigits(accounts.length)}টি অ্যাকাউন্ট, {toBnDigits(budgets.length)}টি বাজেট, {toBnDigits(expenses.length)}টি খরচ ও {toBnDigits(deposits.length)}টি জমা) দিয়ে ওভাররাইট করতে চান?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOverwrite(false)}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmedSyncLinkedFile()}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer"
              >
                হ্যাঁ, আপডেট করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {browserModal && (
        <DriveBrowserModal
          mode={browserModal.mode}
          accessToken={browserModal.token}
          onSelect={(doc) => void handleBrowserModalSelect(doc)}
          onClose={() => setBrowserModal(null)}
          onAuthExpired={() => {
            setBrowserModal(null);
            setDriveAccessToken(null);
            setConnected(false);
            setProfile(null);
            onConnectedChange(false, null);
            onError('Google Drive সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সংযুক্ত করুন।');
          }}
        />
      )}
    </div>
  );
}
