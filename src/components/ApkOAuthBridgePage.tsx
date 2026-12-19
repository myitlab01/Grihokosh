import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, ShieldCheck } from 'lucide-react';
import {
  connectGoogleDrivePopupDirect,
  getApkOAuthReturnScheme,
} from '../services/googleDriveAuthService';

export function ApkOAuthBridgePage() {
  const params = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const state = params.get('state')?.trim() || '';
  const loginHint = params.get('login_hint')?.trim() || '';
  const forceConsent = params.get('prompt') === 'consent';
  const isValidState = /^[A-Za-z0-9_-]{16,128}$/.test(state);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [returnDeepLink, setReturnDeepLink] = useState<string | null>(null);

  const handleSignIn = async () => {
    if (!isValidState) {
      setErrorMsg('অবৈধ নিরাপত্তা কোড (state)। গৃহকোষ APK থেকে আবার সংযোগ শুরু করুন।');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      const { accessToken, expiresIn, scopes } = await connectGoogleDrivePopupDirect(
        loginHint || undefined,
        {
          forceConsent,
          selectAccount: Boolean(loginHint),
        },
      );

      const hash = new URLSearchParams({
        access_token: accessToken,
        expires_in: String(expiresIn || 3500),
        scope: scopes.join(' '),
        state,
      }).toString();

      const deepLink = `${getApkOAuthReturnScheme()}#${hash}`;
      setReturnDeepLink(deepLink);
      // Automatically hand back to the Android APK
      window.location.href = deepLink;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive সংযুক্ত করা যায়নি।';
      if (msg === 'DRIVE_SCOPE_MISSING') {
        setErrorMsg('Google Drive ও Google Picker-এর সব অনুমতি দেওয়া হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
      } else if (msg === 'OAUTH_ACCESS_DENIED') {
        setErrorMsg('Google OAuth অনুমতি বাতিল বা ব্লক করা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
      } else if (msg === 'OAUTH_ORIGIN_MISMATCH') {
        setErrorMsg('বর্তমান ওয়েব ডোমেইনটি Firebase Authorized Domains-এ যুক্ত নেই।');
      } else if (msg === 'AUTH_MISSING_INITIAL_STATE') {
        setErrorMsg('ব্রাউজারের sessionStorage ব্লক করা আছে। অনুগ্রহ করে ইনকগনিটো বন্ধ করে সাধারণ Chrome-এ খুলুন।');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-5 shadow-xs">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/icon_512X512__4ec549e0.png"
            alt="গৃহকোষ"
            className="w-10 h-10 object-contain shrink-0"
          />
          <div>
            <h1 className="text-lg font-bold text-slate-900">গৃহকোষ APK — Google Drive সংযোগ</h1>
            <p className="text-xs text-slate-500">
              সুরক্ষিতভাবে Chrome থেকে অনুমতি নিয়ে অ্যাপে ফিরে যান
            </p>
          </div>
        </div>

        {!isValidState ? (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              এই পেজটি সরাসরি খোলা হয়েছে বা সেশনটি মেয়াদোত্তীর্ণ। অনুগ্রহ করে <strong>গৃহকোষ Android APK</strong> খুলে Google Picker বা OAuth 2.0 থেকে সংযোগ শুরু করুন।
            </span>
          </div>
        ) : returnDeepLink ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>
                Google Drive অনুমতি সফল হয়েছে! অ্যাপে স্বয়ংক্রিয়ভাবে ফিরে না গেলে নিচের বাটনে ট্যাপ করুন।
              </span>
            </div>
            <a
              href={returnDeepLink}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-xl transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>গৃহকোষ অ্যাপে ফিরে যান</span>
            </a>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              আপনার অনুমতি সাপেক্ষে Google Drive ও Google Picker-এর অ্যাক্সেস গৃহকোষ Android অ্যাপে পাঠানো হবে।
              {loginHint ? (
                <>
                  {' '}নির্ধারিত Gmail:{' '}
                  <strong className="font-mono text-slate-900 break-all">{loginHint}</strong>
                </>
              ) : null}
            </p>

            {errorMsg && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSignIn()}
              className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer shadow-xs"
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
              <span>{busy ? 'অনুমতি নেওয়া হচ্ছে...' : 'Sign in with Google'}</span>
            </button>

            <div className="flex items-center gap-2 text-[11px] text-slate-500 justify-center">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
              <span>টোকেন শুধু অ্যাপের মেমোরিতে নিরাপদে রাখা হয়</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
