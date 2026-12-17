import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Database,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Account, BudgetItem, CategoryKey, CurrencyCode, Expense } from '../types/budget';
import {
  formatDateBn,
  formatMoney,
  formatMonthLabelBn,
  getCategoryMeta,
  toBnDigits,
  toEnDigits,
} from '../utils/formatters';
import { buildMergedBudgetTree } from '../utils/budgetHierarchy';
import { deleteExpenseAtomic } from '../firebase/budgetService';

interface ExpensesViewProps {
  uid: string;
  selectedMonthKey: string;
  expenses: Expense[];
  accounts: Account[];
  budgetItems: BudgetItem[];
  currency: CurrencyCode;
  initialCategoryFilter?: CategoryKey | 'all';
  initialSearchQuery?: string;
  initialSearchAllMonths?: boolean;
  focusSearchTrigger?: number;
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
}

const BN_WEEKDAYS_FULL = [
  'রবিবার',
  'সোমবার',
  'মঙ্গলবার',
  'বুধবার',
  'বৃহস্পতিবার',
  'শুক্রবার',
  'শনিবার',
];

function getWeekdayLabelBn(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return BN_WEEKDAYS_FULL[d.getDay()] || '';
}

function matchesExpenseQuery(
  ex: Expense,
  normalizedQuery: string,
  resolvedLabels?: { catLabel?: string; subLabel?: string; subSubLabel?: string },
): boolean {
  if (!normalizedQuery) return true;
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const cat = getCategoryMeta(ex.category, resolvedLabels?.catLabel || ex.categoryName);
  const haystack = toEnDigits(
    [
      ex.title,
      ex.location,
      ex.member,
      ex.accountName,
      cat.label,
      cat.shortLabel,
      ex.categoryName || '',
      resolvedLabels?.subLabel || ex.subCategoryName || '',
      resolvedLabels?.subSubLabel || ex.subSubCategoryName || '',
      ex.date,
      ex.monthKey,
      formatDateBn(ex.date),
      formatMonthLabelBn(ex.monthKey),
      String(ex.amount),
    ]
      .join(' ')
      .toLowerCase(),
  );

  return tokens.every((token) => haystack.includes(token));
}

interface ExpenseDateGroup {
  date: string;
  weekday: string;
  items: Expense[];
  totalAmount: number;
}

export function ExpensesView({
  uid,
  selectedMonthKey,
  expenses,
  accounts,
  budgetItems,
  currency,
  initialCategoryFilter = 'all',
  initialSearchQuery = '',
  initialSearchAllMonths = false,
  focusSearchTrigger = 0,
  onAddExpense,
  onEditExpense,
}: ExpensesViewProps) {
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [searchScope, setSearchScope] = useState<'month' | 'all'>(
    initialSearchAllMonths ? 'all' : 'month',
  );
  const [categoryFilter, setCategoryFilter] = useState<CategoryKey | 'all'>(initialCategoryFilter);
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusSearchTrigger > 0) {
      if (initialSearchAllMonths) {
        setSearchScope('all');
      }
      if (initialSearchQuery !== undefined) {
        setSearchQuery(initialSearchQuery);
      }
      searchInputRef.current?.focus();
    }
  }, [focusSearchTrigger, initialSearchAllMonths, initialSearchQuery]);

  const monthExpenses = useMemo(
    () => expenses.filter((ex) => ex.monthKey === selectedMonthKey),
    [expenses, selectedMonthKey],
  );

  const scopedBaseExpenses = useMemo(
    () => (searchScope === 'all' ? expenses : monthExpenses),
    [searchScope, expenses, monthExpenses],
  );

  const budgetItemNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of budgetItems) {
      if (!item.hidden && item.name?.trim()) {
        map.set(`${item.monthKey}_${item.nodeId}`, item.name.trim());
      }
    }
    return map;
  }, [budgetItems]);

  const getResolvedLabels = (ex: Expense) => {
    const catNameOverride = budgetItemNameMap.get(`${ex.monthKey}_${ex.category}`) || ex.categoryName;
    const cat = getCategoryMeta(ex.category, catNameOverride);
    const subLabel =
      (ex.subCategoryId ? budgetItemNameMap.get(`${ex.monthKey}_${ex.subCategoryId}`) : undefined) ||
      ex.subCategoryName;
    const subSubLabel =
      (ex.subSubCategoryId
        ? budgetItemNameMap.get(`${ex.monthKey}_${ex.subSubCategoryId}`)
        : undefined) || ex.subSubCategoryName;
    return { cat, subLabel, subSubLabel };
  };

  const filterCategories = useMemo(() => {
    const activeTree = buildMergedBudgetTree(
      selectedMonthKey,
      undefined,
      budgetItems,
      scopedBaseExpenses,
    );
    const list = activeTree.map((c) => ({ key: c.key, label: c.label }));
    const seen = new Set(list.map((c) => c.key));
    for (const ex of scopedBaseExpenses) {
      if (!seen.has(ex.category)) {
        seen.add(ex.category);
        const override = budgetItemNameMap.get(`${ex.monthKey}_${ex.category}`) || ex.categoryName;
        const meta = getCategoryMeta(ex.category, override);
        list.push({ key: meta.key, label: meta.label });
      }
    }
    return list;
  }, [selectedMonthKey, budgetItems, budgetItemNameMap, scopedBaseExpenses]);

  const normalizedQuery = useMemo(
    () => toEnDigits(searchQuery.trim().toLowerCase()),
    [searchQuery],
  );

  const filteredExpenses = useMemo(() => {
    return scopedBaseExpenses.filter((ex) => {
      if (categoryFilter !== 'all' && ex.category !== categoryFilter) return false;
      if (accountFilter !== 'all' && ex.accountId !== accountFilter) return false;
      const { cat, subLabel, subSubLabel } = getResolvedLabels(ex);
      return matchesExpenseQuery(ex, normalizedQuery, {
        catLabel: cat.label,
        subLabel,
        subSubLabel,
      });
    });
  }, [scopedBaseExpenses, categoryFilter, accountFilter, normalizedQuery, budgetItemNameMap]);

  const dateGroups = useMemo<ExpenseDateGroup[]>(() => {
    const map = new Map<string, Expense[]>();
    for (const ex of filteredExpenses) {
      const list = map.get(ex.date);
      if (list) {
        list.push(ex);
      } else {
        map.set(ex.date, [ex]);
      }
    }
    return Array.from(map.entries())
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([date, items]) => ({
        date,
        weekday: getWeekdayLabelBn(date),
        items,
        totalAmount: items.reduce((sum, item) => sum + item.amount, 0),
      }));
  }, [filteredExpenses]);

  const allDatabaseMatchCount = useMemo(() => {
    if (!normalizedQuery && categoryFilter === 'all' && accountFilter === 'all') {
      return expenses.length;
    }
    return expenses.filter((ex) => {
      if (categoryFilter !== 'all' && ex.category !== categoryFilter) return false;
      if (accountFilter !== 'all' && ex.accountId !== accountFilter) return false;
      const { cat, subLabel, subSubLabel } = getResolvedLabels(ex);
      return matchesExpenseQuery(ex, normalizedQuery, {
        catLabel: cat.label,
        subLabel,
        subSubLabel,
      });
    }).length;
  }, [expenses, categoryFilter, accountFilter, normalizedQuery, budgetItemNameMap]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, ex) => sum + ex.amount, 0),
    [filteredExpenses],
  );

  const isSearching = normalizedQuery.length > 0;

  const isDateExpanded = (date: string) => {
    if (date in expandedDates) {
      return expandedDates[date];
    }
    return isSearching;
  };

  const toggleDate = (date: string) => {
    setExpandedDates((prev) => {
      const current = date in prev ? prev[date] : isSearching;
      return { ...prev, [date]: !current };
    });
  };

  const expandAllDates = () => {
    const next: Record<string, boolean> = {};
    for (const g of dateGroups) {
      next[g.date] = true;
    }
    setExpandedDates(next);
  };

  const collapseAllDates = () => {
    const next: Record<string, boolean> = {};
    for (const g of dateGroups) {
      next[g.date] = false;
    }
    setExpandedDates(next);
  };

  const handleDelete = async (ex: Expense) => {
    await deleteExpenseAtomic(uid, ex);
  };

  return (
    <div className="space-y-5">
      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="বিবরণ, খাত, স্থান, সদস্য, অ্যাকাউন্ট, তারিখ বা টাকা খুঁজুন..."
                className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F766E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="খোঁজা মুছুন"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Scope Toggle: Current Month vs Full Database */}
            <div
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start sm:self-auto shrink-0"
              role="group"
              aria-label="খোঁজার পরিসর"
            >
              <button
                type="button"
                onClick={() => setSearchScope('month')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  searchScope === 'month'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                এই মাস
              </button>
              <button
                type="button"
                onClick={() => setSearchScope('all')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  searchScope === 'all'
                    ? 'bg-white text-[#0F766E] font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                সম্পূর্ণ ডাটাবেজ ({toBnDigits(expenses.length)})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as CategoryKey | 'all')}
              className="px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">সকল খাত</option>
              {filterCategories.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label}
                </option>
              ))}
            </select>

            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">সকল অ্যাকাউন্ট</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onAddExpense}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              নতুন খরচ
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              প্রদর্শিত ফলাফল: <strong className="text-slate-800">{toBnDigits(dateGroups.length)}</strong> দিন ·{' '}
              <strong className="text-slate-800">{toBnDigits(filteredExpenses.length)}</strong>টি লেনদেন
            </span>
            {searchScope === 'month' && normalizedQuery && allDatabaseMatchCount > filteredExpenses.length && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setSearchScope('all')}
                  className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
                >
                  সম্পূর্ণ ডাটাবেজে মোট {toBnDigits(allDatabaseMatchCount)}টি পাওয়া গেছে — সব দেখুন
                </button>
              </>
            )}
          </div>
          <div>
            মোট প্রদর্শিত:{' '}
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {formatMoney(filteredTotal, currency)}
            </span>
          </div>
        </div>
      </div>

      {/* Expandable Date-Grouped Expenses */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {searchScope === 'all'
                ? 'সম্পূর্ণ খরচের ডাটাবেজ (তারিখ অনুযায়ী)'
                : `${formatMonthLabelBn(selectedMonthKey)} — তারিখ অনুযায়ী দৈনিক খরচ`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              যেকোনো তারিখের উপর ক্লিক করলে ওই দিনের সকল ব্যয় দেখতে পাবেন
            </p>
          </div>

          {dateGroups.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={expandAllDates}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                সব খুলুন
              </button>
              <button
                type="button"
                onClick={collapseAllDates}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                সব গুটিয়ে রাখুন
              </button>
            </div>
          )}
        </div>

        {dateGroups.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              {scopedBaseExpenses.length === 0
                ? searchScope === 'all'
                  ? 'খরচের ডাটাবেজে এখনো কোনো খরচ যুক্ত হয়নি।'
                  : `${formatMonthLabelBn(selectedMonthKey)} মাসে এখনো কোনো খরচ যুক্ত হয়নি।`
                : 'আপনার খোঁজা বা ফিল্টার অনুযায়ী কোনো খরচ পাওয়া যায়নি।'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {searchScope === 'month' && expenses.length > monthExpenses.length && (
                <button
                  type="button"
                  onClick={() => setSearchScope('all')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer"
                >
                  <Database className="w-4 h-4" />
                  সম্পূর্ণ ডাটাবেজে ({toBnDigits(allDatabaseMatchCount)}টি) খুঁজুন
                </button>
              )}
              <button
                type="button"
                onClick={onAddExpense}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                দৈনিক খরচ যোগ করুন
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {dateGroups.map((group) => {
              const expanded = isDateExpanded(group.date);
              return (
                <div key={group.date}>
                  {/* Clickable Date Row */}
                  <button
                    type="button"
                    onClick={() => toggleDate(group.date)}
                    aria-expanded={expanded}
                    className={`w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      expanded ? 'bg-slate-50/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        {expanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </span>
                      <Calendar className="w-4 h-4 text-[#0F766E] shrink-0 hidden sm:block" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-bold text-slate-900">
                            {formatDateBn(group.date)}
                          </span>
                          {group.weekday && (
                            <span className="text-xs text-slate-500">({group.weekday})</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {toBnDigits(group.items.length)}টি ব্যয় · বিস্তারিত দেখতে ক্লিক করুন
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm sm:text-base font-mono font-bold tabular-nums text-red-700 whitespace-nowrap">
                        -{formatMoney(group.totalAmount, currency)}
                      </div>
                      <div className="text-[11px] text-slate-400">দৈনিক মোট</div>
                    </div>
                  </button>

                  {/* Expanded Daily Expenses List */}
                  {expanded && (
                    <div className="border-t border-slate-100 bg-white">
                      {/* Mobile Card List (< md) */}
                      <div className="md:hidden divide-y divide-slate-100">
                        {group.items.map((ex) => {
                          const { cat, subLabel, subSubLabel } = getResolvedLabels(ex);
                          const displayTitle =
                            ex.title?.trim() || subSubLabel || subLabel || cat.label;
                          const hierarchyParts = [
                            cat.label,
                            subLabel,
                            subSubLabel,
                          ].filter(Boolean);
                          return (
                            <div key={ex.id} className="pl-7 pr-4 py-3 space-y-2 bg-slate-50/40">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="w-2 h-2 rounded-sm shrink-0"
                                      style={{ backgroundColor: cat.color }}
                                    />
                                    <span className="text-sm font-semibold text-slate-900 truncate">
                                      {displayTitle}
                                    </span>
                                  </div>
                                  <div className="text-xs text-slate-500 truncate">
                                    {hierarchyParts.join(' › ')}
                                  </div>
                                </div>
                                <div className="text-sm font-mono font-bold tabular-nums text-red-700 whitespace-nowrap shrink-0">
                                  -{formatMoney(ex.amount, currency)}
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <span>{ex.accountName}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{ex.member}</span>
                                  {ex.location && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{ex.location}</span>
                                    </>
                                  )}
                                </div>

                                <div className="inline-flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onEditExpense(ex)}
                                    className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                    aria-label={`${displayTitle} সম্পাদনা`}
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(ex)}
                                    className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                    aria-label={`${displayTitle} মুছুন`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table (>= md) */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                              <th className="py-2 pl-12 pr-4">বিবরণ ও স্থান</th>
                              <th className="py-2 px-4">খাত</th>
                              <th className="py-2 px-4">অ্যাকাউন্ট (কাটা হয়েছে)</th>
                              <th className="py-2 px-4">সদস্য</th>
                              <th className="py-2 px-4 text-right">পরিমাণ</th>
                              <th className="py-2 px-5 text-right">কার্যক্রম</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm">
                            {group.items.map((ex) => {
                              const { cat, subLabel, subSubLabel } = getResolvedLabels(ex);
                              const displayTitle =
                                ex.title?.trim() || subSubLabel || subLabel || cat.label;
                              return (
                                <tr key={ex.id} className="hover:bg-slate-50/70 transition-colors">
                                  <td className="py-2.5 pl-12 pr-4">
                                    <div className="font-medium text-slate-900">{displayTitle}</div>
                                    {ex.location && (
                                      <div className="text-xs text-slate-500 mt-0.5">
                                        {ex.location}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-xs text-slate-700">
                                    <div className="inline-flex items-center gap-1.5 font-medium">
                                      <span
                                        className="w-2 h-2 rounded-sm shrink-0"
                                        style={{ backgroundColor: cat.color }}
                                      />
                                      {cat.label}
                                    </div>
                                    {(subLabel || subSubLabel) && (
                                      <div className="text-[11px] text-slate-500 mt-0.5">
                                        {[subLabel, subSubLabel]
                                          .filter(Boolean)
                                          .join(' › ')}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                                    {ex.accountName}
                                  </td>
                                  <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                                    {ex.member}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-red-700 whitespace-nowrap">
                                    -{formatMoney(ex.amount, currency)}
                                  </td>
                                  <td className="py-2.5 px-5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => onEditExpense(ex)}
                                        className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                                        aria-label={`${displayTitle} সম্পাদনা`}
                                      >
                                        <Pencil className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(ex)}
                                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                        aria-label={`${displayTitle} মুছুন`}
                                        title="মুছে ফেললে অ্যাকাউন্টে টাকা ফেরত যুক্ত হবে"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
