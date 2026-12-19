import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { CalendarRange, MapPinned, Wallet, WifiOff, X } from 'lucide-react';
import { auth, googleProvider } from '../firebase/config';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';
import { EmailPasswordAuthForm } from './EmailPasswordAuthForm';

interface AuthGateProps {
  onContinueWithoutLogin?: () => void;
}

export function AuthGate({ onContinueWithoutLogin }: AuthGateProps) {
  const isOnline = useOnlineStatus();
  const [authTab, setAuthTab] = useState<'email' | 'google'>('email');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/network-request-failed') {
        setErrorMsg('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('ব্রাউজার পপ-আপ ব্লক করেছে। পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('লগইন পপ-আপটি বন্ধ করা হয়েছে। সম্পূর্ণ করতে অনুগ্রহ করে আবার চেষ্টা করুন।');
      } else if (code === 'auth/operation-not-supported-in-this-environment') {
        setErrorMsg('এই ব্রাউজার বা অ্যাপ পরিবেশে Google পপ-আপ লগইন সমর্থিত নয়। অনুগ্রহ করে Chrome বা TWA অ্যাপ ব্যবহার করুন।');
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMsg('বর্তমান অ্যাপ ডোমেইনটি Firebase-এ অনুমোদিত নয়। অনুগ্রহ করে Firebase Console-এ ডোমেইন যুক্ত করুন।');
      } else if (code === 'auth/internal-error') {
        setErrorMsg('Google লগইন সার্ভারে সাময়িক সমস্যা হয়েছে। পেজটি রিলোড করে আবার চেষ্টা করুন।');
      } else {
        const msg = err instanceof Error ? err.message : 'লগইন সম্পন্ন করা যায়নি।';
        setErrorMsg(code ? `${msg} (${code})` : msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col justify-between px-4 py-8 sm:py-10 sm:px-6 lg:px-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <img
            src="/assets/aistudio/icon_512X512__4ec549e0.png"
            alt="গৃহকোষ লোগো"
            className="w-8 h-8 object-contain shrink-0"
          />
          <span className="font-display text-2xl font-bold tracking-tight text-slate-900">
            গৃহকোষ
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs sm:text-sm text-slate-500 whitespace-nowrap">
            পারিবারিক বাজেট ও ব্যয় ব্যবস্থাপনা
          </span>
          <PWAInstallButton variant="header" />
          {onContinueWithoutLogin && (
            <button
              type="button"
              onClick={onContinueWithoutLogin}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
              aria-label="বন্ধ করুন"
              title="লগইন ছাড়াই ফিরে যান"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto my-8 sm:my-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <div className="lg:col-span-7 space-y-5 sm:space-y-6">
          <p className="text-sm font-medium text-[#0F766E]">
            পারিবারিক আয়, বাজেট ও দৈনিক খরচের সমন্বিত হিসাব
          </p>
          <h1 className="font-display text-2xl sm:text-4xl lg:text-[42px] font-bold text-slate-900 leading-[1.25] [text-wrap:balance]">
            প্রতিটি মাসের বাজেট সাজিয়ে রাখুন, অ্যাকাউন্ট থেকে দৈনিক খরচের স্বচ্ছ ম্যাপ দেখুন
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
            ব্যাংক, ক্যাশ বা মোবাইল ওয়ালেটের ব্যালেন্স যুক্ত করুন। দৈনিক কোনো খরচ যোগ করলে সাথে সাথেই নির্ধারিত অ্যাকাউন্ট থেকে টাকা সমন্বয় হবে এবং হোম পেজের খরচের ম্যাপে তা দৃশ্যমান হবে।
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-2">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
              <CalendarRange className="w-5 h-5 text-[#0F766E]" />
              <h2 className="text-sm font-semibold text-slate-900">মাসিক বাজেট প্ল্যান</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                যেকোনো মাসের খাতভিত্তিক বাজেট তৈরি ও সংরক্ষণ।
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
              <Wallet className="w-5 h-5 text-[#0F766E]" />
              <h2 className="text-sm font-semibold text-slate-900">স্বয়ংক্রিয় অ্যাকাউন্ট সমন্বয়</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                দৈনিক খরচ যোগ করলেই অ্যাকাউন্ট থেকে টাকা কাটে।
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
              <MapPinned className="w-5 h-5 text-[#0F766E]" />
              <h2 className="text-sm font-semibold text-slate-900">হোম পেজে খরচের ম্যাপ</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                খাত, তারিখ ও স্থানভিত্তিক খরচের পূর্ণাঙ্গ চিত্র।
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-slate-900">আপনার পারিবারিক হিসাব শুরু করুন</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                আপনার সকল মাসের বাজেট, অ্যাকাউন্ট ব্যালেন্স এবং দৈনিক খরচ অফলাইন ও ক্লাউডে নিরাপদে সংরক্ষিত থাকবে।
              </p>
            </div>

            {!isOnline && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed">
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  বর্তমানে অফলাইনে আছেন। প্রথমবার লগইন করতে ইন্টারনেট সংযোগ প্রয়োজন — একবার লগইন করলে পরবর্তীতে অফলাইনেও অ্যাপ চলবে।
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('email');
                  setErrorMsg(null);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  authTab === 'email'
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ইমেইল ও পাসওয়ার্ড
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('google');
                  setErrorMsg(null);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  authTab === 'google'
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Google লগইন
              </button>
            </div>

            {authTab === 'email' ? (
              <EmailPasswordAuthForm disabled={!isOnline} />
            ) : (
              <div className="space-y-3">
                {errorMsg && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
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
                  <span>{loading ? 'প্রবেশ করা হচ্ছে...' : 'Sign in with Google'}</span>
                </button>
              </div>
            )}

            {onContinueWithoutLogin && (
              <button
                type="button"
                onClick={onContinueWithoutLogin}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                লগইন ছাড়াই ব্যবহার করুন
              </button>
            )}

            <p className="text-xs text-slate-500 text-center">
              শুধুমাত্র আপনিই আপনার পরিবারের আর্থিক তথ্য দেখতে ও পরিবর্তন করতে পারবেন।
            </p>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
        <span>গৃহকোষ · পারিবারিক বাজেট ও খরচের ম্যাপ</span>
        <span>সুরক্ষিত ক্লাউড সংরক্ষণ</span>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
