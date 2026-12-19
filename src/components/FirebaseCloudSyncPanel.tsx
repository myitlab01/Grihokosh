import { useState } from 'react';
import { signOut, type User } from 'firebase/auth';
import {
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Account, BudgetItem, Deposit, Expense, MonthlyBudget } from '../types/budget';
import { auth } from '../firebase/config';
import {
  getLocalGuestBackupSnapshot,
  isLocalGuest,
  restoreBackupToFirestore,
} from '../firebase/budgetService';
import { FIREBASE_AUTH_PROVIDERS_URL } from '../firebase/emailAuthHelpers';
import { toBnDigits } from '../utils/formatters';
import { EmailPasswordAuthForm, EmailVerificationCard } from './EmailPasswordAuthForm';

interface FirebaseCloudSyncPanelProps {
  uid: string;
  user: User | null;
  isOnline: boolean;
  hasPendingWrites: boolean;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  deposits: Deposit[];
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
  onVerifiedRefresh: () => void;
}

export function FirebaseCloudSyncPanel({
  uid,
  user,
  isOnline,
  hasPendingWrites,
  accounts,
  budgets,
  budgetItems,
  expenses,
  deposits,
  onStatus,
  onError,
  onVerifiedRefresh,
}: FirebaseCloudSyncPanelProps) {
  const [migrating, setMigrating] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const guestSnapshot = user && user.emailVerified ? getLocalGuestBackupSnapshot() : null;
  const isCloudActive = Boolean(user && user.emailVerified && !isLocalGuest(uid));

  const handleMigrateGuestData = async () => {
    if (!user || !user.emailVerified || !guestSnapshot?.hasData) return;
    setMigrating(true);
    onError(null);
    onStatus(null);
    try {
      const result = await restoreBackupToFirestore(
        user.uid,
        {
          workspace: guestSnapshot.workspace,
          accounts: guestSnapshot.accounts,
          budgets: guestSnapshot.budgets,
          budgetItems: guestSnapshot.budgetItems,
          expenses: guestSnapshot.expenses,
          deposits: guestSnapshot.deposits,
        },
        {
          accounts,
          budgets,
          budgetItems,
          expenses,
          deposits,
        },
      );
      onStatus(
        `লোকাল ডাটা ক্লাউডে সিঙ্ক সম্পন্ন: ${toBnDigits(result.importedBudgets)}টি বাজেট, ${toBnDigits(result.importedExpenses)}টি নতুন খরচ ও ${toBnDigits(result.importedDeposits)}টি জমা যুক্ত হয়েছে।`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'লোকাল ডাটা ক্লাউডে পাঠানো যায়নি।');
    } finally {
      setMigrating(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    onError(null);
    onStatus(null);
    try {
      await signOut(auth);
      onStatus('Firebase ক্লাউড অ্যাকাউন্ট থেকে লগ-আউট করা হয়েছে।');
    } finally {
      setSigningOut(false);
    }
  };

  if (user && !user.emailVerified) {
    return (
      <EmailVerificationCard
        email={user.email}
        onVerified={onVerifiedRefresh}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (isCloudActive && user) {
    return (
      <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              রিয়েল-টাইম ক্লাউড সিঙ্ক চালু আছে
            </div>
            <p className="text-xs text-slate-600">
              ইমেইল:{' '}
              <span className="font-mono font-semibold text-slate-900">{user.email}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            লগ-আউট
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 text-slate-700 font-medium">
            {!isOnline ? (
              <>
                <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
                <span>অফলাইনে সংরক্ষণ হচ্ছে — ইন্টারনেট ফিরলে স্বয়ংক্রিয়ভাবে ক্লাউডে সিঙ্ক হবে।</span>
              </>
            ) : hasPendingWrites ? (
              <>
                <RefreshCw className="w-4 h-4 text-[#0F766E] animate-spin shrink-0" />
                <span>পরিবর্তনগুলো ক্লাউডে সিঙ্ক হচ্ছে...</span>
              </>
            ) : (
              <>
                <Wifi className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>সকল ডাটা লাইভ ক্লাউড ডাটাবেজের সাথে সমন্বিত।</span>
              </>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E]">
            <ShieldCheck className="w-3.5 h-3.5" />
            Zero-OAuth Real-Time
          </span>
        </div>

        {guestSnapshot?.hasData && (
          <div className="bg-white border border-[#0F766E]/25 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 leading-relaxed">
              <div className="font-semibold text-slate-900">
                এই ডিভাইসে {toBnDigits(guestSnapshot.totalRecords)}টি লোকাল (অফলাইন) রেকর্ড পাওয়া গেছে
              </div>
              <p>
                আপনি চাইলে এক ক্লিকে আগের লোকাল ডাটা আপনার এই ক্লাউড অ্যাকাউন্টে যুক্ত করতে পারবেন (ডুপ্লিকেট বাদ দিয়ে)।
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleMigrateGuestData()}
              disabled={migrating || !isOnline}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg cursor-pointer shrink-0"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              {migrating ? 'পাঠানো হচ্ছে...' : 'লোকাল ডাটা ক্লাউডে পাঠান'}
            </button>
          </div>
        )}

        <p className="text-[11px] text-slate-500 leading-relaxed">
          অন্য যেকোনো ফোন বা কম্পিউটারে এই একই ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করলেই আপনার সকল মাসিক বাজেট, অ্যাকাউন্ট, খরচ ও জমার হিসাব সাথে সাথে চলে আসবে — কোনো Google OAuth বা ম্যানুয়াল ব্যাকআপ ছাড়াই।
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
      <div className="text-xs text-slate-600 leading-relaxed space-y-1">
        <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
          Firebase Email/Password — সরাসরি রিয়েল-টাইম ক্লাউড সিঙ্ক
        </p>
        <p>
          কোনো Google OAuth পপ-আপ, <span className="font-mono">localhost</span> ডোমেইন বা Android SHA-1 কনফিগ ছাড়াই ওয়েব এবং APK উভয় জায়গায় সরাসরি ক্লাউড ডাটাবেজে স্বয়ংক্রিয় রিয়েল-টাইম সিঙ্ক চালু করুন।
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <EmailPasswordAuthForm
          disabled={!isOnline}
          onSuccess={(msg) => onStatus(msg)}
          onError={(msg) => onError(msg)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
        <span>প্রথমবার ব্যবহারে Firebase Console-এ Email/Password চালু থাকা প্রয়োজন।</span>
        <a
          href={FIREBASE_AUTH_PROVIDERS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#0F766E] hover:underline"
        >
          Firebase Auth Providers খুলুন
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}
