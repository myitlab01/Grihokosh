import { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'header'
      ? 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/75 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0'
      : 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/75 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>
          {isInstallable
            ? 'অ্যাপ ইনস্টল করুন'
            : isIOS
            ? 'iPhone-এ ইনস্টল করুন'
            : 'মোবাইলে ইনস্টল করুন'}
        </span>
        {variant === 'header' && <span className="sm:hidden">ইনস্টল</span>}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <h3 id="pwa-install-guide-title" className="text-base font-bold text-slate-900">
                {isIOS ? 'iPhone / iPad-এ অ্যাপ ইনস্টল' : 'লোকাল মোবাইলে অ্যাপ ইনস্টল করুন'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs sm:text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  আপনার iPhone-এর <strong>Safari</strong> ব্রাউজারে অ্যাপ লিংকটি খুলুন।
                </li>
                <li>
                  স্ক্রিনের নিচে <strong>Share</strong> (উপরে তীর চিহ্নযুক্ত বক্স) আইকনে ট্যাপ করুন।
                </li>
                <li>
                  স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করুন।
                </li>
                <li>
                  উপরে ডানদিকে <strong>Add</strong> চাপলে হোম স্ক্রিনে <strong>গৃহকোষ</strong> অ্যাপ তৈরি হবে।
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
                <p>
                  আপনার ফোনের <strong>Google Chrome</strong> (বা Edge / Samsung Internet) দিয়ে অ্যাপটি সরাসরি হোম স্ক্রিনে ইনস্টল করতে পারবেন:
                </p>
                <ol className="space-y-2 list-decimal list-inside">
                  <li>
                    নিচের অ্যাপ লিংকটি কপি করে ফোনের <strong>Chrome ব্রাউজারে</strong> সরাসরি ওপেন করুন (যদি প্রিভিউ ফ্রেমে থাকেন)।
                  </li>
                  <li>
                    উপরে ডানদিকে <strong>⋮ (থ্রি-ডট মেনু)</strong>-তে ট্যাপ করুন।
                  </li>
                  <li>
                    <strong>Install app</strong> অথবা <strong>Add to Home screen</strong> অপশনে ট্যাপ করে <strong>Install</strong> চাপুন।
                  </li>
                </ol>
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                  ইনস্টল হয়ে গেলে ব্রাউজার ছাড়াই ফোনের মূল অ্যাপ লিস্ট থেকে অফলাইন ক্যাশসহ সরাসরি চালাতে পারবেন।
                </p>
              </div>
            )}

            {appUrl && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-semibold text-slate-500">অ্যাপ URL:</div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={appUrl}
                    aria-label="অ্যাপের URL"
                    className="flex-1 px-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'কপি হয়েছে' : 'কপি'}
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              বুঝেছি
            </button>
          </div>
        </div>
      )}
    </>
  );
}
