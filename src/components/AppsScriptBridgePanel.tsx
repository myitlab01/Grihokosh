import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  CloudDownload,
  CloudUpload,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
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
  buildAppsScriptTemplateCode,
  downloadBackupViaAppsScript,
  generateBridgeSecretKey,
  isAppsScriptBridgeConfigured,
  listBackupsViaAppsScript,
  loadAppsScriptBridgeConfig,
  pingAppsScriptBridge,
  saveAppsScriptBridgeConfig,
  uploadBackupViaAppsScript,
  validateAppsScriptWebAppUrl,
  type AppsScriptBridgeConfig,
} from '../services/appsScriptBridgeService';
import {
  buildFamilyBudgetBackupPayload,
  type DriveBackupFileMeta,
  type FamilyBudgetBackupPayload,
} from '../services/driveSyncService';
import { toBnDigits } from '../utils/formatters';
import { readClipboardText } from '../utils/clipboard';

interface AppsScriptBridgePanelProps {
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
  onBridgeChanged: (config: AppsScriptBridgeConfig | null) => void;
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

export function AppsScriptBridgePanel({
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
  onBridgeChanged,
  onManualSyncSuccess,
  onRequestRestore,
}: AppsScriptBridgePanelProps) {
  const [savedConfig, setSavedConfig] = useState<AppsScriptBridgeConfig | null>(() =>
    loadAppsScriptBridgeConfig(uid),
  );
  const [editing, setEditing] = useState(() => !loadAppsScriptBridgeConfig(uid));
  const [customEmail, setCustomEmail] = useState(
    () => loadAppsScriptBridgeConfig(uid)?.customEmail || defaultEmail || '',
  );
  const [webAppUrl, setWebAppUrl] = useState(() => loadAppsScriptBridgeConfig(uid)?.webAppUrl || '');
  const getOrCreateInitialKey = () => {
    const existing = loadAppsScriptBridgeConfig(uid)?.secretKey;
    if (existing) return existing;
    try {
      return generateBridgeSecretKey(24);
    } catch {
      return '';
    }
  };
  const [secretKey, setSecretKey] = useState<string>(getOrCreateInitialKey);
  const [showSecret, setShowSecret] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [pastedUrl, setPastedUrl] = useState(false);
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [backupFiles, setBackupFiles] = useState<DriveBackupFileMeta[]>([]);
  const [filesLoaded, setFilesLoaded] = useState(false);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const loaded = loadAppsScriptBridgeConfig(uid);
    setSavedConfig(loaded);
    setEditing(!loaded);
    setCustomEmail(loaded?.customEmail || '');
    setWebAppUrl(loaded?.webAppUrl || '');
    if (loaded?.secretKey) {
      setSecretKey(loaded.secretKey);
    } else {
      try {
        setSecretKey(generateBridgeSecretKey(24));
      } catch {
        setSecretKey('');
      }
    }
    setShowGuide(false);
    setBackupFiles([]);
    setFilesLoaded(false);
  }, [uid]);

  const templateCode = useMemo(
    () => buildAppsScriptTemplateCode(secretKey || 'YOUR_SECRET_KEY_HERE'),
    [secretKey],
  );

  const handleGenerateKey = () => {
    onError(null);
    try {
      const next = generateBridgeSecretKey(24);
      setSecretKey(next);
      setShowSecret(true);
      onStatus('নতুন নিরাপদ Secret Key তৈরি হয়েছে। স্ক্রিপ্ট কপি করে Apps Script-এ পেস্ট করুন।');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Secret Key তৈরি করা যায়নি।');
    }
  };

  const handleCopyText = async (value: string, target: 'code' | 'secret') => {
    try {
      await navigator.clipboard.writeText(value);
      if (target === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2500);
      } else {
        setCopiedSecret(true);
        setTimeout(() => setCopiedSecret(false), 2500);
      }
    } catch {
      onError('কপি করা যায়নি। অনুগ্রহ করে ম্যানুয়ালি সিলেক্ট করে কপি করুন।');
    }
  };

  const handlePasteUrl = async () => {
    onError(null);
    onStatus(null);
    setPasteNote(null);

    const result = await readClipboardText();
    if (result.ok) {
      setWebAppUrl(result.text);
      setPastedUrl(true);
      setPasteNote('URL সফলভাবে পেস্ট হয়েছে। এখন "সংযুক্ত ও চালু করুন" চাপুন।');
      setTimeout(() => setPastedUrl(false), 2500);
      return;
    }

    if (result.reason === 'empty') {
      setPasteNote('ক্লিপবোর্ড খালি আছে। আগে Apps Script থেকে Web App URL কপি করুন।');
      return;
    }

    // Desktop fallback: try legacy execCommand('paste') when permitted
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 1024;
    const input = urlInputRef.current;
    if (isDesktop && input) {
      input.focus();
      input.select();
      try {
        const before = input.value;
        const ok = document.execCommand('paste');
        if (ok && input.value && input.value !== before) {
          setWebAppUrl(input.value.trim());
          setPastedUrl(true);
          setPasteNote('URL সফলভাবে পেস্ট হয়েছে। এখন "সংযুক্ত ও চালু করুন" চাপুন।');
          setTimeout(() => setPastedUrl(false), 2500);
          return;
        }
      } catch {
        // Ignore blocked execCommand
      }
    }

    setPasteNote(
      'এই ব্রাউজার/প্রিভিউ ফ্রেম অটো-পেস্ট অনুমতি বন্ধ রেখেছে। উপরের ইনপুট বক্সে ট্যাপ করে চেপে ধরে Paste করুন (অথবা Ctrl+V)।',
    );
  };

  const handleSaveAndTest = async () => {
    onError(null);
    onStatus(null);

    const normalizedEmail = customEmail.trim().toLowerCase();
    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      onError('সঠিক কাস্টম Gmail ঠিকানা লিখুন অথবা ঘরটি খালি রাখুন।');
      return;
    }

    const urlCheck = validateAppsScriptWebAppUrl(webAppUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      onError(urlCheck.error || 'সঠিক Google Apps Script Web App URL লিখুন।');
      return;
    }

    const trimmedSecret = secretKey.trim();
    if (trimmedSecret.length < 6) {
      onError('Secret Key কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    const candidate: AppsScriptBridgeConfig = {
      customEmail: normalizedEmail,
      webAppUrl: urlCheck.normalized,
      secretKey: trimmedSecret,
      folderName: 'Grihakosh Backups',
      updatedAt: new Date().toISOString(),
    };

    setTesting(true);
    try {
      const ping = await pingAppsScriptBridge(candidate);
      const verified: AppsScriptBridgeConfig = {
        ...candidate,
        connectedEmail: ping.accountEmail,
        folderName: ping.folderName,
        lastVerifiedAt: new Date().toISOString(),
      };
      saveAppsScriptBridgeConfig(uid, verified);
      setSavedConfig(verified);
      setWebAppUrl(verified.webAppUrl);
      setEditing(false);
      setShowGuide(false);
      onBridgeChanged(verified);

      const displayEmail = ping.accountEmail || normalizedEmail;
      onStatus(
        `Apps Script ব্রিজ সফলভাবে সংযুক্ত হয়েছে${displayEmail ? ` (${displayEmail})` : ''} — ফোল্ডার: ${ping.folderName}। এখন Android APK ও ওয়েব উভয় জায়গায় OAuth/localhost ছাড়াই অটো-সিঙ্ক চলবে।`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Apps Script ব্রিজ পরীক্ষা করা যায়নি।');
    } finally {
      setTesting(false);
    }
  };

  const handleDisconnect = () => {
    saveAppsScriptBridgeConfig(uid, null);
    setSavedConfig(null);
    setEditing(true);
    setShowGuide(true);
    setBackupFiles([]);
    setFilesLoaded(false);
    onBridgeChanged(null);
    onError(null);
    onStatus('Apps Script ব্রিজ সংযোগ বিচ্ছিন্ন করা হয়েছে।');
  };

  const handleSyncNow = async () => {
    if (!isAppsScriptBridgeConfigured(savedConfig)) return;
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

      const created = await uploadBackupViaAppsScript(savedConfig, payload, 'manual', syncDate);
      onManualSyncSuccess(created);
      setBackupFiles((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setFilesLoaded(true);

      const labelEmail = savedConfig.connectedEmail || savedConfig.customEmail;
      onStatus(
        `তারিখ ও সময় অনুযায়ী নতুন ব্যাকআপ (${created.name})${
          labelEmail ? ` [${labelEmail}]` : ''
        } Google Drive-এ সংরক্ষিত হয়েছে।`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Apps Script দিয়ে সিঙ্ক করা যায়নি।');
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadFileList = async () => {
    if (!isAppsScriptBridgeConfigured(savedConfig)) return;
    onError(null);
    setLoadingFiles(true);
    try {
      const res = await listBackupsViaAppsScript(savedConfig);
      setBackupFiles(res.files);
      setFilesLoaded(true);
      if (res.accountEmail && res.accountEmail !== savedConfig.connectedEmail) {
        const updated: AppsScriptBridgeConfig = {
          ...savedConfig,
          connectedEmail: res.accountEmail,
          folderName: res.folderName || savedConfig.folderName,
        };
        saveAppsScriptBridgeConfig(uid, updated);
        setSavedConfig(updated);
        onBridgeChanged(updated);
      }
      if (res.files.length === 0) {
        onStatus('Google Drive ফোল্ডারে এখনো কোনো ব্যাকআপ ফাইল নেই। প্রথমে "Drive-এ সিঙ্ক করুন" চাপুন।');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ব্যাকআপ তালিকা আনা যায়নি।');
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleRestoreFile = async (file?: DriveBackupFileMeta) => {
    if (!isAppsScriptBridgeConfigured(savedConfig)) return;
    onError(null);
    onStatus(null);
    setDownloadingId(file?.id || 'latest');
    try {
      let target = file;
      if (!target) {
        const res = await listBackupsViaAppsScript(savedConfig);
        setBackupFiles(res.files);
        setFilesLoaded(true);
        target = res.files[0];
      }
      if (!target) {
        onError('Google Drive-এ এখনো কোনো সিঙ্ক করা ফাইল পাওয়া যায়নি। প্রথমে "Drive-এ সিঙ্ক করুন" চাপুন।');
        return;
      }
      const backup = await downloadBackupViaAppsScript(savedConfig, target.id);
      onRequestRestore(`Google Drive (${target.name})`, backup);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ব্যাকআপ ফাইল রিস্টোরের জন্য আনা যায়নি।');
    } finally {
      setDownloadingId(null);
    }
  };

  const hasEmailMismatch = Boolean(
    savedConfig?.customEmail &&
      savedConfig?.connectedEmail &&
      savedConfig.customEmail !== savedConfig.connectedEmail,
  );

  if (savedConfig && !editing) {
    return (
      <div className="space-y-4">
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Apps Script ব্রিজ সক্রিয় (কোনো OAuth/localhost প্রয়োজন নেই)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCustomEmail(savedConfig.customEmail);
                  setWebAppUrl(savedConfig.webAppUrl);
                  setSecretKey(savedConfig.secretKey);
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <Settings2 className="w-3 h-3" />
                পরিবর্তন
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-slate-600">
            <div>
              কাস্টম Gmail:{' '}
              <span className="font-mono font-semibold text-slate-800 break-all">
                {savedConfig.connectedEmail || savedConfig.customEmail || 'Deploy করা Google অ্যাকাউন্ট'}
              </span>
            </div>
            <div>
              Drive ফোল্ডার:{' '}
              <span className="font-semibold text-slate-800">
                {savedConfig.folderName || 'Grihakosh Backups'}
              </span>
            </div>
            <div>
              Secret Key:{' '}
              <span className="font-mono text-slate-700">•••••••• ({toBnDigits(savedConfig.secretKey.length)} অক্ষর)</span>
            </div>
            <div>
              সর্বশেষ যাচাই:{' '}
              <span className="text-slate-800">{formatDateBn(savedConfig.lastVerifiedAt)}</span>
            </div>
          </div>

          {hasEmailMismatch && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
              <span>
                সতর্কতা: আপনি লিখেছেন <span className="font-mono font-semibold">{savedConfig.customEmail}</span>, কিন্তু Web App-টি <span className="font-mono font-semibold">{savedConfig.connectedEmail}</span> অ্যাকাউন্টে Deploy করা হয়েছে।
              </span>
            </div>
          )}
        </div>

        <div className="space-y-3">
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
              onClick={() => void handleRestoreFile()}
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
              onClick={() => void handleLoadFileList()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${loadingFiles ? 'animate-spin' : ''}`} />
              <span>{loadingFiles ? 'লোড হচ্ছে...' : 'Drive ব্যাকআপ তালিকা'}</span>
            </button>
          </div>

          {filesLoaded && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-700 flex items-center justify-between">
                <span>Google Drive ব্যাকআপ ফাইল ({toBnDigits(backupFiles.length)}টি)</span>
                <button
                  type="button"
                  onClick={() => setFilesLoaded(false)}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  লুকান
                </button>
              </div>
              {backupFiles.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  এখনো কোনো ব্যাকআপ ফাইল পাওয়া যায়নি।
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {backupFiles.map((file) => (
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
                        onClick={() => void handleRestoreFile(file)}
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
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
      <div className="text-xs text-slate-600 leading-relaxed space-y-0.5">
        <p className="font-bold text-sm text-slate-900">
          মাত্র ৩টি সহজ ধাপে Google Drive অটো-সিঙ্ক
        </p>
        <p>
          আপনার জন্য নিরাপত্তা চাবি (Secret Key) স্বয়ংক্রিয়ভাবে কোডের ভেতরে যুক্ত করা আছে — কোনো OAuth বা <span className="font-mono">localhost</span> কনফিগ লাগবে না।
        </p>
      </div>

      {/* Step 1: One-click Copy & Open */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
        <div className="text-xs font-bold text-slate-900">
          ধাপ ১: প্রস্তুত কোড কপি করে Apps Script খুলুন
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopyText(templateCode, 'code')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer"
          >
            {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedCode ? 'কোড কপি হয়েছে!' : 'কোড কপি করুন'}
          </button>
          <a
            href="https://script.google.com/home/start"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] border border-[#0F766E]/25 rounded-lg"
          >
            <ExternalLink className="w-4 h-4" />
            script.google.com খুলুন
          </a>
        </div>
      </div>

      {/* Step 2: One-line Deploy reminder */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
        <div className="font-bold text-slate-900">ধাপ ২: পেস্ট করে Deploy করুন</div>
        <p>
          <strong>New project</strong> → আগের কোড মুছে পেস্ট → <strong>Save</strong> → <strong>Deploy</strong> → <strong>New deployment</strong> → <strong>Web app</strong> (Execute as: <em>Me</em>, Who has access: <em>Anyone</em>) → <strong>Deploy</strong> → <strong>Allow</strong>।
        </p>
      </div>

      {/* Step 3: Paste URL & Activate */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
        <label
          htmlFor="bridge-webapp-url"
          className="block text-xs font-bold text-slate-900"
        >
          ধাপ ৩: পাওয়া Web App URL এখানে পেস্ট করুন
        </label>
        <div className="flex items-stretch gap-2">
          <input
            ref={urlInputRef}
            id="bridge-webapp-url"
            type="url"
            inputMode="url"
            enterKeyHint="done"
            spellCheck={false}
            value={webAppUrl}
            onFocus={(e) => {
              const target = e.currentTarget;
              window.setTimeout(() => {
                target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
              }, 180);
            }}
            onChange={(e) => {
              setWebAppUrl(e.target.value);
              if (pasteNote) setPasteNote(null);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData?.getData('text')?.trim();
              if (pasted) {
                e.preventDefault();
                setWebAppUrl(pasted);
                setPastedUrl(true);
                setPasteNote('URL সফলভাবে পেস্ট হয়েছে। এখন "সংযুক্ত ও চালু করুন" চাপুন।');
                setTimeout(() => setPastedUrl(false), 2500);
              }
            }}
            placeholder="https://script.google.com/macros/s/.../exec"
            autoComplete="off"
            className="flex-1 min-w-0 scroll-my-28 px-3 py-2.5 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40 focus:border-[#0F766E]"
          />
          <button
            type="button"
            onClick={() => void handlePasteUrl()}
            title="ক্লিপবোর্ড থেকে Web App URL পেস্ট করুন"
            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] border border-[#0F766E]/25 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {pastedUrl ? <Check className="w-4 h-4" /> : <ClipboardPaste className="w-4 h-4" />}
            <span>{pastedUrl ? 'পেস্ট হয়েছে' : 'পেস্ট'}</span>
          </button>
        </div>
        {pasteNote && (
          <p
            className={`text-[11px] leading-relaxed px-2.5 py-1.5 rounded-lg border ${
              pastedUrl
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {pasteNote}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            disabled={testing || !isOnline}
            onClick={() => void handleSaveAndTest()}
            className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{testing ? 'যাচাই হচ্ছে...' : 'সংযুক্ত ও চালু করুন'}</span>
          </button>

          {savedConfig && (
            <button
              type="button"
              onClick={() => {
                setCustomEmail(savedConfig.customEmail);
                setWebAppUrl(savedConfig.webAppUrl);
                setSecretKey(savedConfig.secretKey);
                setEditing(false);
              }}
              className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              বাতিল
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Advanced Settings (Optional Gmail, Secret Key & Raw Code) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-[#0F766E]" />
            অ্যাডভান্সড সেটিংস (ঐচ্ছিক Gmail / Secret Key / কোড দেখুন)
          </span>
          {showGuide ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>
        {showGuide && (
          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-100 space-y-3 text-xs">
            <div className="space-y-1">
              <label
                htmlFor="bridge-custom-email"
                className="inline-flex items-center gap-1.5 font-semibold text-slate-800"
              >
                <Mail className="w-3.5 h-3.5 text-[#0F766E]" />
                কাস্টম Gmail আইডি (ঐচ্ছিক)
              </label>
              <input
                id="bridge-custom-email"
                type="email"
                value={customEmail}
                onChange={(e) => setCustomEmail(e.target.value)}
                placeholder="যেমন: mybackup@gmail.com"
                autoComplete="email"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40 focus:border-[#0F766E]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="bridge-secret-key"
                  className="inline-flex items-center gap-1.5 font-semibold text-slate-800"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#0F766E]" />
                  Secret Key (স্বয়ংক্রিয়ভাবে তৈরি)
                </label>
                <div className="flex items-center gap-1.5">
                  {secretKey && (
                    <button
                      type="button"
                      onClick={() => void handleCopyText(secretKey, 'secret')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedSecret ? 'কপি হয়েছে' : 'কপি'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleGenerateKey}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] rounded-md cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    নতুন Key
                  </button>
                </div>
              </div>
              <div className="relative">
                <input
                  id="bridge-secret-key"
                  type={showSecret ? 'text' : 'password'}
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  placeholder="কমপক্ষে ৬ অক্ষরের গোপন চাবি"
                  autoComplete="off"
                  className="w-full pl-3 pr-10 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40 focus:border-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  aria-label={showSecret ? 'Secret Key লুকান' : 'Secret Key দেখুন'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[10px] leading-relaxed font-mono overflow-x-auto max-h-40">
              {templateCode}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
