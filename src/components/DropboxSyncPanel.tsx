import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  ExternalLink,
  FileJson,
  FolderOpen,
  LogOut,
  RefreshCw,
  ShieldCheck,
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
  DROPBOX_NATIVE_REDIRECT_URI,
  completeNativeDropboxRedirect,
  disconnectDropbox,
  downloadDropboxBackup,
  ensureValidDropboxAccessToken,
  getDefaultDropboxFolderPath,
  getDropboxDisplayFolderPath,
  getDropboxWebRedirectUri,
  isDropboxConfiguredAndLinked,
  listDropboxBackupFiles,
  loadDropboxConfig,
  saveDropboxConfig,
  startDropboxPkceConnect,
  uploadDropboxBackup,
  validateDropboxAppKey,
  type DropboxBackupFileMeta,
  type DropboxConfig,
} from '../services/dropboxSyncService';
import {
  buildFamilyBudgetBackupPayload,
  type DriveBackupFileMeta,
  type FamilyBudgetBackupPayload,
} from '../services/driveSyncService';
import { toBnDigits } from '../utils/formatters';

interface DropboxSyncPanelProps {
  uid: string;
  isOnline: boolean;
  workspace: UserWorkspace | null;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  deposits: Deposit[];
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
  onConnectionChanged: (connected: boolean, email?: string) => void;
  onManualSyncSuccess: (file: DriveBackupFileMeta) => void;
  onRequestRestore: (sourceLabel: string, backup: FamilyBudgetBackupPayload) => void;
}

function formatFileSizeBn(sizeStr?: string): string {
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${toBnDigits(bytes)} B`;
  const kb = bytes / 1024;
  return `${toBnDigits(kb.toFixed(1))} KB`;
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

export function DropboxSyncPanel({
  uid,
  isOnline,
  workspace,
  accounts,
  budgets,
  budgetItems,
  expenses,
  deposits,
  onStatus,
  onError,
  onConnectionChanged,
  onManualSyncSuccess,
  onRequestRestore,
}: DropboxSyncPanelProps) {
  const [config, setConfig] = useState<DropboxConfig | null>(() => loadDropboxConfig(uid));
  const [connected, setConnected] = useState(() => isDropboxConfiguredAndLinked(uid));
  const [appKeyInput, setAppKeyInput] = useState(() => loadDropboxConfig(uid)?.appKey || '');
  const [folderInput, setFolderInput] = useState(() =>
    getDropboxDisplayFolderPath(loadDropboxConfig(uid)?.folderPath ?? getDefaultDropboxFolderPath()),
  );
  const [rememberSession, setRememberSession] = useState(
    () => loadDropboxConfig(uid)?.rememberSession ?? true,
  );
  const [files, setFiles] = useState<DropboxBackupFileMeta[]>([]);
  const [busyAction, setBusyAction] = useState<
    null | 'connect' | 'refresh' | 'upload' | 'download' | 'disconnect'
  >(null);
  const [copiedKey, setCopiedKey] = useState<null | 'web' | 'native'>(null);
  const [showGuide, setShowGuide] = useState(() => !isDropboxConfiguredAndLinked(uid));

  const webRedirectUri = getDropboxWebRedirectUri();
  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    const loaded = loadDropboxConfig(uid);
    const linked = isDropboxConfiguredAndLinked(uid);
    setConfig(loaded);
    setConnected(linked);
    setAppKeyInput(loaded?.appKey || '');
    setFolderInput(getDropboxDisplayFolderPath(loaded?.folderPath ?? getDefaultDropboxFolderPath()));
    setRememberSession(loaded?.rememberSession ?? true);
    setFiles([]);
  }, [uid]);

  const refreshFiles = useCallback(
    async (silent = false) => {
      if (!isOnline || !isDropboxConfiguredAndLinked(uid)) return;
      if (!silent) {
        onError(null);
        setBusyAction('refresh');
      }
      try {
        const token = await ensureValidDropboxAccessToken(uid);
        const latestCfg = loadDropboxConfig(uid);
        const list = await listDropboxBackupFiles(token, latestCfg?.folderPath);
        setFiles(list);
        setConnected(true);
        setConfig(latestCfg);
      } catch (err) {
        if (err instanceof Error && err.message === 'DROPBOX_AUTH_EXPIRED') {
          setConnected(false);
          onConnectionChanged(false);
          if (!silent) {
            onError('Dropbox সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সংযুক্ত করুন।');
          }
        } else if (!silent) {
          onError(err instanceof Error ? err.message : 'Dropbox ফাইল তালিকা আনা যায়নি।');
        }
      } finally {
        if (!silent) {
          setBusyAction(null);
        }
      }
    },
    [uid, isOnline, onError, onConnectionChanged],
  );

  useEffect(() => {
    if (connected && isOnline) {
      void refreshFiles(true);
    }
  }, [connected, isOnline, refreshFiles]);

  // Catch Dropbox OAuth redirect on Android Capacitor APK
  useEffect(() => {
    if (!isNative) return;
    const listenerPromise = CapApp.addListener('appUrlOpen', ({ url }) => {
      if (!url || !url.startsWith(DROPBOX_NATIVE_REDIRECT_URI)) return;
      setBusyAction('connect');
      onError(null);
      onStatus(null);
      void completeNativeDropboxRedirect(url)
        .then((res) => {
          if (!res) return;
          const updatedCfg = loadDropboxConfig(res.uid);
          setConfig(updatedCfg);
          setConnected(true);
          setShowGuide(false);
          onConnectionChanged(true, res.profile?.email);
          onStatus(
            res.profile?.email
              ? `Dropbox সফলভাবে সংযুক্ত হয়েছে (${res.profile.email})।`
              : 'Dropbox সফলভাবে সংযুক্ত হয়েছে।',
          );
          return refreshFiles(true);
        })
        .catch((err) => {
          onError(err instanceof Error ? err.message : 'Dropbox সংযুক্ত করা যায়নি।');
        })
        .finally(() => {
          setBusyAction(null);
        });
    });
    return () => {
      void listenerPromise.then((h) => h.remove());
    };
  }, [isNative, onConnectionChanged, onError, onStatus, refreshFiles]);

  const handleCopy = async (text: string, key: 'web' | 'native') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleConnect = async () => {
    onError(null);
    onStatus(null);
    const check = validateDropboxAppKey(appKeyInput);
    if (!check.valid || !check.normalized) {
      onError(check.error || 'সঠিক Dropbox App Key দিন।');
      return;
    }

    setBusyAction('connect');
    try {
      const result = await startDropboxPkceConnect({
        uid,
        appKey: check.normalized,
        folderPath: folderInput,
        rememberSession,
      });

      if (result.launchedExternal) {
        onStatus(
          'ব্রাউজারে Dropbox অনুমোদন পেজ খোলা হয়েছে। অনুমতি দিলে স্বয়ংক্রিয়ভাবে অ্যাপে ফিরে সংযোগ সম্পন্ন হবে।',
        );
        return;
      }

      const updatedCfg = loadDropboxConfig(uid);
      setConfig(updatedCfg);
      setConnected(true);
      setShowGuide(false);
      onConnectionChanged(true, result.profile?.email);
      onStatus(
        result.profile?.email
          ? `Dropbox সফলভাবে সংযুক্ত হয়েছে (${result.profile.email})।`
          : 'Dropbox সফলভাবে সংযুক্ত হয়েছে।',
      );
      await refreshFiles(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Dropbox সংযুক্ত করা যায়নি।');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveFolderOnly = () => {
    const check = validateDropboxAppKey(appKeyInput);
    if (!check.valid || !check.normalized) {
      onError(check.error || 'সঠিক Dropbox App Key দিন।');
      return;
    }
    const existing = loadDropboxConfig(uid);
    const next: DropboxConfig = {
      appKey: check.normalized,
      folderPath: folderInput.trim() || '/',
      connectedEmail: existing?.connectedEmail,
      connectedName: existing?.connectedName,
      rememberSession,
      lastVerifiedAt: existing?.lastVerifiedAt,
      updatedAt: new Date().toISOString(),
    };
    saveDropboxConfig(uid, next);
    setConfig(loadDropboxConfig(uid));
    onError(null);
    onStatus('Dropbox ফোল্ডার ও সেটিংস সংরক্ষিত হয়েছে।');
  };

  const handleDisconnect = async () => {
    onError(null);
    onStatus(null);
    setBusyAction('disconnect');
    try {
      await disconnectDropbox(uid, false);
      setConnected(false);
      setFiles([]);
      setConfig(loadDropboxConfig(uid));
      onConnectionChanged(false);
      onStatus('Dropbox সংযোগ বিচ্ছিন্ন করা হয়েছে।');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncNow = async () => {
    onError(null);
    onStatus(null);
    setBusyAction('upload');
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

      const token = await ensureValidDropboxAccessToken(uid);
      const latestCfg = loadDropboxConfig(uid);
      const uploaded = await uploadDropboxBackup(
        token,
        payload,
        latestCfg?.folderPath,
        'manual',
        syncDate,
      );

      onManualSyncSuccess(uploaded);
      onStatus(
        `নতুন ব্যাকআপ (${uploaded.name}) সফলভাবে Dropbox-এ সংরক্ষিত হয়েছে${
          latestCfg?.connectedEmail ? ` (${latestCfg.connectedEmail})` : ''
        }।`,
      );
      await refreshFiles(true);
    } catch (err) {
      if (err instanceof Error && err.message === 'DROPBOX_AUTH_EXPIRED') {
        setConnected(false);
        onConnectionChanged(false);
        onError('Dropbox সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সংযুক্ত করুন।');
      } else {
        onError(err instanceof Error ? err.message : 'Dropbox-এ সিঙ্ক করা যায়নি।');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreFile = async (targetFile?: DropboxBackupFileMeta) => {
    onError(null);
    onStatus(null);
    setBusyAction('download');
    try {
      const token = await ensureValidDropboxAccessToken(uid);
      const latestCfg = loadDropboxConfig(uid);
      let fileToLoad = targetFile;

      if (!fileToLoad) {
        const list = await listDropboxBackupFiles(token, latestCfg?.folderPath);
        setFiles(list);
        fileToLoad = list[0];
      }

      if (!fileToLoad) {
        onError('Dropbox-এ এখনো কোনো ব্যাকআপ ফাইল পাওয়া যায়নি। প্রথমে "Dropbox-এ সিঙ্ক করুন" চাপুন।');
        return;
      }

      const filePath = fileToLoad.pathLower || fileToLoad.pathDisplay || fileToLoad.id;
      const backup = await downloadDropboxBackup(token, filePath);
      onRequestRestore(`Dropbox (${fileToLoad.name})`, backup);
    } catch (err) {
      if (err instanceof Error && err.message === 'DROPBOX_AUTH_EXPIRED') {
        setConnected(false);
        onConnectionChanged(false);
        onError('Dropbox সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার সংযুক্ত করুন।');
      } else {
        onError(err instanceof Error ? err.message : 'Dropbox থেকে ব্যাকআপ আনা যায়নি।');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = Boolean(busyAction);

  return (
    <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-xs text-slate-600 leading-relaxed space-y-1">
          <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
            <Cloud className="w-4 h-4 text-[#0061FF]" />
            Dropbox Synchronization (PKCE + Auto Refresh)
          </p>
          <p>
            কোনো Firebase <span className="font-mono">localhost</span> কনফিগ বা Android SHA-1 ছাড়াই ওয়েব এবং GitHub থেকে তৈরি APK উভয় জায়গায় সরাসরি Dropbox-এ ম্যানুয়াল ও প্রতিদিন রাত ১১:০০-টায় অটো সিঙ্ক করুন।
          </p>
        </div>
        {connected && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refreshFiles(false)}
              disabled={isBusy || !isOnline}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${busyAction === 'refresh' ? 'animate-spin' : ''}`} />
              রিফ্রেশ
            </button>
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              disabled={isBusy}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              বিচ্ছিন্ন
            </button>
          </div>
        )}
      </div>

      {/* Connected Status Card */}
      {connected && (
        <div className="bg-white border border-emerald-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {config?.connectedEmail
                ? `সংযুক্ত: ${config.connectedEmail}`
                : 'Dropbox সংযুক্ত'}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-600 font-mono text-[11px]">
              <FolderOpen className="w-3.5 h-3.5 text-[#0F766E]" />
              {getDropboxDisplayFolderPath(config?.folderPath)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isBusy || !isOnline}
              onClick={() => void handleSyncNow()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0061FF] hover:bg-[#0052D6] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <CloudUpload className="w-4 h-4 shrink-0" />
              {busyAction === 'upload' ? 'সিঙ্ক হচ্ছে...' : 'Dropbox-এ সিঙ্ক করুন'}
            </button>
            <button
              type="button"
              disabled={isBusy || !isOnline}
              onClick={() => void handleRestoreFile()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] border border-[#0F766E]/20 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <CloudDownload className="w-4 h-4 shrink-0" />
              {busyAction === 'download' ? 'আনা হচ্ছে...' : 'সর্বশেষ ফাইল রিস্টোর'}
            </button>
          </div>

          {/* Synced Files List */}
          {files.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-[11px] font-semibold text-slate-600">
                সাম্প্রতিক ব্যাকআপ ({toBnDigits(files.length)})
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50">
                {files.slice(0, 10).map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-800 truncate flex items-center gap-1.5">
                        <FileJson className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                        <span className="truncate">{file.name}</span>
                      </div>
                      <div className="text-[10.5px] text-slate-500 mt-0.5">
                        {formatDateBn(file.modifiedTime)}
                        {file.size ? ` · ${formatFileSizeBn(file.size)}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || !isOnline}
                      onClick={() => void handleRestoreFile(file)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] bg-white border border-[#0F766E]/25 hover:bg-[#CCFBF1]/40 rounded-md cursor-pointer shrink-0"
                    >
                      রিস্টোর
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Configuration Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label
              htmlFor="dropbox-app-key"
              className="block text-xs font-semibold text-slate-800"
            >
              Dropbox App Key
            </label>
            <input
              id="dropbox-app-key"
              type="text"
              value={appKeyInput}
              onChange={(e) => setAppKeyInput(e.target.value)}
              placeholder="যেমন: abc123xyz456def"
              autoComplete="off"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0061FF]/35 focus:border-[#0061FF]"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dropbox-folder-path"
              className="block text-xs font-semibold text-slate-800"
            >
              ব্যাকআপ ফোল্ডার পাথ
            </label>
            <input
              id="dropbox-folder-path"
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="/Grihakosh Backups"
              autoComplete="off"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0061FF]/35 focus:border-[#0061FF]"
            />
          </div>
        </div>

        <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberSession}
            onChange={(e) => setRememberSession(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
          />
          <span className="leading-relaxed">
            অটো-সিঙ্কের জন্য এই ডিভাইসে সেশন মনে রাখুন (প্রতিদিন রাত ১১:০০-টায় নতুন করে লগইন ছাড়াই ব্যাকআপ আপলোড হবে; শর্ট-লাইভ access token শুধু মেমোরিতে থাকে)।
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy || !isOnline}
            onClick={() => void handleConnect()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0061FF] hover:bg-[#0052D6] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <Cloud className="w-4 h-4 shrink-0" />
            {busyAction === 'connect'
              ? 'সংযোগ হচ্ছে...'
              : connected
              ? 'পুনরায় Dropbox সংযুক্ত করুন'
              : 'Dropbox সংযুক্ত করুন'}
          </button>

          {connected && (
            <button
              type="button"
              disabled={isBusy}
              onClick={handleSaveFolderOnly}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              সেটিংস সেভ
            </button>
          )}
        </div>

        {/* Setup Guide Accordion */}
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-[#0F766E] cursor-pointer"
          >
            <span>Dropbox App Key ও Redirect URI সেটআপ নির্দেশিকা</span>
            {showGuide ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </button>

          {showGuide && (
            <div className="mt-3 space-y-2.5 text-[11px] sm:text-xs text-slate-600 leading-relaxed">
              <ol className="list-decimal list-inside space-y-1.5">
                <li>
                  <a
                    href="https://www.dropbox.com/developers/apps"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0061FF] font-semibold hover:underline"
                  >
                    Dropbox App Console খুলুন
                    <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  এবং <strong>Create app</strong> চাপুন।
                </li>
                <li>
                  <strong>Scoped access</strong> ও <strong>App folder</strong> নির্বাচন করে যেকোনো নাম দিন (Client secret লাগবে না — PKCE চালু আছে)।
                </li>
                <li>
                  <strong>Permissions</strong> ট্যাবে <span className="font-mono font-semibold text-slate-800">account_info.read</span>, <span className="font-mono font-semibold text-slate-800">files.metadata.read</span>, <span className="font-mono font-semibold text-slate-800">files.content.read</span>, এবং <span className="font-mono font-semibold text-slate-800">files.content.write</span> চালু করে <strong>Submit</strong> চাপুন।
                </li>
                <li>
                  <strong>Settings → OAuth 2 → Redirect URIs</strong>-এ নিচের লিংকগুলো যুক্ত করুন এবং সেখান থেকে <strong>App key</strong> কপি করে ওপরে বসান:
                </li>
              </ol>

              <div className="space-y-2 pt-1">
                {webRedirectUri && !isNative && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold text-slate-500 uppercase">
                        Web Redirect URI
                      </div>
                      <div className="font-mono text-[11px] text-slate-900 break-all">
                        {webRedirectUri}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(webRedirectUri, 'web')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedKey === 'web' ? 'কপি হয়েছে' : 'কপি'}
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">
                      Android APK Redirect URI
                    </div>
                    <div className="font-mono text-[11px] text-slate-900 break-all">
                      {DROPBOX_NATIVE_REDIRECT_URI}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(DROPBOX_NATIVE_REDIRECT_URI, 'native')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedKey === 'native' ? 'কপি হয়েছে' : 'কপি'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
