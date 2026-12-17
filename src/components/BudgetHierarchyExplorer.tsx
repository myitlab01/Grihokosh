import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import type { CategoryKey, CurrencyCode } from '../types/budget';
import type {
  CategoryTreeNode,
  SubCategoryNode,
  SubSubCategoryNode,
} from '../utils/budgetHierarchy';
import { formatMoney, formatMonthLabelBn, toBnDigits } from '../utils/formatters';

export type DeleteBudgetNodeTarget =
  | { level: 1; cat: CategoryTreeNode }
  | { level: 2; cat: CategoryTreeNode; sub: SubCategoryNode }
  | { level: 3; cat: CategoryTreeNode; sub: SubCategoryNode; ssc: SubSubCategoryNode };

interface BudgetHierarchyExplorerProps {
  selectedMonthKey: string;
  tree: CategoryTreeNode[];
  currency: CurrencyCode;
  onQuickAddExpense: (preset: {
    category: CategoryKey;
    subCategoryId?: string;
    subSubCategoryId?: string;
  }) => void;
  onDeleteNode?: (target: DeleteBudgetNodeTarget) => void;
  onEditBudgets: () => void;
}

export function BudgetHierarchyExplorer({
  selectedMonthKey,
  tree,
  currency,
  onQuickAddExpense,
  onDeleteNode,
  onEditBudgets,
}: BudgetHierarchyExplorerProps) {
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const [expandedSubs, setExpandedSubs] = useState<Record<string, boolean>>({});

  const toggleCat = (key: string) => {
    setExpandedCats((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSub = (id: string) => {
    setExpandedSubs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const cats: Record<string, boolean> = {};
    const subs: Record<string, boolean> = {};
    for (const c of tree) {
      cats[c.key] = true;
      for (const s of c.subCategories) {
        subs[s.id] = true;
      }
    }
    setExpandedCats(cats);
    setExpandedSubs(subs);
  };

  const collapseAll = () => {
    setExpandedCats({});
    setExpandedSubs({});
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            {formatMonthLabelBn(selectedMonthKey)} — ৩-স্তর বাজেট কাঠামো (ক্যাটাগরি › সাব-ক্যাটাগরি › উপ-খাত)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            প্রতিটি মূল ক্যাটাগরির ভেতরে সাব-ক্যাটাগরি এবং তার অধীনে উপ-সাব-ক্যাটাগরির বাজেট, খরচ ও ডিলিট অপশন দেখুন
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={expandAll}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            সব খুলুন
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            সব গুটিয়ে রাখুন
          </button>
          <button
            type="button"
            onClick={onEditBudgets}
            className="px-3 py-1.5 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            সাব-খাত ও বাজেট সাজান
          </button>
        </div>
      </div>

      {/* Column Headers */}
      <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
        <div className="sm:col-span-4">বাজেটের খাত (৩ স্তর)</div>
        <div className="sm:col-span-2 text-right">বাজেট</div>
        <div className="sm:col-span-2 text-right">খরচ</div>
        <div className="sm:col-span-2 text-right">অবশিষ্ট</div>
        <div className="sm:col-span-2 text-right">কার্যক্রম</div>
      </div>

      <div className="divide-y divide-slate-200">
        {tree.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">কোনো সক্রিয় বাজেট ক্যাটাগরি নেই।</p>
            <button
              type="button"
              onClick={onEditBudgets}
              className="text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
            >
              মাসিক বাজেট পেজ থেকে নতুন ক্যাটাগরি যোগ করুন
            </button>
          </div>
        ) : (
          tree.map((cat) => {
            const catOpen = Boolean(expandedCats[cat.key]);
            const catRemaining = cat.limit - cat.spent;
            const catPct =
              cat.limit > 0
                ? Math.min(100, Math.round((cat.spent / cat.limit) * 100))
                : cat.spent > 0
                ? 100
                : 0;
            const catOver = cat.limit > 0 ? cat.spent > cat.limit : cat.spent > 0;

            return (
              <div key={cat.key}>
                {/* Level 1: Category Row */}
                <div className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-3 items-center hover:bg-slate-50/70 transition-colors">
                  <div className="sm:col-span-4 flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleCat(cat.key)}
                      className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer shrink-0"
                      aria-label={`${cat.label} বিস্তারিত`}
                    >
                      {catOpen ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <button
                      type="button"
                      onClick={() => toggleCat(cat.key)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-sm font-bold text-slate-900 truncate">{cat.label}</div>
                      <div className="text-[11px] text-slate-500">
                        {toBnDigits(cat.subCategories.length)}টি সাব-ক্যাটাগরি · {toBnDigits(catPct)}% ব্যবহৃত
                      </div>
                    </button>
                  </div>

                  <div className="sm:col-span-2 flex sm:block justify-between text-xs sm:text-sm font-mono tabular-nums text-right text-slate-700">
                    <span className="sm:hidden text-slate-500">বাজেট:</span>
                    <span>{formatMoney(cat.limit, currency)}</span>
                  </div>
                  <div className="sm:col-span-2 flex sm:block justify-between text-xs sm:text-sm font-mono font-semibold tabular-nums text-right text-slate-900">
                    <span className="sm:hidden text-slate-500">খরচ:</span>
                    <span>{formatMoney(cat.spent, currency)}</span>
                  </div>
                  <div
                    className={`sm:col-span-2 flex sm:block justify-between text-xs sm:text-sm font-mono font-semibold tabular-nums text-right ${
                      catOver ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    <span className="sm:hidden text-slate-500">অবশিষ্ট:</span>
                    <span>{formatMoney(catRemaining, currency)}</span>
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onQuickAddExpense({ category: cat.key })}
                      className="inline-flex items-center justify-center p-1.5 text-[#0F766E] hover:bg-[#CCFBF1]/70 rounded-md transition-colors cursor-pointer"
                      title={`${cat.label}-এ খরচ যোগ করুন`}
                      aria-label={`${cat.label}-এ খরচ যোগ করুন`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    {onDeleteNode && (
                      <button
                        type="button"
                        onClick={() => onDeleteNode({ level: 1, cat })}
                        className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                        title={`${cat.label} মুছুন`}
                        aria-label={`${cat.label} মুছুন`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Level 2: Sub-Categories */}
                {catOpen && (
                  <div className="bg-slate-50/60 border-t border-slate-100 divide-y divide-slate-100">
                    {cat.subCategories.map((sub) => {
                      const subOpen = Boolean(expandedSubs[sub.id]);
                      const subRemaining = sub.limit - sub.spent;
                      const subOver = sub.limit > 0 ? sub.spent > sub.limit : sub.spent > 0;

                      return (
                        <div key={sub.id}>
                          <div className="pl-4 sm:pl-10 pr-4 sm:pr-5 py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-3 items-center hover:bg-slate-100/60 transition-colors">
                            <div className="sm:col-span-4 flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={() => toggleSub(sub.id)}
                                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white rounded transition-colors cursor-pointer shrink-0"
                                aria-label={`${sub.name} উপ-খাতসমূহ`}
                              >
                                {subOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleSub(sub.id)}
                                className="text-left min-w-0 cursor-pointer"
                              >
                                <div className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                                  {sub.name}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {toBnDigits(sub.children.length)}টি উপ-সাব-ক্যাটাগরি
                                </div>
                              </button>
                            </div>

                            <div className="sm:col-span-2 flex sm:block justify-between text-xs font-mono tabular-nums text-right text-slate-600">
                              <span className="sm:hidden text-slate-500">বাজেট:</span>
                              <span>{formatMoney(sub.limit, currency)}</span>
                            </div>
                            <div className="sm:col-span-2 flex sm:block justify-between text-xs font-mono font-semibold tabular-nums text-right text-slate-800">
                              <span className="sm:hidden text-slate-500">খরচ:</span>
                              <span>{formatMoney(sub.spent, currency)}</span>
                            </div>
                            <div
                              className={`sm:col-span-2 flex sm:block justify-between text-xs font-mono font-semibold tabular-nums text-right ${
                                subOver ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              <span className="sm:hidden text-slate-500">অবশিষ্ট:</span>
                              <span>{formatMoney(subRemaining, currency)}</span>
                            </div>
                            <div className="sm:col-span-2 flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onQuickAddExpense({ category: cat.key, subCategoryId: sub.id })
                                }
                                className="inline-flex items-center justify-center p-1 text-slate-600 hover:text-[#0F766E] hover:bg-white rounded transition-colors cursor-pointer"
                                title={`${sub.name}-এ খরচ যোগ করুন`}
                                aria-label={`${sub.name}-এ খরচ যোগ করুন`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              {onDeleteNode && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteNode({ level: 2, cat, sub })}
                                  className="inline-flex items-center justify-center p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                                  title={`${sub.name} মুছুন`}
                                  aria-label={`${sub.name} মুছুন`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Level 3: Sub-Sub-Categories */}
                          {subOpen && (
                            <div className="bg-white border-t border-slate-100 divide-y divide-slate-100">
                              {sub.children.length === 0 ? (
                                <div className="pl-7 sm:pl-20 pr-4 sm:pr-5 py-2.5 text-xs text-slate-400">
                                  কোনো উপ-সাব-ক্যাটাগরি নেই — বাজেট পেজ থেকে যোগ করতে পারবেন।
                                </div>
                              ) : (
                                sub.children.map((ssc) => {
                                  const sscRem = ssc.limit - ssc.spent;
                                  const sscOver = ssc.limit > 0 ? ssc.spent > ssc.limit : ssc.spent > 0;
                                  return (
                                    <div
                                      key={ssc.id}
                                      className="pl-6 sm:pl-20 pr-4 sm:pr-5 py-2 grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-3 items-center hover:bg-slate-50 transition-colors"
                                    >
                                      <div className="sm:col-span-4 flex items-center gap-2 min-w-0">
                                        <span className="text-slate-300 text-xs" aria-hidden="true">
                                          └
                                        </span>
                                        <span className="text-xs font-medium text-slate-700 truncate">
                                          {ssc.name}
                                        </span>
                                        {ssc.count > 0 && (
                                          <span className="text-[11px] text-slate-400 shrink-0">
                                            ({toBnDigits(ssc.count)})
                                          </span>
                                        )}
                                      </div>

                                      <div className="sm:col-span-2 flex sm:block justify-between text-xs font-mono tabular-nums text-right text-slate-500">
                                        <span className="sm:hidden text-slate-400">বাজেট:</span>
                                        <span>{formatMoney(ssc.limit, currency)}</span>
                                      </div>
                                      <div className="sm:col-span-2 flex sm:block justify-between text-xs font-mono font-medium tabular-nums text-right text-slate-800">
                                        <span className="sm:hidden text-slate-400">খরচ:</span>
                                        <span>{formatMoney(ssc.spent, currency)}</span>
                                      </div>
                                      <div
                                        className={`sm:col-span-2 flex sm:block justify-between text-xs font-mono font-medium tabular-nums text-right ${
                                          sscOver ? 'text-red-700' : 'text-emerald-700'
                                        }`}
                                      >
                                        <span className="sm:hidden text-slate-400">অবশিষ্ট:</span>
                                        <span>{formatMoney(sscRem, currency)}</span>
                                      </div>
                                      <div className="sm:col-span-2 flex items-center justify-end gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onQuickAddExpense({
                                              category: cat.key,
                                              subCategoryId: sub.id,
                                              subSubCategoryId: ssc.id,
                                            })
                                          }
                                          className="inline-flex items-center justify-center p-1 text-slate-500 hover:text-[#0F766E] hover:bg-slate-100 rounded transition-colors cursor-pointer"
                                          title={`${ssc.name}-এ খরচ যোগ করুন`}
                                          aria-label={`${ssc.name}-এ খরচ যোগ করুন`}
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                        </button>
                                        {onDeleteNode && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onDeleteNode({ level: 3, cat, sub, ssc })
                                            }
                                            className="inline-flex items-center justify-center p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                                            title={`${ssc.name} মুছুন`}
                                            aria-label={`${ssc.name} মুছুন`}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
