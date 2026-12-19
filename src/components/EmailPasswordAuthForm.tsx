import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  FIREBASE_AUTH_PROVIDERS_URL,
  isValidEmailAddress,
  mapFirebaseEmailAuthError,
  refreshCurrentUserVerification,
  registerWithEmailPassword,
  resendCurrentEmailVerification,
  sendPasswordReset,
  signInWithEmailPassword,
} from '../firebase/emailAuthHelpers';

type AuthMode = 'login' | 'register' | 'reset';

interface EmailPasswordAuthFormProps {
  disabled?: boolean;
  onSuccess?: (message: string) => void;
  onError?: (message: string | null) => void;
}

export function EmailPasswordAuthForm({
  disabled = false,
  onSuccess,
  onError,
}: EmailPasswordAuthFormProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);

  const setError = (msg: string | null, providerFlag = false) => {
    setLocalError(msg);
    setNeedsProviderEnable(providerFlag);
    onError?.(msg);
  };

  const handleModeSwitch = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setLocalSuccess(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || disabled) return;

    setError(null);
    setLocalSuccess(null);

    const trimmedEmail = email.trim();
    if (!isValidEmailAddress(trimmedEmail)) {
      setError('সঠিক ইমেইল ঠিকানা লিখুন (যেমন: family@gmail.com)।');
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        await sendPasswordReset(trimmedEmail);
        const msg = `পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে: ${trimmedEmail}। ইনবক্স (বা Spam) দেখুন।`;
        setLocalSuccess(msg);
        onSuccess?.(msg);
      } catch (err) {
        const mapped = mapFirebaseEmailAuthError(err);
        setError(mapped.message, mapped.needsProviderEnable);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    if (mode === 'register' && password !== confirmPassword) {
      setError('দুইটি পাসওয়ার্ড এক হয়নি। আবার মিলিয়ে লিখুন।');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        const user = await signInWithEmailPassword(trimmedEmail, password);
        const msg = user.emailVerified
          ? `সফলভাবে লগইন হয়েছে (${user.email}) — রিয়েল-টাইম ক্লাউড সিঙ্ক চালু!`
          : `লগইন হয়েছে (${user.email})। ক্লাউড সিঙ্ক চালু করতে ইমেইলের যাচাইকরণ লিংকে ক্লিক করুন।`;
        setLocalSuccess(msg);
        onSuccess?.(msg);
      } else {
        const user = await registerWithEmailPassword(trimmedEmail, password, name);
        const msg = `অ্যাকাউন্ট তৈরি হয়েছে (${user.email})। যাচাইকরণ লিংক পাঠানো হয়েছে — ইমেইল ভেরিফাই করলেই রিয়েল-টাইম সিঙ্ক চালু হবে।`;
        setLocalSuccess(msg);
        onSuccess?.(msg);
      }
    } catch (err) {
      const mapped = mapFirebaseEmailAuthError(err);
      setError(mapped.message, mapped.needsProviderEnable);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
        <button
          type="button"
          onClick={() => handleModeSwitch('login')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            mode === 'login'
              ? 'bg-white text-[#0F766E] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          লগইন করুন
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('register')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            mode === 'register'
              ? 'bg-white text-[#0F766E] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          নতুন অ্যাকাউন্ট
        </button>
      </div>

      {localSuccess && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
          <span>{localSuccess}</span>
        </div>
      )}

      {localError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2 leading-relaxed">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            <span>{localError}</span>
          </div>
          {needsProviderEnable && (
            <a
              href={FIREBASE_AUTH_PROVIDERS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-md"
            >
              <ExternalLink className="w-3 h-3" />
              Firebase Console-এ Email/Password চালু করুন
            </a>
          )}
        </div>
      )}

      {mode === 'register' && (
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">
            পরিবার / আপনার নাম (ঐচ্ছিক)
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="যেমন: আমার পরিবার"
            autoComplete="name"
            maxLength={60}
            className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/35 focus:border-[#0F766E]"
          />
        </div>
      )}

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-slate-700">ইমেইল ঠিকানা</label>
        <div className="relative">
          <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="example@gmail.com"
            autoComplete="email"
            required
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/35 focus:border-[#0F766E]"
          />
        </div>
      </div>

      {mode !== 'reset' && (
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">পাসওয়ার্ড</label>
          <div className="relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="কমপক্ষে ৬ অক্ষর"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/35 focus:border-[#0F766E]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      {mode === 'register' && (
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-slate-700">
            পাসওয়ার্ড নিশ্চিত করুন
          </label>
          <input
            type={showPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="আবার পাসওয়ার্ড লিখুন"
            autoComplete="new-password"
            required
            minLength={6}
            className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/35 focus:border-[#0F766E]"
          />
        </div>
      )}

      <button
        type="submit"
        disabled={busy || disabled}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
      >
        {mode === 'register' ? (
          <UserPlus className="w-4 h-4 shrink-0" />
        ) : (
          <ShieldCheck className="w-4 h-4 shrink-0" />
        )}
        <span>
          {busy
            ? 'অপেক্ষা করুন...'
            : mode === 'login'
            ? 'ইমেইল দিয়ে লগইন ও সিঙ্ক চালু করুন'
            : mode === 'register'
            ? 'নতুন অ্যাকাউন্ট তৈরি করুন'
            : 'রিসেট লিংক পাঠান'}
        </span>
      </button>

      <div className="flex items-center justify-between text-[11px] text-slate-500">
        {mode === 'reset' ? (
          <button
            type="button"
            onClick={() => handleModeSwitch('login')}
            className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
          >
            লগইন পেজে ফিরে যান
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleModeSwitch('reset')}
            className="font-medium text-slate-600 hover:text-[#0F766E] hover:underline cursor-pointer"
          >
            পাসওয়ার্ড ভুলে গেছেন?
          </button>
        )}
        <span>কোনো OAuth পপ-আপ লাগে না</span>
      </div>
    </form>
  );
}

interface EmailVerificationCardProps {
  email: string | null;
  onVerified: () => void;
  onSignOut: () => void;
}

export function EmailVerificationCard({
  email,
  onVerified,
  onSignOut,
}: EmailVerificationCardProps) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    setError(null);
    setMessage(null);
    try {
      const verified = await refreshCurrentUserVerification();
      if (verified) {
        setMessage('ইমেইল যাচাই সম্পন্ন! রিয়েল-টাইম ক্লাউড সিঙ্ক চালু হচ্ছে...');
        onVerified();
      } else {
        setError(
          'ইমেইল এখনো যাচাই হয়নি। অনুগ্রহ করে ইনবক্স (বা Spam) থেকে যাচাইকরণ লিংকে ক্লিক করে আবার চেষ্টা করুন।',
        );
      }
    } catch (err) {
      setError(mapFirebaseEmailAuthError(err).message);
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError(null);
    setMessage(null);
    try {
      await resendCurrentEmailVerification();
      setMessage('যাচাইকরণ ইমেইল আবার পাঠানো হয়েছে। ইনবক্স বা Spam ফোল্ডার দেখুন।');
    } catch (err) {
      setError(mapFirebaseEmailAuthError(err).message);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <Mail className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">ইমেইল যাচাই করুন</h3>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            আপনার ক্লাউড ডাটাবেজ নিরাপদ রাখতে{' '}
            <span className="font-mono font-semibold text-slate-900">
              {email || 'আপনার ইমেইল'}
            </span>{' '}
            ঠিকানায় একটি যাচাইকরণ (Verification) লিংক পাঠানো হয়েছে। লিংকে ক্লিক করে নিচের বাটনে চাপলেই স্বয়ংক্রিয় রিয়েল-টাইম ক্লাউড সিঙ্ক চালু হবে।
          </p>
        </div>
      </div>

      {message && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => void handleCheck()}
          disabled={checking || resending}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-xl cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'যাচাই হচ্ছে...' : 'ইমেইল যাচাই করেছি — সিঙ্ক চালু করুন'}
        </button>

        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={checking || resending}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 disabled:opacity-60 rounded-xl cursor-pointer"
        >
          <Mail className="w-3.5 h-3.5" />
          {resending ? 'পাঠানো হচ্ছে...' : 'ইমেইল আবার পাঠান'}
        </button>

        <button
          type="button"
          onClick={onSignOut}
          disabled={checking || resending}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          লগ-আউট
        </button>
      </div>
    </div>
  );
}
