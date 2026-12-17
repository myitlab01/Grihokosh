import { useMemo, useState } from 'react';
import { CalendarDays, GitBranch, LayoutGrid, MapPin, Plus } from 'lucide-react';
import type { Account, CategoryKey, CurrencyCode, Expense, MonthlyBudget } from '../types/budget';
import type { CategoryTreeNode } from '../utils/budgetHierarchy';
import {
  BN_WEEKDAYS_SHORT,
  formatDateBn,
  formatMoney,
  formatMonthLabelBn,
  getCategoryMeta,
  getDaysInMonthGrid,
  toBnDigits,
} from '../utils/formatters';

type MapMode = 'category_treemap' | 'daily_heatmap' | 'account_flow';

interface ExpenseMapProps {
  selectedMonthKey: string;
  budget: MonthlyBudget | undefined;
  tree: CategoryTreeNode[];
  expenses: Expense[];
  accounts: Account[];
  currency: CurrencyCode;
  onAddExpense: () => void;
  onSelectCategory?: (category: CategoryKey) => void;
}

export function ExpenseMap({
  selectedMonthKey,
  budget,
  tree,
  expenses,
  accounts,
  currency,
  onAddExpense,
  onSelectCategory,
}: ExpenseMapProps) {
  const [mode, setMode] = useState<MapMode>('category_treemap');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [hoveredAccountId, setHoveredAccountId] = useState<string | null>(null);

  const monthExpenses = useMemo(
    () => expenses.filter((ex) => ex.monthKey === selectedMonthKey),
    [expenses, selectedMonthKey],
  );

  // 1. Category aggregation for Treemap (synced with active tree + any orphaned expenses)
  const categoryStats = useMemo(() => {
    const totalSpent = monthExpenses.reduce((s, e) => s + e.amount, 0);
    const seenKeys = new Set<string>();

    const stats = tree.map((cat) => {
      seenKeys.add(cat.key);
      const limit = cat.limit;
      const spent = cat.spent;
      const count = cat.count;
      const weight = Math.max(spent, limit, 1);
      const pctOfBudget = limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 100 : 0;
      const shareOfSpent = totalSpent > 0 ? Math.round((spent / totalSpent) * 100) : 0;
      const status: 'normal' | 'warning' | 'over' =
        limit > 0 && spent > limit
          ? 'over'
          : limit > 0 && spent >= limit * 0.8
          ? 'warning'
          : 'normal';

      return {
        key: cat.key,
        label: cat.label,
        shortLabel: cat.shortLabel,
        color: cat.color,
        limit,
        spent,
        count,
        weight,
        pctOfBudget,
        shareOfSpent,
        status,
      };
    });

    // Include expenses whose category was deleted afterwards so totals never go missing
    const orphanMap: Record<string, { spent: number; count: number; name?: string }> = {};
    for (const ex of monthExpenses) {
      if (!seenKeys.has(ex.category)) {
        if (!orphanMap[ex.category]) {
          orphanMap[ex.category] = { spent: 0, count: 0, name: ex.categoryName };
        }
        orphanMap[ex.category].spent += ex.amount;
        orphanMap[ex.category].count += 1;
      }
    }

    for (const [key, data] of Object.entries(orphanMap)) {
      const meta = getCategoryMeta(key, data.name);
      stats.push({
        key,
        label: meta.label,
        shortLabel: meta.shortLabel,
        color: meta.color,
        limit: 0,
        spent: data.spent,
        count: data.count,
        weight: Math.max(data.spent, 1),
        pctOfBudget: 100,
        shareOfSpent: totalSpent > 0 ? Math.round((data.spent / totalSpent) * 100) : 0,
        status: 'over',
      });
    }

    return stats.sort((a, b) => b.spent - a.spent || b.limit - a.limit);
  }, [monthExpenses, tree]);

  // 2. Daily Heatmap aggregation
  const calendarCells = useMemo(() => getDaysInMonthGrid(selectedMonthKey), [selectedMonthKey]);

  const dailyTotals = useMemo(() => {
    const map: Record<string, { total: number; items: Expense[] }> = {};
    for (const ex of monthExpenses) {
      if (!map[ex.date]) {
        map[ex.date] = { total: 0, items: [] };
      }
      map[ex.date].total += ex.amount;
      map[ex.date].items.push(ex);
    }
    return map;
  }, [monthExpenses]);

  const maxDailySpend = useMemo(() => {
    let maxVal = 0;
    for (const entry of Object.values(dailyTotals)) {
      if (entry.total > maxVal) maxVal = entry.total;
    }
    return maxVal;
  }, [dailyTotals]);

  const activeDateStr = useMemo(() => {
    if (selectedDate && selectedDate.startsWith(selectedMonthKey)) {
      return selectedDate;
    }
    const firstWithSpend = Object.keys(dailyTotals).sort().reverse()[0];
    return firstWithSpend || `${selectedMonthKey}-01`;
  }, [selectedDate, selectedMonthKey, dailyTotals]);

  const activeDayDetails = dailyTotals[activeDateStr] || { total: 0, items: [] };

  // 3. Account -> Category Flow & Location breakdown
  const accountFlows = useMemo(() => {
    const byAccount: Record<string, { accountName: string; total: number; categories: Record<string, number> }> = {};
    for (const acc of accounts) {
      byAccount[acc.id] = { accountName: acc.name, total: 0, categories: {} };
    }
    for (const ex of monthExpenses) {
      if (!byAccount[ex.accountId]) {
        byAccount[ex.accountId] = { accountName: ex.accountName, total: 0, categories: {} };
      }
      byAccount[ex.accountId].total += ex.amount;
      byAccount[ex.accountId].categories[ex.category] =
        (byAccount[ex.accountId].categories[ex.category] || 0) + ex.amount;
    }
    return Object.entries(byAccount).map(([id, data]) => ({
      id,
      ...data,
    }));
  }, [accounts, monthExpenses]);

  const locationSummary = useMemo(() => {
    const map: Record<string, { location: string; total: number; count: number }> = {};
    for (const ex of monthExpenses) {
      const loc = ex.location?.trim() || 'অনির্ধারিত স্থান';
      if (!map[loc]) {
        map[loc] = { location: loc, total: 0, count: 0 };
      }
      map[loc].total += ex.amount;
      map[loc].count += 1;
    }
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [monthExpenses]);

  const activeFlowAccounts = accountFlows.filter((a) => a.total > 0);
  const activeFlowCategories = categoryStats.filter((c) => c.spent > 0);

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Map Header & Mode Switcher */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            {formatMonthLabelBn(selectedMonthKey)} — খরচের ম্যাপ
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            খাত, দৈনিক তারিখ এবং অ্যাকাউন্ট থেকে ব্যয়ের প্রবাহ এক নজরে দেখুন
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start md:self-auto max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setMode('category_treemap')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'category_treemap'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            খাতভিত্তিক ম্যাপ
          </button>
          <button
            type="button"
            onClick={() => setMode('daily_heatmap')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'daily_heatmap'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            দৈনিক হিটম্যাপ
          </button>
          <button
            type="button"
            onClick={() => setMode('account_flow')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'account_flow'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            অ্যাকাউন্ট ও স্থান ম্যাপ
          </button>
        </div>
      </div>

      {/* Mode 1: Category Proportional Treemap */}
      {mode === 'category_treemap' && (
        <div className="p-5 space-y-4">
          {monthExpenses.length === 0 && !budget && categoryStats.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                {formatMonthLabelBn(selectedMonthKey)} মাসে খরচের ম্যাপ দেখার জন্য এখনো কোনো বাজেট বা খরচ নেই।
              </p>
              <button
                type="button"
                onClick={onAddExpense}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                প্রথম দৈনিক খরচ যোগ করুন
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {categoryStats.map((cat) => {
                  const isLarge = cat.shareOfSpent >= 25;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => onSelectCategory?.(cat.key)}
                      className={`text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                        isLarge ? 'sm:col-span-2' : ''
                      } ${
                        cat.status === 'over'
                          ? 'bg-red-50/50 border-red-200 hover:border-red-300'
                          : cat.status === 'warning'
                          ? 'bg-amber-50/40 border-amber-200 hover:border-amber-300'
                          : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {cat.label}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">
                            {toBnDigits(cat.count)}টি লেনদেন · মোট খরচের {toBnDigits(cat.shareOfSpent)}%
                          </div>
                        </div>

                        <span
                          className={`text-xs font-medium shrink-0 ${
                            cat.status === 'over'
                              ? 'text-red-700'
                              : cat.status === 'warning'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {cat.status === 'over'
                            ? 'অতিরিক্ত'
                            : cat.status === 'warning'
                            ? 'সতর্কতা'
                            : 'স্বাভাবিক'}
                        </span>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-lg font-mono font-bold tabular-nums text-slate-900">
                            {formatMoney(cat.spent, currency)}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-500">
                            {cat.limit > 0
                              ? `বাজেট ${formatMoney(cat.limit, currency)}`
                              : 'বাজেট সেট নেই'}
                          </span>
                        </div>

                        <div className="h-2 w-full bg-white border border-slate-200/80 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.min(100, cat.pctOfBudget)}%`,
                              backgroundColor:
                                cat.status === 'over'
                                  ? '#DC2626'
                                  : cat.status === 'warning'
                                  ? '#D97706'
                                  : cat.color,
                            }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                <span>যেকোনো খাতের বক্সে ক্লিক করলে সেই খাতের দৈনিক খরচগুলো দেখতে পারবেন</span>
                <div className="flex items-center gap-4">
                  <span className="text-emerald-700 font-medium">স্বাভাবিক (&lt;৮০%)</span>
                  <span className="text-amber-700 font-medium">সতর্কতা (৮০–১০০%)</span>
                  <span className="text-red-700 font-medium">অতিরিক্ত (&gt;১০০%)</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Mode 2: Daily Expense Calendar Heatmap */}
      {mode === 'daily_heatmap' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] sm:text-xs font-semibold text-slate-500 pb-1">
              {BN_WEEKDAYS_SHORT.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateStr || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="h-13 sm:h-20 rounded-lg bg-slate-50/40" />;
                }

                const dayData = dailyTotals[cell.dateStr];
                const total = dayData?.total || 0;
                const ratio = maxDailySpend > 0 ? total / maxDailySpend : 0;
                const isSelected = activeDateStr === cell.dateStr;

                let cellStyle = 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300';
                if (total > 0) {
                  if (ratio >= 0.75) {
                    cellStyle = 'bg-[#0F766E] border-[#0F766E] text-white';
                  } else if (ratio >= 0.45) {
                    cellStyle = 'bg-[#14B8A6]/30 border-[#0D9488]/40 text-slate-900';
                  } else if (ratio >= 0.15) {
                    cellStyle = 'bg-[#99F6E4]/60 border-[#5EEAD4] text-slate-900';
                  } else {
                    cellStyle = 'bg-[#CCFBF1]/50 border-[#99F6E4] text-slate-900';
                  }
                }

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`h-13 sm:h-20 p-1 sm:p-2 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer ${cellStyle} ${
                      isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-[11px] sm:text-xs font-mono font-semibold tabular-nums">
                        {toBnDigits(cell.dayNum)}
                      </span>
                      {dayData && (
                        <span className="text-[10px] opacity-80 hidden sm:inline">
                          {toBnDigits(dayData.items.length)}টি
                        </span>
                      )}
                    </div>
                    <div className="text-[9px] sm:text-xs font-mono font-semibold tabular-nums truncate w-full">
                      {total > 0 ? formatMoney(total, currency) : '—'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>তারিখে ক্লিক করে সেই দিনের খরচের তালিকা দেখুন</span>
              <div className="flex items-center gap-2">
                <span>কম</span>
                <span className="w-3.5 h-3.5 rounded-sm bg-slate-100 border border-slate-200" />
                <span className="w-3.5 h-3.5 rounded-sm bg-[#CCFBF1]" />
                <span className="w-3.5 h-3.5 rounded-sm bg-[#14B8A6]/40" />
                <span className="w-3.5 h-3.5 rounded-sm bg-[#0F766E]" />
                <span>বেশি</span>
              </div>
            </div>
          </div>

          {/* Selected Day Details Panel */}
          <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{formatDateBn(activeDateStr)}</h3>
                <p className="text-xs text-slate-500">ঐ দিনের মোট খরচ</p>
              </div>
              <span className="text-base font-mono font-bold tabular-nums text-red-700">
                {formatMoney(activeDayDetails.total, currency)}
              </span>
            </div>

            {activeDayDetails.items.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs text-slate-500">এই তারিখে কোনো খরচ লিপিবদ্ধ হয়নি।</p>
                <button
                  type="button"
                  onClick={onAddExpense}
                  className="text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
                >
                  + খরচ যোগ করুন
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {activeDayDetails.items.map((item) => {
                  const treeCat = tree.find((c) => c.key === item.category);
                  const cat = getCategoryMeta(item.category, treeCat?.label || item.categoryName);
                  return (
                    <div
                      key={item.id}
                      className="bg-white border border-slate-200 rounded-lg p-3 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {item.title?.trim() || item.subSubCategoryName || item.subCategoryName || cat.label}
                        </span>
                        <span className="text-xs font-mono font-bold tabular-nums text-red-700 whitespace-nowrap">
                          -{formatMoney(item.amount, currency)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>{treeCat?.shortLabel || cat.shortLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>অ্যাকাউন্ট: {item.accountName}</span>
                        {item.location && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.location}</span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mode 3: Account -> Category Flow Map + Location Spending Map */}
      {mode === 'account_flow' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Account -> Expense Category SVG Flow Diagram */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                অ্যাকাউন্ট থেকে খরচের খাতে অর্থ প্রবাহ
              </h3>
              <span className="text-xs text-slate-500">
                অ্যাকাউন্টের ওপর মাউস নিলে সংশ্লিষ্ট প্রবাহ আলাদাভাবে দেখাবে
              </span>
            </div>

            {activeFlowAccounts.length === 0 || activeFlowCategories.length === 0 ? (
              <div className="py-12 bg-slate-50 border border-slate-200 rounded-xl text-center text-sm text-slate-500">
                অ্যাকাউন্ট থেকে খরচ করা হলে এখানে অর্থ প্রবাহের ম্যাপ দেখা যাবে।
              </div>
            ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 overflow-x-auto">
                <div className="min-w-[560px]">
                  {(() => {
                    const rowHeight = 52;
                    const leftCount = activeFlowAccounts.length;
                    const rightCount = activeFlowCategories.length;
                    const svgHeight = Math.max(leftCount, rightCount) * rowHeight + 24;
                    const leftYStep = (svgHeight - 24) / Math.max(1, leftCount);
                    const rightYStep = (svgHeight - 24) / Math.max(1, rightCount);
                    const totalFlow = activeFlowAccounts.reduce((s, a) => s + a.total, 0) || 1;

                    return (
                      <svg
                        viewBox={`0 0 700 ${svgHeight}`}
                        className="w-full h-auto"
                        role="img"
                        aria-label="অ্যাকাউন্ট থেকে খরচের খাতে প্রবাহ ম্যাপ"
                      >
                        {/* Curved Ribbons */}
                        {activeFlowAccounts.map((acc, aIdx) => {
                          const y1 = 12 + leftYStep * aIdx + leftYStep / 2;
                          return activeFlowCategories.map((cat, cIdx) => {
                            const flowVal = acc.categories[cat.key] || 0;
                            if (flowVal <= 0) return null;
                            const y2 = 12 + rightYStep * cIdx + rightYStep / 2;
                            const strokeW = Math.max(2, Math.min(20, (flowVal / totalFlow) * 34));
                            const isDimmed = hoveredAccountId && hoveredAccountId !== acc.id;

                            return (
                              <path
                                key={`${acc.id}-${cat.key}`}
                                d={`M 205 ${y1} C 340 ${y1}, 360 ${y2}, 495 ${y2}`}
                                fill="none"
                                stroke={cat.color}
                                strokeWidth={strokeW}
                                strokeOpacity={isDimmed ? 0.12 : 0.45}
                                strokeLinecap="round"
                              />
                            );
                          });
                        })}

                        {/* Left Nodes: Accounts */}
                        {activeFlowAccounts.map((acc, idx) => {
                          const cy = 12 + leftYStep * idx + leftYStep / 2;
                          const isHovered = hoveredAccountId === acc.id;
                          return (
                            <g
                              key={acc.id}
                              onMouseEnter={() => setHoveredAccountId(acc.id)}
                              onMouseLeave={() => setHoveredAccountId(null)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={10}
                                y={cy - 20}
                                width={195}
                                height={40}
                                rx={8}
                                fill={isHovered ? '#0F766E' : '#FFFFFF'}
                                stroke={isHovered ? '#0F766E' : '#CBD5E1'}
                                strokeWidth={1.2}
                              />
                              <text
                                x={22}
                                y={cy - 2}
                                fontSize="12"
                                fontWeight="600"
                                fill={isHovered ? '#FFFFFF' : '#0F172A'}
                              >
                                {acc.accountName.slice(0, 18)}
                              </text>
                              <text
                                x={22}
                                y={cy + 13}
                                fontSize="11"
                                fill={isHovered ? '#CCFBF1' : '#64748B'}
                              >
                                ব্যয়: {formatMoney(acc.total, currency)}
                              </text>
                            </g>
                          );
                        })}

                        {/* Right Nodes: Expense Categories */}
                        {activeFlowCategories.map((cat, idx) => {
                          const cy = 12 + rightYStep * idx + rightYStep / 2;
                          return (
                            <g key={cat.key}>
                              <rect
                                x={495}
                                y={cy - 20}
                                width={195}
                                height={40}
                                rx={8}
                                fill="#FFFFFF"
                                stroke="#CBD5E1"
                                strokeWidth={1.2}
                              />
                              <rect
                                x={503}
                                y={cy - 10}
                                width={4}
                                height={20}
                                rx={2}
                                fill={cat.color}
                              />
                              <text x={515} y={cy - 2} fontSize="12" fontWeight="600" fill="#0F172A">
                                {cat.shortLabel.slice(0, 20)}
                              </text>
                              <text x={515} y={cy + 13} fontSize="11" fill="#64748B">
                                {formatMoney(cat.spent, currency)} ({toBnDigits(cat.shareOfSpent)}%)
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* Location Spending Breakdown */}
          <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <MapPin className="w-4 h-4 text-[#0F766E]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">স্থানভিত্তিক খরচের ম্যাপ</h3>
                <p className="text-xs text-slate-500">কোন স্থানে কত খরচ হয়েছে</p>
              </div>
            </div>

            {locationSummary.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                খরচ যোগ করার সময় স্থান উল্লেখ করলে এখানে দেখাবে।
              </p>
            ) : (
              <div className="space-y-3">
                {locationSummary.slice(0, 7).map((loc) => {
                  const maxLoc = locationSummary[0]?.total || 1;
                  const widthPct = Math.max(8, Math.round((loc.total / maxLoc) * 100));
                  return (
                    <div key={loc.location} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 truncate max-w-[170px]">
                          {loc.location} ({toBnDigits(loc.count)})
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          {formatMoney(loc.total, currency)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] rounded-full"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
