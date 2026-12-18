import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CloudDownload,
  CloudUpload,
  Copy,
  ExternalLink,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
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
  connectGoogleDriveNative,
  disconnectGoogleDrive,
  getDriveAccessToken,
  getDriveOAuthConfig,
  setDriveAccessToken,
} from '../services/googleDriveAuthService';
import {
  getNativeAndroidAppInfo,
  isNativeAndroidDriveAuthAvailable,
  loadNativeDriveEmail,
  saveNativeDriveEmail,
  type NativeAppInfo,
} from '../services/nativeGoogleDriveAuth';
import {
  buildFamilyBudgetBackupPayload,
  downloadDriveBackup,
  getDriveUserProfile,
  listDriveBackupFiles,
  uploadDriveBackup,
  type DriveBackupFileMeta,
  type DriveUserProfile,
  type FamilyBudgetBackupPayload,
} from '../services/driveSyncService';
import { toBnDigits } from '../utils/formatters';

interface NativeAndroidDrivePanelProps {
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
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function formatDateBn(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return toBnDigits(
    d.toLocaleString('bn-BD', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  );
}

export function NativeAndroidDrivePanel({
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
}: NativeAndroidDrivePanelProps) {
  const isAvailable = isNativeAndroidDriveAuthAvailable();
  const oauthConfig = getDriveOAuthConfig();

  const [appInfo, setAppInfo] = useState<NativeAppInfo | null>(null);
  const [emailInput, setEmailInput] = useState(() => loadNativeDriveEmail(uid) || defaultEmail || '');
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [connected, setConnected] = useState(() => Boolean(getDriveAccessToken()));
  const [profile, setProfile] = useState<DriveUserProfile | null>(null);
  const [files, setFiles] = useState<DriveBackupFileMeta[]>([]);
  const [filesLoaded, setFilesLoaded] = useState(false);
  const [developerError, setDeveloperError] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'pkg' | 'sha1' | null>(null);

  useEffect(() => {
    setEmailInput(loadNativeDriveEmail(uid) || '');
  }, [uid]);

  useEffect(() => {
    if (!isAvailable) return;
    let active = true;
    void getNativeAndroidAppInfo().then((info) => {
      if (active && info) {
        setAppInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, [isAvailable]);

  useEffect(() => {
    const token = getDriveAccessToken();
    if (!token || !isAvailable) return;
    let active = true;
    void getDriveUserProfile(token).then((user) => {
      if (!active) return;
      if (user) {
        setProfile(user);
        setConnected(true);
      }
    });
    return () => {
      active = false;
    };
  }, [isAvailable]);

  const handleCopy = async (value: string, key: 'pkg' | 'sha1') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      onError('কপি করা যায়নি। অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
    }
  };

  const handleConnect = async (overrideEmail?: string) => {
    onError(null);
    onStatus(null);
    setDeveloperError(false);

    const candidateEmail = (overrideEmail !== undefined ? overrideEmail : emailInput).trim().toLowerCase();
    if (candidateEmail && !isValidEmail(candidateEmail)) {
      onError('সঠিক Gmail আইডি লিখুন অথবা ঘরটি খালি রেখে ফোনের যেকোনো Google অ্যাকাউন্ট বাছাই করুন।');
      return;
    }

    setConnecting(true);
    try {
      const authResult = await connectGoogleDriveNative(candidateEmail || undefined, uid);
      const user = await getDriveUserProfile(authResult.accessToken);
      const resolvedProfile: DriveUserProfile | null = user || (authResult.email ? { emailAddress: authResult.email } : null);
      setProfile(resolvedProfile);
      setConnected(true);
      if (resolvedProfile?.emailAddress) {
        saveNativeDriveEmail(uid, resolvedProfile.emailAddress);
        setEmailInput(resolvedProfile.emailAddress);
      }
      onConnectedChange(true, resolvedProfile);
      onStatus(
        resolvedProfile?.emailAddress
          ? `Android Native Google Sign-In সফল হয়েছে (${resolvedProfile.emailAddress})।`
          : 'Android Native Google Sign-In সফল হয়েছে।',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'NATIVE_DEVELOPER_ERROR') {
        setDeveloperError(true);
        onError(
          'Google Cloud Console-এ এই APK-এর Package Name এবং SHA-1 fingerprint দিয়ে Android OAuth Client এখনো যুক্ত করা হয়নি। নিচের তথ্য কপি করে একবার যুক্ত করুন।',
        );
      } else if (msg === 'DRIVE_SCOPE_MISSING') {
        setDriveAccessToken(null);
        setConnected(false);
        setProfile(null);
        onConnectedChange(false, null);
        onError('Google Drive অ্যাক্সেসের সব অনুমতি দেওয়া হয়নি। অনুগ্রহ করে আবার চেষ্টা করে অনুমতি দিন।');
      } else {
        onError(msg || 'Android Native Google Sign-In সম্পন্ন করা যায়নি।');
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    disconnectGoogleDrive();
    saveNativeDriveEmail(uid, '');
    setConnected(false);
    setProfile(null);
    setFiles([]);
    setFilesLoaded(false);
    setDeveloperError(false);
    onConnectedChange(false, null);
    onError(null);
    onStatus('Android Native Google Drive সংযোগ বিচ্ছিন্ন করা হয়েছে।');
  };

  const ensureToken = async (): Promise<string> => {
    const existing = getDriveAccessToken();
    if (existing) return existing;
    const result = await connectGoogleDriveNative(emailInput.trim() || undefined, uid);
    setConnected(true);
    return result.accessToken;
  };

  const handleSyncNow = async () => {
    onError(null);
    onStatus(null);
    setSyncing(true);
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

      let token = await ensureToken();
      let created: DriveBackupFileMeta;
      try {
        created = await uploadDriveBackup(token, payload, 'manual', syncDate);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = (await connectGoogleDriveNative(emailInput.trim() || undefined, uid)).accessToken;
          created = await uploadDriveBackup(token, payload, 'manual', syncDate);
        } else {
          throw err;
        }
      }

      onManualSyncSuccess(created);
      setFiles((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setFilesLoaded(true);
      onStatus(
        `তারিখ ও সময় অনুযায়ী নতুন ব্যাকআপ (${created.name})${
          profile?.emailAddress ? ` [${profile.emailAddress}]` : ''
        } Google Drive-এ সংরক্ষিত হয়েছে।`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Google Drive-এ সিঙ্ক করা যায়নি।');
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadFiles = async () => {
    onError(null);
    setLoadingFiles(true);
    try {
      let token = await ensureToken();
      let list: DriveBackupFileMeta[];
      try {
        list = await listDriveBackupFiles(token);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          setDriveAccessToken(null);
          token = (await connectGoogleDriveNative(emailInput.trim() || undefined, uid)).accessToken;
          list = await listDriveBackupFiles(token);
        } else {
          throw err;
        }
      }
      setFiles(list);
      setFilesLoaded(true);
      if (list.length === 0) {
        onStatus('Google Drive-এ এখনো কোনো সিঙ্ক করা ফাইল পাওয়া যায়নি। প্রথমে "Drive-এ সিঙ্ক করুন" চাপুন।');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ব্যাকআপ তালিকা আনা যায়নি।');
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleRestore = async (target?: DriveBackupFileMeta) => {
    onError(null);
    onStatus(null);
    setDownloadingId(target?.id || 'latest');
    try {
      let token = await ensureToken();
      let fileToRestore = target;
      if (!fileToRestore) {
        const list = await listDriveBackupFiles(token);
        setFiles(list);
        setFilesLoaded(true);
        fileToRestore = list[0];
      }
      if (!fileToRestore) {
        onError('Google Drive-এ এখনো কোনো সিঙ্ক করা ফাইল পাওয়া যায়নি।');
        return;
      }
      const backup = await downloadDriveBackup(token, fileToRestore.id);
      onRequestRestore(`Google Drive (${fileToRestore.name})`, backup);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ব্যাকআপ ফাইল আনা যায়নি।');
    } finally {
      setDownloadingId(null);
    }
  };

  const displayPackageName = appInfo?.packageName || 'com.grihakosh.app';

  return (
    <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
      <div className="text-xs text-slate-600 leading-relaxed space-y-1">
        <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
          <Smartphone className="w-4 h-4 text-[#0F766E]" />
          Android Native Google Sign-In (Google Play Services)
        </p>
        <p>
          এটি সরাসরি ফোনের নিজস্ব Google অ্যাকাউন্ট সিস্টেম দিয়ে Drive অ্যাক্সেস নেয়—ফলে কোনো WebView পপ-আপ, <span className="font-mono">localhost</span> বা Firebase Authorized Domains-এর ঝামেলা হয় না।
        </p>
      </div>

      {!isAvailable && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            এই সুবিধাটি শুধুমাত্র ইনস্টল করা <strong>Android APK</strong>-এর ভেতরে চালু হবে। ওয়েব ব্রাউজার থেকে সিঙ্ক করতে <strong>Apps Script ব্রিজ</strong> অথবা <strong>OAuth 2.0 (ওয়েব)</strong> ট্যাব ব্যবহার করুন।
          </span>
        </div>
      )}

      {/* One-time Android OAuth Client Setup Info */}
      <div
        className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
          developerError ? 'bg-red-50 border-red-200 text-red-900' : 'bg-white border-slate-200 text-slate-700'
        }`}
      >
        <div className="font-semibold text-slate-900">
          এককালীন Android OAuth Client তথ্য (Google Cloud Console)
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
            <div className="min-w-0">
              <div className="text-[10.5px] text-slate-500">Package Name</div>
              <div className="font-mono text-[11px] font-semibold text-slate-900 break-all">
                {displayPackageName}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(displayPackageName, 'pkg')}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
            >
              <Copy className="w-3 h-3" />
              {copiedKey === 'pkg' ? 'কপি হয়েছে' : 'কপি'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
            <div className="min-w-0">
              <div className="text-[10.5px] text-slate-500">SHA-1 Certificate Fingerprint</div>
              <div className="font-mono text-[11px] font-semibold text-slate-900 break-all">
                {appInfo?.sha1
                  ? appInfo.sha1
                  : isAvailable
                  ? 'পড়া যাচ্ছে...'
                  : 'APK ইনস্টল করে এই ট্যাব খুললে SHA-1 অটো দেখা যাবে'}
              </div>
            </div>
            {appInfo?.sha1 && (
              <button
                type="button"
                onClick={() => void handleCopy(appInfo.sha1, 'sha1')}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
              >
                <Copy className="w-3 h-3" />
                {copiedKey === 'sha1' ? 'কপি হয়েছে' : 'কপি'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-600">
          <span>
            Google Cloud → Credentials → <strong>Create OAuth client ID → Android</strong>-এ এই দুটি বসালেই হবে।
          </span>
          <a
            href={oauthConfig.credentialsConsoleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#0F766E] hover:underline shrink-0"
          >
            Cloud Credentials খুলুন
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {!connected ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="native-drive-email"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800"
            >
              <Mail className="w-3.5 h-3.5 text-[#0F766E]" />
              কাস্টম Gmail আইডি (ঐচ্ছিক — খালি রাখলে ফোনের যেকোনো অ্যাকাউন্ট বাছাই করতে পারবেন)
            </label>
            <input
              id="native-drive-email"
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="যেমন: mybackup@gmail.com"
              autoComplete="email"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40 focus:border-[#0F766E]"
            />
          </div>

          <button
            type="button"
            disabled={!isAvailable || connecting || !isOnline}
            onClick={() => void handleConnect()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {connecting ? 'Google Play Services চালু হচ্ছে...' : 'Android Native দিয়ে সংযুক্ত করুন'}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="p-3 bg-white border border-slate-200 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {profile?.emailAddress
                ? `সংযুক্ত: ${profile.emailAddress}`
                : 'Android Native Google Drive সংযুক্ত'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={connecting || !isAvailable || !isOnline}
                onClick={() => void handleConnect('')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <ArrowLeftRight className="w-3 h-3" />
                অ্যাকাউন্ট পাল্টান
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                বিচ্ছিন্ন
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={syncing || loadingFiles || Boolean(downloadingId) || !isOnline}
            onClick={() => void handleSyncNow()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <CloudUpload className="w-4 h-4 shrink-0" />
            <span>{syncing ? 'সিঙ্ক হচ্ছে...' : 'Drive-এ সিঙ্ক করুন (Date & Time)'}</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={syncing || loadingFiles || Boolean(downloadingId) || !isOnline}
              onClick={() => void handleRestore()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] border border-[#0F766E]/20 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <CloudDownload className="w-4 h-4 shrink-0" />
              <span>
                {downloadingId === 'latest' ? 'আনা হচ্ছে...' : 'সর্বশেষ ফাইল থেকে রিস্টোর'}
              </span>
            </button>

            <button
              type="button"
              disabled={syncing || loadingFiles || Boolean(downloadingId) || !isOnline}
              onClick={() => void handleLoadFiles()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${loadingFiles ? 'animate-spin' : ''}`} />
              <span>{loadingFiles ? 'লোড হচ্ছে...' : 'Drive ব্যাকআপ তালিকা'}</span>
            </button>
          </div>

          {filesLoaded && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-700 flex items-center justify-between">
                <span>Google Drive ব্যাকআপ ফাইল ({toBnDigits(files.length)}টি)</span>
                <button
                  type="button"
                  onClick={() => setFilesLoaded(false)}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  লুকান
                </button>
              </div>
              {files.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  এখনো কোনো ব্যাকআপ ফাইল পাওয়া যায়নি।
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {files.map((file) => (
                    <li
                      key={file.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium text-slate-800 truncate">
                          {file.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateBn(file.modifiedTime || file.createdTime)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(downloadingId) || !isOnline}
                        onClick={() => void handleRestore(file)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] disabled:opacity-60 rounded-lg cursor-pointer shrink-0"
                      >
                        <CloudDownload className="w-3 h-3" />
                        {downloadingId === file.id ? 'লোড...' : 'রিস্টোর'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
