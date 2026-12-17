import { useMemo } from 'react';
import { Banknote, Pencil, Plus, Tags, Trash2, ArrowDownLeft } from 'lucide-react';
import type { Account, AccountTypeItem, CurrencyCode, Deposit, Expense } from '../types/budget';
import { formatDateBn, formatMoney, formatMonthLabelBn, resolveAccountTypeDisplay } from '../utils/formatters';
import { deleteAccount, deleteDepositAtomic } from '../firebase/budgetService';
import { AccountTypeIconGlyph } from './AccountTypesModal';

interface AccountsViewProps {
  uid: string;
  accounts: Account[];
  accountTypes: AccountTypeItem[];
  accountTypeBindings: Map<string, { typeKey: string; name: string }>;
  expenses: Expense[];
  deposits: Deposit[];
  selectedMonthKey: string;
  currency: CurrencyCode;
  onOpenNewAccount: () => void;
  onEditAccount: (acc: Account) => void;
  onOpenDeposit: (accountId?: string) => void;
  onOpenManageTypes: () => void;
}

export function AccountsView({
  uid,
  accounts,
  accountTypes,
  accountTypeBindings,
  expenses,
  deposits,
  selectedMonthKey,
  currency,
  onOpenNewAccount,
  onEditAccount,
  onOpenDeposit,
  onOpenManageTypes,
}: AccountsViewProps) {
  const totalBalance = useMemo(
    () => accounts.reduce((sum, a) => sum + a.balance, 0),
    [accounts],
  );

  const monthDeposits = useMemo(
    () => deposits.filter((d) => d.monthKey === selectedMonthKey),
    [deposits, selectedMonthKey],
  );

  const accountMonthlyStats = useMemo(() => {
    const map: Record<string, { spent: number; deposited: number }> = {};
    for (const acc of accounts) {
      map[acc.id] = { spent: 0, deposited: 0 };
    }
    for (const ex of expenses) {
      if (ex.monthKey === selectedMonthKey) {
        if (!map[ex.accountId]) map[ex.accountId] = { spent: 0, deposited: 0 };
        map[ex.accountId].spent += ex.amount;
      }
    }
    for (const dep of monthDeposits) {
      if (!map[dep.accountId]) map[dep.accountId] = { spent: 0, deposited: 0 };
      map[dep.accountId].deposited += dep.amount;
    }
    return map;
  }, [accounts, expenses, monthDeposits, selectedMonthKey]);

  const handleDeleteAccount = async (acc: Account) => {
    await deleteAccount(uid, acc.id);
  };

  const handleDeleteDeposit = async (dep: Deposit) => {
    await deleteDepositAtomic(uid, dep);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">পারিবারিক অ্যাকাউন্ট ও তহবিল</h2>
          <p className="text-xs sm:text-sm text-slate-500">
            দৈনিক খরচ যোগ করলে নির্বাচিত অ্যাকাউন্ট থেকে স্বয়ংক্রিয়ভাবে টাকা কাটা হয় · মোট ব্যালেন্স:{' '}
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {formatMoney(totalBalance, currency)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenManageTypes}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Tags className="w-4 h-4" />
            অ্যাকাউন্টের ধরন
          </button>
          {accounts.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenDeposit()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowDownLeft className="w-4 h-4" />
              টাকা জমা করুন
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewAccount}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            নতুন অ্যাকাউন্ট
          </button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
            <Banknote className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-bold text-slate-900">এখনো কোনো অ্যাকাউন্ট তৈরি হয়নি</h3>
            <p className="text-sm text-slate-500 leading-relaxed">
              ব্যাংক অ্যাকাউন্ট, হাতের ক্যাশ বা বিকাশ/নগদ ওয়ালেট যুক্ত করুন যেন দৈনিক খরচের টাকা নির্দিষ্ট অ্যাকাউন্ট থেকে কাটা যায়।
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewAccount}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            প্রথম অ্যাকাউন্ট তৈরি করুন
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const stats = accountMonthlyStats[acc.id] || { spent: 0, deposited: 0 };
            const binding = accountTypeBindings.get(acc.id);
            const typeDisplay = resolveAccountTypeDisplay(
              binding?.typeKey || acc.accountType,
              accountTypes,
              binding?.name,
            );
            return (
              <div
                key={acc.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-[#CCFBF1]/60 flex items-center justify-center shrink-0">
                      <AccountTypeIconGlyph
                        iconKey={typeDisplay.iconKey}
                        className="w-5 h-5 text-[#0F766E]"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 truncate">{acc.name}</h3>
                      <p className="text-xs text-slate-500 truncate">{typeDisplay.name}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditAccount(acc)}
                      className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                      aria-label={`${acc.name} সম্পাদনা`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAccount(acc)}
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                      aria-label={`${acc.name} মুছুন`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-xs text-slate-500">বর্তমান ব্যালেন্স</p>
                  <p
                    className={`text-2xl font-mono font-bold tabular-nums ${
                      acc.balance < 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {formatMoney(acc.balance, currency)}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div className="text-slate-500 space-y-0.5">
                    <div>
                      এই মাসে কাটা:{' '}
                      <span className="font-mono font-medium tabular-nums text-red-700">
                        -{formatMoney(stats.spent, currency)}
                      </span>
                    </div>
                    <div>
                      এই মাসে জমা:{' '}
                      <span className="font-mono font-medium tabular-nums text-emerald-700">
                        +{formatMoney(stats.deposited, currency)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenDeposit(acc.id)}
                    className="px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-slate-100 hover:bg-[#CCFBF1]/70 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    + টাকা জমা
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Deposits History for Selected Month */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {formatMonthLabelBn(selectedMonthKey)} — আয় ও জমার বিবরণী
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">অ্যাকাউন্টে যোগ হওয়া সকল জমার তালিকা</p>
          </div>
        </div>

        {monthDeposits.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            এই মাসে এখনো কোনো আয় বা জমা যোগ করা হয়নি।
          </div>
        ) : (
          <>
            {/* Mobile Deposits List (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {monthDeposits.map((dep) => (
                <div key={dep.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-slate-900 truncate">{dep.source}</div>
                    <div className="text-xs text-slate-500">
                      {formatDateBn(dep.date)} · {dep.accountName}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                      +{formatMoney(dep.amount, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteDeposit(dep)}
                      className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      aria-label="জমা বাতিল করুন"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Deposits Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-5">তারিখ</th>
                    <th className="py-2.5 px-4">আয়ের উৎস</th>
                    <th className="py-2.5 px-4">অ্যাকাউন্ট</th>
                    <th className="py-2.5 px-4 text-right">পরিমাণ</th>
                    <th className="py-2.5 px-5 text-right">কার্যক্রম</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {monthDeposits.map((dep) => (
                    <tr key={dep.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateBn(dep.date)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{dep.source}</td>
                      <td className="py-3 px-4 text-slate-600">{dep.accountName}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                        +{formatMoney(dep.amount, currency)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteDeposit(dep)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          aria-label="জমা বাতিল করুন"
                          title="জমা বাতিল করলে অ্যাকাউন্ট থেকে সমপরিমাণ টাকা কমে যাবে"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
