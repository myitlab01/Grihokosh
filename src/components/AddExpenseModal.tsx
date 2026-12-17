import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X, AlertCircle } from 'lucide-react';
import type { Account, BudgetItem, CategoryKey, CurrencyCode, Expense } from '../types/budget';
import {
  FAMILY_MEMBERS,
  formatMoney,
  getCategoryMeta,
  getTodayDateStr,
} from '../utils/formatters';
import { buildMergedBudgetTree } from '../utils/budgetHierarchy';
import { addExpenseAtomic, updateExpenseMetadata } from '../firebase/budgetService';
import { AmountCalculatorModal } from './AmountCalculatorModal';

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  uid: string;
  accounts: Account[];
  budgetItems: BudgetItem[];
  currency: CurrencyCode;
  defaultMonthKey: string;
  editingExpense?: Expense | null;
  presetTarget?: {
    category?: CategoryKey;
    subCategoryId?: string;
    subSubCategoryId?: string;
  } | null;
  onOpenAddAccount: () => void;
}

export function AddExpenseModal({
  isOpen,
  onClose,
  uid,
  accounts,
  budgetItems,
  currency,
  defaultMonthKey,
  editingExpense,
  presetTarget,
  onOpenAddAccount,
}: AddExpenseModalProps) {
  const isEditing = Boolean(editingExpense);
  const [accountId, setAccountId] = useState('');
  const [category, setCategory] = useState<CategoryKey>('food');
  const [subCategoryId, setSubCategoryId] = useState<string>('');
  const [subSubCategoryId, setSubSubCategoryId] = useState<string>('');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(getTodayDateStr());
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calculatorOpen, setCalculatorOpen] = useState(false);

  const activeMonthKey = date.slice(0, 7) || defaultMonthKey;
  const tree = useMemo(
    () => buildMergedBudgetTree(activeMonthKey, undefined, budgetItems, []),
    [activeMonthKey, budgetItems],
  );

  const categoryOptions = useMemo(() => {
    const base = tree.map((c) => ({ key: c.key, label: c.label }));
    if (editingExpense && !base.some((c) => c.key === editingExpense.category)) {
      const fallback = getCategoryMeta(editingExpense.category, editingExpense.categoryName);
      base.push({ key: fallback.key, label: fallback.label });
    }
    if (base.length === 0) {
      const fallback = getCategoryMeta('others');
      base.push({ key: fallback.key, label: fallback.label });
    }
    return base;
  }, [tree, editingExpense]);

  const currentCatNode = useMemo(
    () => tree.find((c) => c.key === category),
    [tree, category],
  );
  const subCategories = currentCatNode?.subCategories || [];

  const currentSubNode = useMemo(
    () => subCategories.find((s) => s.id === subCategoryId) || subCategories[0],
    [subCategories, subCategoryId],
  );
  const subSubCategories = currentSubNode?.children || [];

  useEffect(() => {
    if (!isOpen) {
      setCalculatorOpen(false);
      return;
    }
    setError(null);
    setCalculatorOpen(false);
    if (editingExpense) {
      setAccountId(editingExpense.accountId);
      setCategory(editingExpense.category);
      setSubCategoryId(editingExpense.subCategoryId || '');
      setSubSubCategoryId(editingExpense.subSubCategoryId || '');
      setAmountStr(String(editingExpense.amount));
      setDate(editingExpense.date);
      setTitle(editingExpense.title);
    } else {
      setAccountId(accounts[0]?.id || '');
      const today = getTodayDateStr();
      const targetDate = today.startsWith(defaultMonthKey) ? today : `${defaultMonthKey}-01`;
      const targetMonth = targetDate.slice(0, 7) || defaultMonthKey;
      const openTree = buildMergedBudgetTree(targetMonth, undefined, budgetItems, []);
      const initialCat = presetTarget?.category || openTree[0]?.key || 'others';
      setCategory(initialCat);
      const initialCatTree = openTree.find((c) => c.key === initialCat);
      const initialSub =
        presetTarget?.subCategoryId || initialCatTree?.subCategories[0]?.id || '';
      setSubCategoryId(initialSub);
      const initialSubNode = initialCatTree?.subCategories.find((s) => s.id === initialSub);
      const initialSubSub =
        presetTarget?.subSubCategoryId || initialSubNode?.children[0]?.id || '';
      setSubSubCategoryId(initialSubSub);

      setAmountStr('');
      setDate(targetDate);
      setTitle('');
    }
  }, [isOpen, editingExpense, presetTarget, accounts, defaultMonthKey, budgetItems]);

  // Keep cascading sub/sub-sub synced when category changes manually
  const handleCategoryChange = (nextCat: CategoryKey) => {
    setCategory(nextCat);
    const nextCatNode = tree.find((c) => c.key === nextCat);
    const firstSub = nextCatNode?.subCategories[0];
    setSubCategoryId(firstSub?.id || '');
    setSubSubCategoryId(firstSub?.children[0]?.id || '');
  };

  const handleSubCategoryChange = (nextSubId: string) => {
    setSubCategoryId(nextSubId);
    const nextSub = subCategories.find((s) => s.id === nextSubId);
    setSubSubCategoryId(nextSub?.children[0]?.id || '');
  };

  if (!isOpen) return null;

  const selectedAccount = accounts.find((a) => a.id === accountId);
  const parsedAmount = Number(amountStr);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const projectedBalance = selectedAccount ? selectedAccount.balance - validAmount : 0;

  const chosenCatOption = categoryOptions.find((c) => c.key === category);
  const chosenCatName =
    chosenCatOption?.label || getCategoryMeta(category, editingExpense?.categoryName).label;
  const chosenSub = subCategories.find((s) => s.id === subCategoryId);
  const chosenSubSub = subSubCategories.find((ssc) => ssc.id === subSubCategoryId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isEditing && editingExpense) {
      setSubmitting(true);
      try {
        await updateExpenseMetadata(uid, editingExpense.id, {
          title: title.trim(),
          category,
          categoryName: chosenCatName,
          subCategoryId: chosenSub?.id,
          subCategoryName: chosenSub?.name,
          subSubCategoryId: chosenSubSub?.id,
          subSubCategoryName: chosenSubSub?.name,
          location: editingExpense.location || '',
          member: editingExpense.member || FAMILY_MEMBERS[0],
          date,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'খরচ আপডেট করা যায়নি।');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!selectedAccount) {
      setError('টাকা কাটার জন্য একটি অ্যাকাউন্ট নির্বাচন করুন।');
      return;
    }
    if (!validAmount) {
      setError('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      await addExpenseAtomic(uid, selectedAccount, {
        accountId: selectedAccount.id,
        category,
        categoryName: chosenCatName,
        subCategoryId: chosenSub?.id,
        subCategoryName: chosenSub?.name,
        subSubCategoryId: chosenSubSub?.id,
        subSubCategoryName: chosenSubSub?.name,
        amount: validAmount,
        date,
        title: title.trim(),
        location: '',
        member: FAMILY_MEMBERS[0],
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খরচ সংরক্ষণ করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="expense-modal-title" className="text-lg font-bold text-slate-900">
            {isEditing ? 'খরচের তথ্য সম্পাদনা করুন' : 'নতুন দৈনিক খরচ যোগ করুন'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isEditing && accounts.length === 0 ? (
          <div className="p-6 space-y-4 text-center">
            <p className="text-sm text-slate-600 leading-relaxed">
              দৈনিক খরচ যোগ করলে টাকা অ্যাকাউন্ট থেকে কাটা হবে। শুরু করতে প্রথমে অন্তত একটি পারিবারিক অ্যাকাউন্ট তৈরি করুন।
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAddAccount();
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
              >
                + প্রথম অ্যাকাউন্ট তৈরি করুন
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  কোন অ্যাকাউন্ট থেকে কাটবে
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  disabled={isEditing}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E] disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.balance, currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  টাকার পরিমাণ
                </label>
                <input
                  type="text"
                  inputMode="none"
                  readOnly={!isEditing}
                  disabled={isEditing}
                  value={amountStr}
                  onClick={() => {
                    if (!isEditing) {
                      setCalculatorOpen(true);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setCalculatorOpen(true);
                    }
                  }}
                  placeholder="যেমন: 850"
                  className={`w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E] disabled:bg-slate-100 disabled:text-slate-500 ${
                    !isEditing ? 'cursor-pointer' : ''
                  }`}
                />
              </div>
            </div>

            {!isEditing && selectedAccount && validAmount > 0 && (
              <div
                className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
                  projectedBalance < 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <span>
                  {projectedBalance < 0
                    ? 'সতর্কতা: অ্যাকাউন্ট ব্যালেন্সের চেয়ে খরচ বেশি'
                    : 'খরচের পর অবশিষ্ট অ্যাকাউন্ট ব্যালেন্স:'}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(projectedBalance, currency)}
                </span>
              </div>
            )}

            {/* 3-Level Category Cascading Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  ১. মূল ক্যাটাগরি
                </label>
                <select
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value as CategoryKey)}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                >
                  {categoryOptions.map((cat) => (
                    <option key={cat.key} value={cat.key}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  ২. সাব-ক্যাটাগরি
                </label>
                <select
                  value={subCategoryId}
                  onChange={(e) => handleSubCategoryChange(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                >
                  {subCategories.length === 0 ? (
                    <option value="">সাধারণ</option>
                  ) : (
                    subCategories.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  ৩. উপ-সাব-ক্যাটাগরি
                </label>
                <select
                  value={subSubCategoryId}
                  onChange={(e) => setSubSubCategoryId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                >
                  {subSubCategories.length === 0 ? (
                    <option value="">সাধারণ</option>
                  ) : (
                    subSubCategories.map((ssc) => (
                      <option key={ssc.id} value={ssc.id}>
                        {ssc.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  খরচের বিবরণ <span className="font-normal text-slate-400">(ঐচ্ছিক)</span>
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="যেমন: রুই মাছ ও সবজি"
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  তারিখ
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {submitting
                  ? 'সংরক্ষণ হচ্ছে...'
                  : isEditing
                  ? 'পরিবর্তন সংরক্ষণ করুন'
                  : 'খরচ যোগ'}
              </button>
            </div>
          </form>
        )}
      </div>

      <AmountCalculatorModal
        isOpen={calculatorOpen}
        initialValue={amountStr}
        currency={currency}
        onApply={(value) => {
          setAmountStr(value);
          setError(null);
          setCalculatorOpen(false);
        }}
        onClose={() => setCalculatorOpen(false)}
      />
    </div>
  );
}
