import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FolderSearch,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  WifiOff,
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
import { auth } from '../firebase/config';
import {
  checkFirebaseDomainAuthorized,
  connectGoogleDrive,
  disconnectGoogleDrive,
  getDriveAccessToken,
  getDriveOAuthConfig,
  hasDrivePickerScope,
  isCapacitorNativeApp,
  setDriveAccessToken,
  subscribeDriveTokenChanges,
  type DomainAuthorizationStatus,
} from '../services/googleDriveAuthService';
import { openGoogleDriveBackupPicker } from '../services/googlePickerService';
import { restoreBackupToFirestore } from '../firebase/budgetService';
import {
  buildDateTimeBackupFilename,
  buildFamilyBudgetBackupPayload,
  downloadDriveBackup,
  getDriveUserProfile,
  listDriveBackupFiles,
  parseBackupFromJson,
  serializeBackupToJson,
  uploadDriveBackup,
  type DriveBackupFileMeta,
  type DriveUserProfile,
  type FamilyBudgetBackupPayload,
} from '../services/driveSyncService';
import { toBnDigits } from '../utils/formatters';
import { PWAInstallButton } from './PWAInstallButton';
import { AppsScriptBridgePanel } from './AppsScriptBridgePanel';
import { GooglePickerSyncPanel } from './GooglePickerSyncPanel';
import { DriveBrowserModal } from './DriveBrowserModal';
import {
  isAppsScriptBridgeConfigured,
  loadAppsScriptBridgeConfig,
  type AppsScriptBridgeConfig,
} from '../services/appsScriptBridgeService';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { AutoDriveSyncController } from '../hooks/useAutoDriveSync';

interface SyncAndExportViewProps {
  uid: string;
  workspace: UserWorkspace | null;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  deposits: Deposit[];
  autoSync: AutoDriveSyncController;
}

type ConfirmModalState =
  | {
      type: 'restore_backup';
      sourceLabel: string;
      backup: FamilyBudgetBackupPayload;
    }
  | null;

function formatIsoDateBn(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const formatted = d.toLocaleString('bn-BD', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return toBnDigits(formatted);
}

function getCustomDriveEmailStorageKey(uid: string): string {
  return `grihakosh_drive_custom_email_${uid}`;
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function loadCustomDriveEmail(uid: string): string {
  if (!uid || typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem(getCustomDriveEmailStorageKey(uid));
    if (!raw) return '';
    return isValidEmail(raw) ? normalizeEmail(raw) : '';
  } catch {
    return '';
  }
}

function saveCustomDriveEmail(uid: string, email: string): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const key = getCustomDriveEmailStorageKey(uid);
    const normalized = normalizeEmail(email);
    if (!normalized) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, normalized);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function SyncAndExportView({
  uid,
  workspace,
  accounts,
  budgets,
  budgetItems,
  expenses,
  deposits,
  autoSync,
}: SyncAndExportViewProps) {
  const isOnline = useOnlineStatus();
  const [driveConnected, setDriveConnected] = useState(() => Boolean(getDriveAccessToken()));
  const [driveUser, setDriveUser] = useState<DriveUserProfile | null>(null);
  const [checkingDrive, setCheckingDrive] = useState(false);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [openingPicker, setOpeningPicker] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloadingKotlinZip, setDownloadingKotlinZip] = useState(false);
  const [loadingLocalBackup, setLoadingLocalBackup] = useState(false);
  const [isDraggingBackup, setIsDraggingBackup] = useState(false);
  const [customEmailInput, setCustomEmailInput] = useState(() => loadCustomDriveEmail(uid));
  const [savedCustomEmail, setSavedCustomEmail] = useState(() => loadCustomDriveEmail(uid));
  const [editingCustomEmail, setEditingCustomEmail] = useState(false);
  const [customEmailError, setCustomEmailError] = useState<string | null>(null);
  const [oauthIssue, setOauthIssue] = useState<
    | 'access_denied'
    | 'origin_mismatch'
    | 'scope_missing'
    | 'webview_unsupported'
    | 'missing_initial_state'
    | null
  >(null);
  const [copiedKey, setCopiedKey] = useState<'email' | 'origin' | null>(null);
  const [domainAuthStatus, setDomainAuthStatus] = useState<DomainAuthorizationStatus | null>(null);
  const [checkingDomainAuth, setCheckingDomainAuth] = useState(false);
  const [bridgeConfig, setBridgeConfig] = useState<AppsScriptBridgeConfig | null>(() =>
    loadAppsScriptBridgeConfig(uid),
  );
  const [driveSyncMethod, setDriveSyncMethod] = useState<
    'apps_script' | 'picker' | 'oauth'
  >('apps_script');
  const [showMoreMethods, setShowMoreMethods] = useState(
    () => Boolean(getDriveAccessToken()),
  );
  const [apkPickerToken, setApkPickerToken] = useState<string | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const oauthConfig = getDriveOAuthConfig();

  const verifyDomainAuth = useCallback(async () => {
    setCheckingDomainAuth(true);
    try {
      const result = await checkFirebaseDomainAuthorized();
      setDomainAuthStatus(result);
    } finally {
      setCheckingDomainAuth(false);
    }
  }, []);

  useEffect(() => {
    void verifyDomainAuth();
  }, [verifyDomainAuth, isOnline]);

  useEffect(() => {
    const loaded = loadCustomDriveEmail(uid);
    setCustomEmailInput(loaded);
    setSavedCustomEmail(loaded);
    setCustomEmailError(null);
    setEditingCustomEmail(false);
    setBridgeConfig(loadAppsScriptBridgeConfig(uid));
  }, [uid]);

  const isBridgeActive = isAppsScriptBridgeConfigured(bridgeConfig);
  const resolvedLoginHint =
    savedCustomEmail || driveUser?.emailAddress || auth.currentUser?.email || undefined;
  const connectedEmail = driveUser?.emailAddress ? normalizeEmail(driveUser.emailAddress) : '';
  const hasEmailMismatch = Boolean(
    driveConnected && savedCustomEmail && connectedEmail && savedCustomEmail !== connectedEmail,
  );
  const targetSyncEmail = isBridgeActive
    ? bridgeConfig?.connectedEmail || bridgeConfig?.customEmail || ''
    : driveUser?.emailAddress || savedCustomEmail || auth.currentUser?.email || '';

  const ensureDriveToken = useCallback(async (): Promise<string> => {
    const existing = getDriveAccessToken();
    if (existing) {
      setDriveConnected(true);
      return existing;
    }
    const freshToken = await connectGoogleDrive(resolvedLoginHint, {
      selectAccount: Boolean(savedCustomEmail),
    });
    setDriveConnected(true);
    return freshToken;
  }, [resolvedLoginHint, savedCustomEmail]);

  const refreshDriveStatus = useCallback(async () => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      setDriveUser(null);
      return;
    }
    setCheckingDrive(true);
    setErrorMsg(null);
    try {
      const [, profile] = await Promise.all([
        listDriveBackupFiles(token),
        getDriveUserProfile(token),
      ]);
      if (profile) setDriveUser(profile);
      setDriveConnected(true);
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive তথ্য পরীক্ষা করা যায়নি।');
      }
    } finally {
      setCheckingDrive(false);
    }
  }, []);

  useEffect(() => {
    if (getDriveAccessToken()) {
      void refreshDriveStatus();
    }
    return subscribeDriveTokenChanges((nextToken) => {
      if (nextToken) {
        setDriveConnected(true);
        void refreshDriveStatus();
        autoSync.notifyDriveConnected();
      } else {
        setDriveConnected(false);
        setDriveUser(null);
      }
    });
  }, [refreshDriveStatus, autoSync.syncCompletedCount]);

  const handleConnectDrive = async (
    overrideEmail?: string,
    options?: { selectAccount?: boolean; forceConsent?: boolean },
  ) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setCustomEmailError(null);
    setOauthIssue(null);
    setCheckingDrive(true);
    const targetHint = overrideEmail !== undefined ? overrideEmail.trim() || undefined : resolvedLoginHint;
    const expectedEmail = targetHint ? normalizeEmail(targetHint) : '';
    try {
      const token = await connectGoogleDrive(targetHint, {
        selectAccount: options?.selectAccount ?? (Boolean(expectedEmail) && !driveConnected),
        forceConsent: options?.forceConsent,
      });
      const [, profile] = await Promise.all([
        listDriveBackupFiles(token),
        getDriveUserProfile(token),
      ]);
      if (profile) setDriveUser(profile);
      setDriveConnected(true);
      setEditingCustomEmail(false);
      setOauthIssue(null);
      autoSync.notifyDriveConnected();

      const actualEmail = profile?.emailAddress ? normalizeEmail(profile.emailAddress) : '';
      if (savedCustomEmail && actualEmail && actualEmail !== savedCustomEmail) {
        setStatusMsg(
          `Google Drive সংযুক্ত হয়েছে (${profile?.emailAddress}), তবে আপনার নির্ধারিত কাস্টম Gmail ছিল ${savedCustomEmail}।`,
        );
      } else {
        setStatusMsg(
          profile?.emailAddress
            ? `Google Cloud OAuth 2.0 এবং Google Drive সফলভাবে সংযুক্ত হয়েছে (${profile.emailAddress})।`
            : 'Google Cloud OAuth 2.0 এবং Google Drive সফলভাবে সংযুক্ত হয়েছে।',
        );
      }
    } catch (err) {
      if (!driveConnected) {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
      }
      if (err instanceof Error && err.message === 'DRIVE_SCOPE_MISSING') {
        setOauthIssue('scope_missing');
        setErrorMsg(
          'Google Drive-এ ফাইল সংরক্ষণের অনুমতি দেওয়া হয়নি। অনুগ্রহ করে পপ-আপে Drive অ্যাক্সেসের সব অপশনে টিক দিয়ে Continue চাপুন।',
        );
      } else if (err instanceof Error && err.message === 'OAUTH_ACCESS_DENIED') {
        setOauthIssue('access_denied');
        setErrorMsg(
          expectedEmail
            ? `"${expectedEmail}" অ্যাকাউন্টের জন্য Google OAuth 2.0 অনুমতি বাতিল বা ব্লক করা হয়েছে। Google Cloud Console-এ অ্যাপটি Testing মোডে থাকলে এই Gmail আইডিটি Test users-এ যুক্ত করুন অথবা অ্যাপটি Publish করুন।`
            : 'Google OAuth 2.0 অনুমতি বাতিল বা ব্লক করা হয়েছে। অ্যাপটি Testing মোডে থাকলে Test users-এ Gmail আইডিটি যুক্ত করুন।',
        );
      } else if (err instanceof Error && err.message === 'OAUTH_ORIGIN_MISMATCH') {
        setOauthIssue('origin_mismatch');
        setErrorMsg(
          'বর্তমান অ্যাপ ডোমেইনটি Firebase Authentication-এর Authorized domains তালিকায় না থাকায় অথবা পপ-আপ অ্যাকশনটি অবৈধ হওয়ায় ("The requested action is invalid") সংযোগ হয়নি। নিচের ডোমেইনটি Firebase Authorized Domains-এ যুক্ত করে আবার চেষ্টা করুন।',
        );
      } else if (err instanceof Error && err.message === 'WEBVIEW_STORAGE_PARTITIONED') {
        setOauthIssue('webview_unsupported');
        setErrorMsg(
          'Android APK বা ইন-অ্যাপ WebView-এ Google পপ-আপ লগইন সমর্থিত নয় (sessionStorage বিচ্ছিন্ন থাকে বলে "missing initial state" দেখায়)। APK থেকে সহজে সিঙ্ক করতে "সহজ Apps Script" ব্যবহার করুন অথবা ফোনের Chrome ব্রাউজারে অ্যাপটি খুলুন।',
        );
      } else if (err instanceof Error && err.message === 'AUTH_MISSING_INITIAL_STATE') {
        setOauthIssue('missing_initial_state');
        setErrorMsg(
          'ব্রাউজারের sessionStorage ব্লক বা মুছে যাওয়ায় Google লগইন সম্পন্ন হয়নি ("missing initial state")। ইনকগনিটো বা স্ট্রিক্ট ট্র্যাকিং প্রোটেকশন বন্ধ করে Chrome ব্রাউজারে চেষ্টা করুন অথবা "সহজ Apps Script" ব্যবহার করুন।',
        );
      } else if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
        setErrorMsg('Google Drive সেশন মেয়াদোত্তীর্ণ বা অসম্পূর্ণ। অনুগ্রহ করে আবার সংযুক্ত করুন।');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive সংযুক্ত করা যায়নি।');
      }
    } finally {
      setCheckingDrive(false);
    }
  };

  const validateAndPersistCustomEmail = (): string | null | 'INVALID' => {
    const trimmed = customEmailInput.trim();
    if (!trimmed) {
      setCustomEmailError(null);
      setSavedCustomEmail('');
      setCustomEmailInput('');
      saveCustomDriveEmail(uid, '');
      return null;
    }
    if (!isValidEmail(trimmed)) {
      setCustomEmailError('সঠিক Gmail বা Google ইমেইল ঠিকানা লিখুন (যেমন: name@gmail.com)।');
      return 'INVALID';
    }
    const normalized = normalizeEmail(trimmed);
    setCustomEmailError(null);
    setCustomEmailInput(normalized);
    setSavedCustomEmail(normalized);
    saveCustomDriveEmail(uid, normalized);
    return normalized;
  };

  const handleSaveCustomEmailOnly = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const result = validateAndPersistCustomEmail();
    if (result === 'INVALID') return;
    setEditingCustomEmail(false);
    setStatusMsg(
      result
        ? `কাস্টম Google Drive Gmail সংরক্ষিত হয়েছে: ${result}`
        : 'কাস্টম Gmail সরানো হয়েছে — সংযোগের সময় যেকোনো Google অ্যাকাউন্ট নির্বাচন করতে পারবেন।',
    );
  };

  const handleSaveAndConnectCustomEmail = async () => {
    const result = validateAndPersistCustomEmail();
    if (result === 'INVALID') return;
    await handleConnectDrive(result ?? '', { selectAccount: true });
  };

  const handleClearCustomEmail = () => {
    setCustomEmailInput('');
    setSavedCustomEmail('');
    setCustomEmailError(null);
    setOauthIssue(null);
    saveCustomDriveEmail(uid, '');
    setStatusMsg('কাস্টম Gmail আইডি মুছে ফেলা হয়েছে।');
  };

  const handleDisconnectDrive = () => {
    disconnectGoogleDrive();
    setDriveConnected(false);
    setDriveUser(null);
    setErrorMsg(null);
    setOauthIssue(null);
    setStatusMsg('Google Drive সংযোগ বিচ্ছিন্ন করা হয়েছে।');
  };

  const handleCopyText = async (value: string, key: 'email' | 'origin') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSyncToDriveNow = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSyncingDrive(true);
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

      let token = await ensureDriveToken();
      let created: DriveBackupFileMeta;
      try {
        created = await uploadDriveBackup(token, payload, 'manual', syncDate);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = await connectGoogleDrive(resolvedLoginHint);
          setDriveConnected(true);
          created = await uploadDriveBackup(token, payload, 'manual', syncDate);
        } else {
          throw err;
        }
      }

      autoSync.markManualSyncSuccess(created);
      setStatusMsg(
        `তারিখ ও সময় অনুযায়ী নতুন ব্যাকআপ (${created.name})${
          driveUser?.emailAddress ? ` [${driveUser.emailAddress}]` : ''
        } Google Drive-এ সংরক্ষিত হয়েছে।`,
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_SCOPE_MISSING') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg(
          'Google Drive-এ ফাইল সংরক্ষণের অনুমতি দেওয়া হয়নি। অনুগ্রহ করে পপ-আপে Drive অ্যাক্সেসের অপশনে টিক দিয়ে Continue চাপুন।',
        );
      } else if (err instanceof Error && err.message === 'WEBVIEW_STORAGE_PARTITIONED') {
        setOauthIssue('webview_unsupported');
        setErrorMsg(
          'Android APK বা ইন-অ্যাপ WebView-এ Google পপ-আপ লগইন সমর্থিত নয় (sessionStorage বিচ্ছিন্ন থাকে বলে "missing initial state" দেখায়)। APK থেকে সহজে সিঙ্ক করতে "সহজ Apps Script" ব্যবহার করুন অথবা Chrome ব্রাউজারে অ্যাপটি খুলুন।',
        );
      } else if (err instanceof Error && err.message === 'AUTH_MISSING_INITIAL_STATE') {
        setOauthIssue('missing_initial_state');
        setErrorMsg(
          'ব্রাউজারের sessionStorage ব্লক বা মুছে যাওয়ায় Google লগইন সম্পন্ন হয়নি ("missing initial state")। Chrome ব্রাউজারে আবার চেষ্টা করুন অথবা "সহজ Apps Script" ব্যবহার করুন।',
        );
      } else if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg('Google Drive অ্যাক্সেসের অনুমতি পাওয়া যায়নি। অনুগ্রহ করে আবার সংযুক্ত করুন।');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive-এ সিঙ্ক করা যায়নি।');
      }
    } finally {
      setSyncingDrive(false);
    }
  };

  const handlePrepareRestoreFromDriveFile = async (targetFile?: DriveBackupFileMeta) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSyncingDrive(true);
    try {
      let token = await ensureDriveToken();
      let fileToRestore = targetFile;

      if (!fileToRestore) {
        let files: DriveBackupFileMeta[];
        try {
          files = await listDriveBackupFiles(token);
        } catch (err) {
          if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
            setDriveAccessToken(null);
            token = await connectGoogleDrive(resolvedLoginHint);
            setDriveConnected(true);
            files = await listDriveBackupFiles(token);
          } else {
            throw err;
          }
        }
        fileToRestore = files[0];
      }

      if (!fileToRestore) {
        setErrorMsg('Google Drive-এ এখনো কোনো সিঙ্ক করা ফাইল পাওয়া যায়নি। প্রথমে "Drive-এ সিঙ্ক করুন" চাপুন।');
        return;
      }

      let backup: FamilyBudgetBackupPayload;
      try {
        backup = await downloadDriveBackup(token, fileToRestore.id);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = await connectGoogleDrive(resolvedLoginHint);
          setDriveConnected(true);
          backup = await downloadDriveBackup(token, fileToRestore.id);
        } else {
          throw err;
        }
      }

      setConfirmModal({
        type: 'restore_backup',
        sourceLabel: `Google Drive (${fileToRestore.name})`,
        backup,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_SCOPE_MISSING') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg(
          'Google Drive-এ ফাইল সংরক্ষণের অনুমতি দেওয়া হয়নি। অনুগ্রহ করে পপ-আপে Drive অ্যাক্সেসের অপশনে টিক দিয়ে Continue চাপুন।',
        );
      } else if (err instanceof Error && err.message === 'WEBVIEW_STORAGE_PARTITIONED') {
        setOauthIssue('webview_unsupported');
        setErrorMsg(
          'Android APK বা ইন-অ্যাপ WebView-এ Google পপ-আপ লগইন সমর্থিত নয় (sessionStorage বিচ্ছিন্ন থাকে বলে "missing initial state" দেখায়)। APK থেকে সহজে সিঙ্ক করতে "সহজ Apps Script" ব্যবহার করুন অথবা Chrome ব্রাউজারে অ্যাপটি খুলুন।',
        );
      } else if (err instanceof Error && err.message === 'AUTH_MISSING_INITIAL_STATE') {
        setOauthIssue('missing_initial_state');
        setErrorMsg(
          'ব্রাউজারের sessionStorage ব্লক বা মুছে যাওয়ায় Google লগইন সম্পন্ন হয়নি ("missing initial state")। Chrome ব্রাউজারে আবার চেষ্টা করুন অথবা "সহজ Apps Script" ব্যবহার করুন।',
        );
      } else if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg('Google Drive অ্যাক্সেসের অনুমতি মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সংযুক্ত করুন।');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive থেকে ব্যাকআপ আনা যায়নি।');
      }
    } finally {
      setSyncingDrive(false);
    }
  };

  const handleRestoreWithGooglePicker = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    let activeHint = resolvedLoginHint;
    let shouldSelectAccount = Boolean(savedCustomEmail);
    if (!driveConnected && customEmailInput.trim()) {
      const validated = validateAndPersistCustomEmail();
      if (validated === 'INVALID') return;
      if (validated) {
        activeHint = validated;
        shouldSelectAccount = true;
      }
    }

    setOpeningPicker(true);
    try {
      let token = getDriveAccessToken();
      if (!token || !hasDrivePickerScope()) {
        token = await connectGoogleDrive(activeHint, {
          forceConsent: Boolean(token),
          selectAccount: shouldSelectAccount,
        });
        const profile = await getDriveUserProfile(token);
        if (profile) setDriveUser(profile);
        setDriveConnected(true);
        autoSync.notifyDriveConnected();
      }

      if (isCapacitorNativeApp()) {
        setApkPickerToken(token);
        return;
      }

      let pickedFile;
      try {
        pickedFile = await openGoogleDriveBackupPicker(token);
      } catch {
        setApkPickerToken(token);
        return;
      }
      if (!pickedFile) {
        return;
      }

      setSyncingDrive(true);
      let backup: FamilyBudgetBackupPayload;
      try {
        backup = await downloadDriveBackup(token, pickedFile.id);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = await connectGoogleDrive(resolvedLoginHint, { forceConsent: true });
          setDriveConnected(true);
          backup = await downloadDriveBackup(token, pickedFile.id);
        } else {
          throw err;
        }
      }

      setConfirmModal({
        type: 'restore_backup',
        sourceLabel: `Google Picker (${pickedFile.name})`,
        backup,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_SCOPE_MISSING') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg(
          'Google Drive ও Google Picker-এর অনুমতি দেওয়া হয়নি। অনুগ্রহ করে পপ-আপে Drive অ্যাক্সেসের অপশনে টিক দিয়ে Continue চাপুন।',
        );
      } else if (err instanceof Error && err.message === 'WEBVIEW_STORAGE_PARTITIONED') {
        setOauthIssue('webview_unsupported');
        setErrorMsg(
          'Android APK বা ইন-অ্যাপ WebView-এ Google Picker পপ-আপ লগইন সমর্থিত নয় (sessionStorage বিচ্ছিন্ন থাকে বলে "missing initial state" দেখায়)। APK থেকে সহজে সিঙ্ক করতে "সহজ Apps Script" ব্যবহার করুন অথবা Chrome ব্রাউজারে অ্যাপটি খুলুন।',
        );
      } else if (err instanceof Error && err.message === 'AUTH_MISSING_INITIAL_STATE') {
        setOauthIssue('missing_initial_state');
        setErrorMsg(
          'ব্রাউজারের sessionStorage ব্লক বা মুছে যাওয়ায় Google লগইন সম্পন্ন হয়নি ("missing initial state")। Chrome ব্রাউজারে আবার চেষ্টা করুন অথবা "সহজ Apps Script" ব্যবহার করুন।',
        );
      } else if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg('Google Drive অ্যাক্সেসের অনুমতি মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সংযুক্ত করুন।');
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Google Picker থেকে ব্যাকআপ ফাইল আনা যায়নি।',
        );
      }
    } finally {
      setOpeningPicker(false);
      setSyncingDrive(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmModal) return;
    setSyncingDrive(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const result = await restoreBackupToFirestore(uid, confirmModal.backup, {
        accounts,
        budgets,
        budgetItems,
        expenses,
        deposits,
      });
      setStatusMsg(
        `${confirmModal.sourceLabel} থেকে রিস্টোর সম্পন্ন: ${toBnDigits(result.importedBudgets)}টি বাজেট, ${toBnDigits(result.importedExpenses)}টি নতুন খরচ ও ${toBnDigits(result.importedDeposits)}টি জমা যুক্ত হয়েছে।`,
      );
      setConfirmModal(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_SCOPE_MISSING') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg(
          'Google Drive-এ ফাইল সংরক্ষণের অনুমতি দেওয়া হয়নি। অনুগ্রহ করে পপ-আপে Drive অ্যাক্সেসের অপশনে টিক দিয়ে Continue চাপুন।',
        );
      } else if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
        setDriveAccessToken(null);
        setDriveUser(null);
        setDriveConnected(false);
        setErrorMsg('Google Drive অ্যাক্সেস পুনরায় অনুমোদন করা প্রয়োজন। অনুগ্রহ করে আবার সংযুক্ত করুন।');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'অপারেশনটি সম্পন্ন করা যায়নি।');
      }
      setConfirmModal(null);
    } finally {
      setSyncingDrive(false);
    }
  };

  const triggerBlobOrApkDownload = (blob: Blob, filename: string) => {
    const win = window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    };
    const isWebViewApk =
      win.Capacitor?.isNativePlatform?.() === true ||
      /;\s*wv\)/i.test(window.navigator.userAgent);

    if (isWebViewApk) {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      const nav = navigator as Navigator & {
        canShare?: (data: { files: File[] }) => boolean;
      };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
        void nav.share({ files: [file], title: filename }).catch(() => undefined);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const a = document.createElement('a');
        a.href = reader.result;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      };
      reader.readAsDataURL(blob);
      return;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  };

  const isValidZipBuffer = (buffer: ArrayBuffer): boolean => {
    const bytes = new Uint8Array(buffer);
    return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  };

  const handleDownloadKotlinZip = async () => {
    if (downloadingKotlinZip) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setDownloadingKotlinZip(true);
    const filename = 'grihakosh-kotlin-android.zip';
    try {
      const response = await fetch(`/${filename}?v=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`সার্ভার থেকে ফাইল পাওয়া যায়নি (${response.status})।`);
      }
      const buffer = await response.arrayBuffer();
      if (!isValidZipBuffer(buffer)) {
        throw new Error('সঠিক ZIP ফাইল পাওয়া যায়নি। পেজটি রিলোড করে আবার চেষ্টা করুন।');
      }
      triggerBlobOrApkDownload(new Blob([buffer], { type: 'application/zip' }), filename);
      setStatusMsg('Kotlin Android Studio প্রজেক্ট (.zip) ডাউনলোড শুরু হয়েছে।');
    } catch (err) {
      try {
        const cachedRes = await fetch(`/${filename}`);
        if (cachedRes.ok) {
          const buffer = await cachedRes.arrayBuffer();
          if (isValidZipBuffer(buffer)) {
            triggerBlobOrApkDownload(new Blob([buffer], { type: 'application/zip' }), filename);
            setStatusMsg('Kotlin Android Studio প্রজেক্ট (.zip) ডাউনলোড শুরু হয়েছে।');
            return;
          }
        }
      } catch {
        // Ignore cache fallback error and surface original error
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Kotlin Android প্রজেক্ট ফাইল ডাউনলোড করা যায়নি।',
      );
    } finally {
      setDownloadingKotlinZip(false);
    }
  };

  const appOriginUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    if (!appOriginUrl) return;
    try {
      await navigator.clipboard.writeText(appOriginUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const processLocalBackupFile = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setLoadingLocalBackup(true);
    try {
      const rawText = await file.text();
      const backup = parseBackupFromJson(rawText);
      setConfirmModal({
        type: 'restore_backup',
        sourceLabel: `লোকাল ফাইল (${file.name})`,
        backup,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ব্যাকআপ ফাইলটি পড়া যায়নি। সঠিক .json ফাইল নির্বাচন করুন।',
      );
    } finally {
      setLoadingLocalBackup(false);
    }
  };

  const handleBackupFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processLocalBackupFile(file);
  };

  const handleBackupDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingBackup(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    void processLocalBackupFile(file);
  };

  const handleDownloadLocalJsonBackup = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const now = new Date();
    const payload = buildFamilyBudgetBackupPayload({
      workspace,
      accounts,
      budgets,
      budgetItems,
      expenses,
      deposits,
      syncMode: 'manual',
      syncDate: now,
    });
    const jsonText = serializeBackupToJson(payload);
    const filename = buildDateTimeBackupFilename(now);
    triggerBlobOrApkDownload(new Blob([jsonText], { type: 'application/json' }), filename);
    setStatusMsg(`লোকাল ব্যাকআপ ফাইল (${filename}) ডাউনলোড শুরু হয়েছে।`);
  };

  return (
    <div className="space-y-6">
      {apkPickerToken && (
        <DriveBrowserModal
          mode="file"
          accessToken={apkPickerToken}
          onClose={() => setApkPickerToken(null)}
          onAuthExpired={() => {
            setApkPickerToken(null);
            setDriveAccessToken(null);
            setDriveUser(null);
            setDriveConnected(false);
            setErrorMsg('Google Drive সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সংযুক্ত করুন।');
          }}
          onSelect={(pickedFile) => {
            const token = apkPickerToken;
            setApkPickerToken(null);
            setSyncingDrive(true);
            void downloadDriveBackup(token, pickedFile.id)
              .then((backup) => {
                setConfirmModal({
                  type: 'restore_backup',
                  sourceLabel: `Google Drive (${pickedFile.name})`,
                  backup,
                });
              })
              .catch((err) => {
                setErrorMsg(
                  err instanceof Error ? err.message : 'Google Drive থেকে ব্যাকআপ ফাইল আনা যায়নি।',
                );
              })
              .finally(() => {
                setSyncingDrive(false);
              });
          }}
        />
      )}

      {statusMsg && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            <span>{errorMsg}</span>
          </div>
          {(oauthIssue === 'access_denied' || oauthIssue === 'origin_mismatch') && (
            <div className="p-3 rounded-lg bg-white border border-red-200 text-xs text-slate-700 space-y-2">
              {oauthIssue === 'access_denied' && savedCustomEmail && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-slate-900 break-all">{savedCustomEmail}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(savedCustomEmail, 'email')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedKey === 'email' ? 'Gmail কপি হয়েছে' : 'Gmail কপি করুন'}
                  </button>
                </div>
              )}
              {oauthIssue === 'origin_mismatch' && appOriginUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-slate-900 break-all">
                    {typeof window !== 'undefined' ? window.location.hostname : appOriginUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        typeof window !== 'undefined' ? window.location.hostname : appOriginUrl,
                        'origin',
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedKey === 'origin' ? 'ডোমেইন কপি হয়েছে' : 'ডোমেইন কপি করুন'}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <a
                  href={
                    oauthIssue === 'origin_mismatch'
                      ? oauthConfig.firebaseAuthDomainsUrl
                      : oauthConfig.consentConsoleUrl
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-md"
                >
                  <ExternalLink className="w-3 h-3" />
                  {oauthIssue === 'origin_mismatch'
                    ? 'Firebase Authorized Domains খুলুন'
                    : 'Google Cloud Audience / Test Users খুলুন'}
                </a>
              </div>
            </div>
          )}
          {(oauthIssue === 'webview_unsupported' || oauthIssue === 'missing_initial_state') && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDriveSyncMethod('apps_script');
                  setOauthIssue(null);
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-md cursor-pointer"
              >
                সহজ Apps Script-এ যান
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Google Drive Synchronization */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#CCFBF1]/70 text-[#0F766E] flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Cloud Synchronization</h2>
                <p className="text-xs text-slate-500">
                  Google Drive-এ স্বয়ংক্রিয় বা ম্যানুয়াল <span className="font-mono">.json</span> ব্যাকআপ ও রিস্টোর করুন
                </p>
              </div>
            </div>

            {driveConnected && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshDriveStatus()}
                  disabled={checkingDrive}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingDrive ? 'animate-spin' : ''}`} />
                  রিফ্রেশ
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectDrive}
                  disabled={checkingDrive || syncingDrive}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                  title="সংযোগ বিচ্ছিন্ন করুন"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  বিচ্ছিন্ন করুন
                </button>
              </div>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-5">
            {/* Local Data Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-center">
              <div>
                <div className="text-xs text-slate-500">অ্যাকাউন্ট</div>
                <div className="text-base font-mono font-bold tabular-nums text-slate-900">
                  {toBnDigits(accounts.length)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">মাসিক বাজেট</div>
                <div className="text-base font-mono font-bold tabular-nums text-slate-900">
                  {toBnDigits(budgets.length)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">দৈনিক খরচ</div>
                <div className="text-base font-mono font-bold tabular-nums text-slate-900">
                  {toBnDigits(expenses.length)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">আয় / জমা</div>
                <div className="text-base font-mono font-bold tabular-nums text-slate-900">
                  {toBnDigits(deposits.length)}
                </div>
              </div>
            </div>

            {!isOnline && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed">
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  অফলাইন মোড চালু আছে — ইন্টারনেট সংযোগ ফিরলে Google Drive সিঙ্ক ব্যবহার করতে পারবেন।
                </span>
              </div>
            )}

            {/* Primary Easy Sync Method Switcher */}
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setDriveSyncMethod('apps_script');
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    driveSyncMethod === 'apps_script'
                      ? 'bg-white text-[#0F766E] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Google Drive (সহজ Apps Script)
                </button>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowMoreMethods((v) => !v)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-[#0F766E] cursor-pointer"
                >
                  {showMoreMethods
                    ? 'অন্যান্য সিঙ্ক অপশন লুকান'
                    : 'আরও সিঙ্ক অপশন (Google Picker / OAuth 2.0)'}
                </button>
              </div>

              {(showMoreMethods ||
                driveSyncMethod === 'picker' ||
                driveSyncMethod === 'oauth') && (
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-50 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setDriveSyncMethod('picker');
                      setErrorMsg(null);
                    }}
                    className={`px-2 py-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      driveSyncMethod === 'picker'
                        ? 'bg-white text-[#0F766E] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Google Picker
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDriveSyncMethod('oauth');
                      setErrorMsg(null);
                    }}
                    className={`px-2 py-2 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      driveSyncMethod === 'oauth'
                        ? 'bg-white text-[#0F766E] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    OAuth 2.0
                  </button>
                </div>
              )}
            </div>

            {driveSyncMethod === 'apps_script' ? (
              <AppsScriptBridgePanel
                uid={uid}
                isOnline={isOnline}
                workspace={workspace}
                accounts={accounts}
                budgets={budgets}
                budgetItems={budgetItems}
                expenses={expenses}
                deposits={deposits}
                defaultEmail={savedCustomEmail || auth.currentUser?.email || ''}
                onStatus={setStatusMsg}
                onError={setErrorMsg}
                onBridgeChanged={(cfg) => {
                  setBridgeConfig(cfg);
                  if (cfg) {
                    autoSync.notifyDriveConnected();
                  }
                }}
                onManualSyncSuccess={(file) => autoSync.markManualSyncSuccess(file)}
                onRequestRestore={(sourceLabel, backup) =>
                  setConfirmModal({
                    type: 'restore_backup',
                    sourceLabel,
                    backup,
                  })
                }
              />
            ) : driveSyncMethod === 'picker' ? (
              <GooglePickerSyncPanel
                uid={uid}
                isOnline={isOnline}
                workspace={workspace}
                accounts={accounts}
                budgets={budgets}
                budgetItems={budgetItems}
                expenses={expenses}
                deposits={deposits}
                defaultEmail={savedCustomEmail || auth.currentUser?.email || ''}
                onStatus={setStatusMsg}
                onError={setErrorMsg}
                onConnectedChange={(isConn, userProfile) => {
                  setDriveConnected(isConn);
                  setDriveUser(userProfile);
                  if (isConn) {
                    autoSync.notifyDriveConnected();
                  }
                }}
                onManualSyncSuccess={(file) => autoSync.markManualSyncSuccess(file)}
                onRequestRestore={(sourceLabel, backup) =>
                  setConfirmModal({
                    type: 'restore_backup',
                    sourceLabel,
                    backup,
                  })
                }
                onSwitchToAppsScript={() => {
                  setDriveSyncMethod('apps_script');
                  setOauthIssue(null);
                  setErrorMsg(null);
                }}
              />
            ) : !driveConnected ? (
              <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed text-center">
                  Google Drive সংযুক্ত করলে প্রতিটি সিঙ্কে বর্তমান তারিখ ও সময় অনুযায়ী (<span className="font-mono font-semibold text-slate-800">grihakosh-DD-MM-YYYY(hh:mm:ss am/pm).json</span>) ব্যাকআপ ফাইল তৈরি হবে। চাইলে নিজের পছন্দমতো যেকোনো কাস্টম Gmail আইডি ব্যবহার করতে পারবেন।
                </p>

                {/* Custom Gmail ID Input + Automatic OAuth 2.0 Trigger */}
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="custom-drive-gmail"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#0F766E]" />
                      কাস্টম Gmail আইডি যোগ করুন (অটো OAuth 2.0 সংযোগ)
                    </label>
                    {(savedCustomEmail || customEmailInput) && (
                      <button
                        type="button"
                        onClick={handleClearCustomEmail}
                        className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        মুছুন
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="custom-drive-gmail"
                      type="email"
                      value={customEmailInput}
                      onChange={(e) => {
                        setCustomEmailInput(e.target.value);
                        if (customEmailError) setCustomEmailError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveAndConnectCustomEmail();
                        }
                      }}
                      placeholder="যেমন: mybackup@gmail.com"
                      autoComplete="email"
                      className="flex-1 px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40 focus:border-[#0F766E]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveAndConnectCustomEmail()}
                      disabled={checkingDrive || openingPicker || !isOnline}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg cursor-pointer shrink-0"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {checkingDrive ? 'OAuth চালু হচ্ছে...' : 'যোগ ও OAuth সংযুক্ত'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCustomEmailOnly}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      শুধু সেভ
                    </button>
                  </div>
                  {customEmailError ? (
                    <p className="text-[11px] text-red-600 font-medium">{customEmailError}</p>
                  ) : (
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Gmail আইডি লিখে <strong>যোগ ও OAuth সংযুক্ত</strong> চাপলেই স্বয়ংক্রিয়ভাবে Google Cloud OAuth 2.0 অনুমতি পপ-আপ চালু হয়ে Google Drive সংযুক্ত হবে।
                    </p>
                  )}

                  {/* Live OAuth 2.0 Readiness Status */}
                  <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-600">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                        <ShieldCheck
                          className={`w-3.5 h-3.5 ${
                            oauthConfig.isConfigured ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        />
                        Google Cloud OAuth 2.0:{' '}
                        {oauthConfig.isConfigured ? (
                          <span className="text-emerald-700 font-semibold">কনফিগার প্রস্তুত</span>
                        ) : (
                          <span className="text-amber-700 font-semibold">কনফিগার প্রয়োজন</span>
                        )}
                      </span>
                      <a
                        href={oauthConfig.consentConsoleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0F766E] font-medium hover:underline"
                      >
                        Cloud Audience
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <p className="text-[10.5px] text-slate-500 leading-relaxed">
                      Google Drive সংযোগ এখন Firebase Auth পপ-আপের (<span className="font-mono">{oauthConfig.authDomain}</span>) মাধ্যমে স্বয়ংক্রিয়ভাবে পরিচালিত হয়, তাই প্রিভিউ/শেয়ার করা URL-এ <span className="font-mono">Error 400: origin_mismatch</span> আর হবে না এবং মূল অ্যাপের লগইন সেশনও অপরিবর্তিত থাকবে।
                    </p>
                    {domainAuthStatus?.authorized === false && domainAuthStatus.hostname && (
                      <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-2">
                        <div className="flex items-start gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                          <span>
                            বর্তমান ডোমেইন (<span className="font-mono font-semibold">{domainAuthStatus.hostname}</span>) Firebase Authentication-এর <strong>Authorized domains</strong> তালিকায় এখনো নেই। Android APK বা <span className="font-mono">localhost</span> থেকে সিঙ্ক চালু করতে একবার এই ডোমেইনটি যুক্ত করুন।
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyText(domainAuthStatus.hostname, 'origin')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-amber-300 rounded-md cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            {copiedKey === 'origin' ? `${domainAuthStatus.hostname} কপি হয়েছে` : `${domainAuthStatus.hostname} কপি`}
                          </button>
                          <a
                            href={oauthConfig.firebaseAuthDomainsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-md"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Firebase Settings খুলুন
                          </a>
                          <button
                            type="button"
                            onClick={() => void verifyDomainAuth()}
                            disabled={checkingDomainAuth}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 disabled:opacity-60 rounded-md cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${checkingDomainAuth ? 'animate-spin' : ''}`} />
                            পুনরায় যাচাই
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleSaveAndConnectCustomEmail()}
                    disabled={checkingDrive || openingPicker || !isOnline}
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
                      {checkingDrive
                        ? 'সংযোগ করা হচ্ছে...'
                        : customEmailInput.trim() && isValidEmail(customEmailInput)
                        ? `${normalizeEmail(customEmailInput)} দিয়ে সংযুক্ত করুন`
                        : 'Google Drive সংযুক্ত করুন'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleRestoreWithGooglePicker()}
                    disabled={checkingDrive || openingPicker || syncingDrive || !isOnline}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                  >
                    <FolderSearch className="w-4 h-4 shrink-0" />
                    <span>
                      {openingPicker ? 'Google Picker খুলছে...' : 'Google Picker দিয়ে রিস্টোর'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      ফাইলের নাম ফরম্যাট:{' '}
                      <span className="font-mono text-[#0F766E]">
                        grihakosh-DD-MM-YYYY(hh:mm:ss am/pm).json
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {driveUser?.emailAddress
                        ? `সংযুক্ত: ${driveUser.emailAddress}`
                        : 'Google Drive সংযুক্ত'}
                    </span>
                  </div>

                  {/* Connected Custom Gmail Switcher */}
                  {!editingCustomEmail ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <span className="text-slate-600">
                        নির্ধারিত Gmail:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {savedCustomEmail || driveUser?.emailAddress || 'ডিফল্ট Google অ্যাকাউন্ট'}
                        </span>
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCustomEmailInput(savedCustomEmail || driveUser?.emailAddress || '');
                            setCustomEmailError(null);
                            setEditingCustomEmail(true);
                          }}
                          disabled={checkingDrive || syncingDrive}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] bg-white border border-[#0F766E]/25 hover:bg-[#CCFBF1]/40 rounded-lg cursor-pointer"
                        >
                          <Mail className="w-3 h-3" />
                          কাস্টম Gmail পরিবর্তন
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConnectDrive('', { selectAccount: true })}
                          disabled={checkingDrive || syncingDrive || !isOnline}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          অ্যাকাউন্ট পাল্টান
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2.5 border-t border-slate-200 space-y-2">
                      <label
                        htmlFor="switch-custom-drive-gmail"
                        className="block text-[11px] font-semibold text-slate-800"
                      >
                        নতুন কাস্টম Gmail আইডি লিখুন
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="switch-custom-drive-gmail"
                          type="email"
                          value={customEmailInput}
                          onChange={(e) => {
                            setCustomEmailInput(e.target.value);
                            if (customEmailError) setCustomEmailError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveAndConnectCustomEmail();
                            }
                          }}
                          placeholder="যেমন: another@gmail.com"
                          autoComplete="email"
                          className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40 focus:border-[#0F766E]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveAndConnectCustomEmail()}
                          disabled={checkingDrive || syncingDrive || !isOnline}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg cursor-pointer shrink-0"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          সংযুক্ত করুন
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveCustomEmailOnly}
                          disabled={checkingDrive || syncingDrive}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-[11px] font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-lg cursor-pointer shrink-0"
                        >
                          সেভ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomEmailInput(savedCustomEmail);
                            setCustomEmailError(null);
                            setEditingCustomEmail(false);
                          }}
                          className="inline-flex items-center justify-center px-2.5 py-2 text-[11px] font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
                        >
                          বাতিল
                        </button>
                      </div>
                      {customEmailError && (
                        <p className="text-[11px] text-red-600 font-medium">{customEmailError}</p>
                      )}
                    </div>
                  )}

                  {hasEmailMismatch && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                      <span className="text-[11px] leading-relaxed">
                        সতর্কতা: নির্ধারিত কাস্টম Gmail <span className="font-mono font-semibold">{savedCustomEmail}</span>, কিন্তু বর্তমানে <span className="font-mono font-semibold">{driveUser?.emailAddress}</span> সংযুক্ত আছে।
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleConnectDrive(savedCustomEmail, { selectAccount: true })}
                        disabled={checkingDrive || syncingDrive || !isOnline}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg cursor-pointer shrink-0"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        {savedCustomEmail}-এ যান
                      </button>
                    </div>
                  )}

                  <p className="text-slate-500">
                    প্রতিটি সিঙ্কে বর্তমান তারিখ ও সময় অনুযায়ী আলাদা ফাইল তৈরি হয়ে সংরক্ষিত থাকে। চাইলে Google Picker দিয়ে পুরনো যেকোনো ব্যাকআপ ফাইল বেছে রিস্টোর করতে পারবেন।
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={syncingDrive || openingPicker || !isOnline}
                    onClick={() => void handleSyncToDriveNow()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4 shrink-0" />
                    <span>
                      {syncingDrive && !openingPicker
                        ? 'সিঙ্ক হচ্ছে...'
                        : 'Drive-এ সিঙ্ক করুন (Date & Time)'}
                    </span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={syncingDrive || openingPicker || !isOnline}
                      onClick={() => void handleRestoreWithGooglePicker()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] border border-[#0F766E]/20 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                    >
                      <FolderSearch className="w-4 h-4 shrink-0" />
                      <span>
                        {openingPicker ? 'Google Picker খুলছে...' : 'Google Picker দিয়ে রিস্টোর'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={syncingDrive || openingPicker || !isOnline}
                      onClick={() => void handlePrepareRestoreFromDriveFile()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                    >
                      <CloudDownload className="w-4 h-4 shrink-0" />
                      <span>সর্বশেষ ফাইল থেকে রিস্টোর</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Auto Synchronization Option (Daily at 11:00 PM, Date & Time wise) */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-[#0F766E] flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      Auto Synchronization (প্রতিদিন রাত ১১:০০ / 11 PM)
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={autoSync.settings.enabled}
                  aria-label="Auto Synchronization চালু বা বন্ধ করুন"
                  onClick={() => autoSync.toggleAutoSync(!autoSync.settings.enabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-1 ${
                    autoSync.settings.enabled ? 'bg-[#0F766E]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                      autoSync.settings.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="pl-10 text-xs space-y-1.5">
                {!autoSync.settings.enabled ? (
                  <p className="text-slate-500">
                    বন্ধ আছে — চালু করলে প্রতিদিন রাত ১১:০০-টায় তারিখ ও সময় অনুযায়ী নামে অটো ব্যাকআপ (.json) সংরক্ষিত হবে।
                  </p>
                ) : autoSync.autoSyncing ? (
                  <p className="text-[#0F766E] font-medium flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    অটো সিঙ্ক চলছে...
                  </p>
                ) : !isBridgeActive &&
                  (autoSync.pendingNeedReconnect ||
                    (!driveConnected && autoSync.settings.lastStatus === 'auth_required')) ? (
                  <div className="space-y-1.5">
                    <p className="text-amber-700 font-medium">
                      রাত ১১টার পরের অটো সিঙ্ক অপেক্ষমাণ — Apps Script ব্রিজ অথবা Google Drive OAuth সংযুক্ত করলেই স্বয়ংক্রিয় সিঙ্ক সম্পন্ন হবে।
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setDriveSyncMethod('apps_script')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer"
                      >
                        Apps Script ব্রিজ সেটআপ করুন
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDriveSyncMethod('oauth');
                          void handleConnectDrive();
                        }}
                        disabled={checkingDrive}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#0F766E] bg-white border border-[#0F766E]/30 hover:bg-[#CCFBF1]/40 rounded-lg cursor-pointer"
                      >
                        OAuth দিয়ে সংযুক্ত করুন
                      </button>
                    </div>
                  </div>
                ) : autoSync.settings.lastStatus === 'error' && autoSync.settings.lastError ? (
                  <p className="text-red-700">
                    সর্বশেষ অটো সিঙ্ক ত্রুটি: {autoSync.settings.lastError}
                  </p>
                ) : (
                  <div className="space-y-1 text-slate-600">
                    <p className="text-emerald-700 font-medium">
                      {autoSync.isCurrentCycleSynced
                        ? 'চালু আছে · আজ রাত ১১:০০-এর অটো সিঙ্ক সম্পন্ন হয়েছে'
                        : new Date().getHours() >= 23
                        ? 'চালু আছে · পরবর্তী অটো সিঙ্ক আগামীকাল রাত ১১:০০-টায়'
                        : 'চালু আছে · পরবর্তী অটো সিঙ্ক আজ রাত ১১:০০-টায়'}
                    </p>
                    {isBridgeActive && (
                      <p className="text-[#0F766E] font-medium">
                        মাধ্যম: Google Apps Script ব্রিজ (স্থায়ী সংযোগ, OAuth পপ-আপ প্রয়োজন নেই)
                      </p>
                    )}
                    {autoSync.settings.lastSyncedAt && (
                      <p className="text-slate-500">
                        সর্বশেষ অটো সিঙ্ক: {formatIsoDateBn(autoSync.settings.lastSyncedAt)}
                        {autoSync.settings.lastSyncedFileName
                          ? ` (${autoSync.settings.lastSyncedFileName})`
                          : ''}
                      </p>
                    )}
                    {targetSyncEmail && (
                      <p className="text-slate-500">
                        টার্গেট Drive Gmail:{' '}
                        <span className="font-mono font-medium text-slate-700">{targetSyncEmail}</span>
                      </p>
                    )}
                    {!driveConnected && !isBridgeActive && (
                      <p className="text-slate-500">
                        অটো সিঙ্ক স্বয়ংক্রিয়ভাবে চলতে Apps Script ব্রিজ অথবা Google Drive OAuth সংযুক্ত রাখুন।
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          </section>

          {/* Local JSON Backup Upload & Restore */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#CCFBF1]/70 text-[#0F766E] flex items-center justify-center shrink-0">
                  <FileJson className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    লোকাল ব্যাকআপ ফাইল আপলোড ও রিস্টোর (.json)
                  </h2>
                  <p className="text-xs text-slate-500">
                    ডিভাইস থেকে গৃহকোষ <span className="font-mono">.json</span> ব্যাকআপ ফাইল আপলোড করে ডাটা ফিরিয়ে আনুন অথবা ডাউনলোড করুন
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <input
                ref={backupFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleBackupFileInputChange}
                className="sr-only"
                aria-label="গৃহকোষ JSON ব্যাকআপ ফাইল নির্বাচন করুন"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingBackup(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingBackup(false);
                }}
                onDrop={handleBackupDrop}
                className={`p-5 border-2 border-dashed rounded-xl text-center space-y-3 transition-colors ${
                  isDraggingBackup
                    ? 'border-[#0F766E] bg-[#CCFBF1]/30'
                    : 'border-slate-300 bg-slate-50/70'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-white border border-slate-200 text-[#0F766E] flex items-center justify-center mx-auto">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs sm:text-sm font-medium text-slate-800">
                    আপনার <span className="font-mono font-semibold">.json</span> ব্যাকআপ ফাইলটি এখানে টেনে আনুন অথবা নিচের বাটনে চাপুন
                  </p>
                  <p className="text-xs text-slate-500">
                    আপলোড করার আগে ফাইলের পরিবার, অ্যাকাউন্ট, বাজেট ও খরচের সারসংক্ষেপ দেখে নিশ্চিত করতে পারবেন
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={loadingLocalBackup || syncingDrive}
                    onClick={() => backupFileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>
                      {loadingLocalBackup
                        ? 'ফাইল পড়া হচ্ছে...'
                        : 'ব্যাকআপ ফাইল (.json) আপলোড করুন'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={loadingLocalBackup || syncingDrive}
                    onClick={handleDownloadLocalJsonBackup}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>লোকাল ব্যাকআপ ডাউনলোড (.json)</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Mobile App / APK Guide */}
        <section className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#CCFBF1]/70 text-[#0F766E] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Android মোবাইল অ্যাপ ও APK</h2>
                <p className="text-xs text-slate-500">
                  সরাসরি ফোনে ইনস্টল অথবা Android APK তৈরির পদ্ধতি
                </p>
              </div>
            </div>

            <PWAInstallButton variant="sidebar" />

            <button
              type="button"
              onClick={() => void handleDownloadKotlinZip()}
              disabled={downloadingKotlinZip}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>
                {downloadingKotlinZip
                  ? 'Kotlin Android প্রজেক্ট প্রস্তুত হচ্ছে...'
                  : 'Kotlin Android Studio প্রজেক্ট (.zip) ডাউনলোড করুন'}
              </span>
            </button>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs text-slate-600 leading-relaxed">
              <p className="font-semibold text-slate-800">ডাউনলোডযোগ্য .apk ফাইল সম্পর্কে:</p>
              <p>
                এই ওয়েব সার্ভারটিতে Android SDK ও Gradle না থাকায় এখান থেকে সরাসরি সাইন করা <span className="font-mono">.apk</span> বাইনারি তৈরি করা সম্ভব নয়। তবে দুটি সহজ উপায়ে আপনার ফোনে অ্যাপটি ব্যবহার বা <span className="font-mono">.apk</span> তৈরি করতে পারবেন:
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  <strong>তাৎক্ষণিক ইনস্টল (PWA):</strong> Android Chrome মেনু থেকে <em>Install app</em> / <em>Add to Home screen</em> চাপলে এটি সরাসরি অ্যাপ আইকনসহ পূর্ণাঙ্গ মোবাইল অ্যাপ হিসেবে চলবে।
                </li>
                <li>
                  <strong>PWABuilder দিয়ে APK:</strong> নিচের অ্যাপ URL কপি করে <a href="https://www.pwabuilder.com" target="_blank" rel="noopener noreferrer" className="text-[#0F766E] font-semibold hover:underline">pwabuilder.com</a>-এ পেস্ট করলে Android <span className="font-mono">.apk</span> প্যাকেজ ডাউনলোড করতে পারবেন।
                </li>
              </ol>

              {appOriginUrl && (
                <div className="pt-2 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={appOriginUrl}
                    aria-label="অ্যাপ URL"
                    className="flex-1 px-2.5 py-1.5 text-[11px] font-mono bg-white border border-slate-300 rounded-lg text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedUrl ? 'কপি হয়েছে' : 'কপি'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Mandatory Confirmation Dialog for Data Restore */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">
                {`${confirmModal.sourceLabel} থেকে ডাটা রিস্টোর নিশ্চিত করুন`}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs sm:text-sm text-slate-600 space-y-2 leading-relaxed">
              <p>
                <strong>{confirmModal.sourceLabel}</strong>-এর ব্যাকআপ (সময়:{' '}
                {formatIsoDateBn(confirmModal.backup.syncedAt)}) আপনার অ্যাকাউন্টে যুক্ত ও আপডেট করা হবে।
              </p>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1">
                <div>পরিবার: {confirmModal.backup.workspace?.familyName || '—'}</div>
                <div>
                  অ্যাকাউন্ট: {toBnDigits(confirmModal.backup.accounts.length)}টি · বাজেট:{' '}
                  {toBnDigits(confirmModal.backup.budgets.length)}টি · খরচ:{' '}
                  {toBnDigits(confirmModal.backup.expenses.length)}টি
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={syncingDrive}
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={syncingDrive}
                onClick={() => void handleConfirmAction()}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {syncingDrive ? 'সম্পন্ন হচ্ছে...' : 'রিস্টোর নিশ্চিত করুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
