import { useMemo, useState } from 'react';
import {
  PieChart,
  Plus,
  ReceiptText,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type {
  Account,
  BudgetItem,
  CategoryKey,
  CurrencyCode,
  Expense,
  MonthlyBudget,
  UserWorkspace,
} from '../types/budget';
import {
  formatMoney,
  formatMonthLabelBn,
  toBnDigits,
} from '../utils/formatters';
import { buildMergedBudgetTree } from '../utils/budgetHierarchy';
import { seedSampleFamilyData } from '../firebase/budgetService';
import { BudgetHalfDonutChart } from './BudgetHalfDonutChart';

interface HomeViewProps {
  uid: string;
  workspace: UserWorkspace | null;
  selectedMonthKey: string;
  accounts: Account[];
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  currency: CurrencyCode;
  onAddAccount: () => void;
  onNavigate: (tab: 'home' | 'budgets' | 'accounts' | 'expenses', categoryFilter?: CategoryKey) => void;
}

export function HomeView({
  uid,
  workspace,
  selectedMonthKey,
  accounts,
  budgets,
  budgetItems,
  expenses,
  currency,
  onAddAccount,
  onNavigate,
}: HomeViewProps) {
  const [seeding, setSeeding] = useState(false);

  const activeBudget = useMemo(
    () => budgets.find((b) => b.monthKey === selectedMonthKey),
    [budgets, selectedMonthKey],
  );

  const monthExpenses = useMemo(
    () => expenses.filter((ex) => ex.monthKey === selectedMonthKey),
    [expenses, selectedMonthKey],
  );

  const budgetTree = useMemo(
    () => buildMergedBudgetTree(selectedMonthKey, activeBudget, budgetItems, expenses),
    [selectedMonthKey, activeBudget, budgetItems, expenses],
  );

  const totalBalance = useMemo(
    () => accounts.reduce((sum, a) => sum + a.balance, 0),
    [accounts],
  );

  const totalSpent = useMemo(
    () => monthExpenses.reduce((sum, ex) => sum + ex.amount, 0),
    [monthExpenses],
  );

  const budgetLimit = useMemo(
    () => budgetTree.reduce((sum, cat) => sum + cat.limit, 0),
    [budgetTree],
  );

  const hasBudget = Boolean(activeBudget) || budgetLimit > 0;
  const usedPct = budgetLimit > 0 ? Math.round((totalSpent / budgetLimit) * 100) : 0;

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      await seedSampleFamilyData(uid, selectedMonthKey);
    } finally {
      setSeeding(false);
    }
  };

  const showOnboarding = accounts.length === 0 && !workspace?.seeded;

  return (
    <div className="space-y-3 sm:space-y-5">
      {showOnboarding && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              আপনার পারিবারিক বাজেট ড্যাশবোর্ড প্রস্তুত
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              নতুন অ্যাকাউন্ট তৈরি করে শুরু করতে পারেন, অথবা অ্যাপটি দ্রুত পরখ করতে নমুনা পারিবারিক ডাটা লোড করতে পারেন।
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleSeedSample}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? 'নমুনা ডাটা তৈরি হচ্ছে...' : 'নমুনা ডাটা দিয়ে শুরু করুন'}
            </button>
            <button
              type="button"
              onClick={onAddAccount}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              প্রথম অ্যাকাউন্ট তৈরি করুন
            </button>
          </div>
        </div>
      )}

      {/* 3 Slim Stacked Row KPI Items (no background/shadow, no separation) */}
      <div className="flex flex-col">
        {/* 1. সর্বমোট ব্যালেন্স */}
        <div className="px-1 py-1.5 sm:py-2 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#CCFBF1]/70 text-[#0F766E] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </span>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap">
                সর্বমোট ব্যালেন্স
              </span>
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="text-[11px] sm:text-xs font-medium text-slate-500 hover:text-[#0F766E] cursor-pointer truncate"
              >
                · {toBnDigits(accounts.length)}টি অ্যাকাউন্ট
              </button>
            </div>
          </div>
          <div
            className={`text-sm sm:text-base font-mono font-bold tabular-nums leading-tight shrink-0 text-right ${
              totalBalance < 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {formatMoney(totalBalance, currency)}
          </div>
        </div>

        {/* 2. মাসিক বাজেট */}
        <div className="px-1 py-1.5 sm:py-2 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <PieChart className="w-4 h-4" />
            </span>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                {formatMonthLabelBn(selectedMonthKey)} — বাজেট
              </span>
              <span className="text-[11px] sm:text-xs text-slate-500 whitespace-nowrap shrink-0">
                ·{' '}
                {hasBudget
                  ? `${toBnDigits(budgetTree.filter((c) => c.limit > 0).length)}টি খাত`
                  : 'সেট নেই'}
              </span>
            </div>
          </div>
          <div className="text-sm sm:text-base font-mono font-bold tabular-nums leading-tight text-slate-900 shrink-0 text-right">
            {hasBudget ? formatMoney(budgetLimit, currency) : 'সেট নেই'}
          </div>
        </div>

        {/* 3. এই মাসের মোট খরচ */}
        <div className="px-1 py-1.5 sm:py-2 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
              <ReceiptText className="w-4 h-4" />
            </span>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap">
                মোট খরচ
              </span>
              <span className="text-[11px] sm:text-xs text-slate-500 truncate">
                · {toBnDigits(monthExpenses.length)}টি ·{' '}
                {budgetLimit > 0 ? `${toBnDigits(usedPct)}%` : 'বাজেট নেই'}
              </span>
            </div>
          </div>
          <div className="text-sm sm:text-base font-mono font-bold tabular-nums leading-tight text-red-700 shrink-0 text-right">
            {formatMoney(totalSpent, currency)}
          </div>
        </div>
      </div>

      {/* Dashboard Half Donut Chart */}
      <BudgetHalfDonutChart
        selectedMonthKey={selectedMonthKey}
        totalBudget={budgetLimit}
        totalSpent={totalSpent}
        tree={budgetTree}
        currency={currency}
        onSelectCategory={(cat) => onNavigate('expenses', cat)}
      />
    </div>
  );
}
