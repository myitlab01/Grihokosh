import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Plus, X } from 'lucide-react';
import type { Account, AccountType, AccountTypeItem, CurrencyCode } from '../types/budget';
import { buildAccountTypeList, resolveAccountTypeDisplay, toBaseAccountType } from '../utils/formatters';
import { createAccount, updateAccountInfo } from '../firebase/budgetService';
import { AmountCalculatorModal } from './AmountCalculatorModal';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  uid: string;
  currency?: CurrencyCode;
  accountTypes: AccountTypeItem[];
  accountTypeBindings: Map<string, { typeKey: string; name: string }>;
  editingAccount?: Account | null;
  lastAddedTypeKey?: string | null;
  onClearLastAddedType?: () => void;
  onOpenManageTypes: () => void;
}

export function AccountModal({
  isOpen,
  onClose,
  uid,
  currency = 'BDT',
  accountTypes,
  accountTypeBindings,
  editingAccount,
  lastAddedTypeKey,
  onClearLastAddedType,
  onOpenManageTypes,
}: AccountModalProps) {
  const isEditing = Boolean(editingAccount);
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('bank');
  const [initialBalance, setInitialBalance] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calculatorOpen, setCalculatorOpen] = useState(false);

  const { activeTypes } = useMemo(() => buildAccountTypeList(accountTypes), [accountTypes]);

  const typeOptions = useMemo(() => {
    const list = [...activeTypes];
    if (editingAccount) {
      const binding = accountTypeBindings.get(editingAccount.id);
      const effectiveKey = binding?.typeKey || editingAccount.accountType;
      if (!list.some((t) => t.key === effectiveKey)) {
        const fallback = resolveAccountTypeDisplay(
          effectiveKey,
          accountTypes,
          binding?.name,
        );
        list.push({
          key: effectiveKey,
          name: fallback.name,
          iconKey: fallback.iconKey,
          isCustom: true,
        });
      }
    }
    return list;
  }, [activeTypes, editingAccount, accountTypes, accountTypeBindings]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setCalculatorOpen(false);
    if (editingAccount) {
      const binding = accountTypeBindings.get(editingAccount.id);
      setName(editingAccount.name);
      setAccountType(binding?.typeKey || editingAccount.accountType);
      setInitialBalance(String(editingAccount.balance));
    } else {
      setName('');
      setAccountType(activeTypes[0]?.key || 'bank');
      setInitialBalance('');
    }
  }, [isOpen, editingAccount]);

  // Keep selection valid if activeTypes changes (e.g., after adding or deleting types)
  useEffect(() => {
    if (!isOpen) return;
    if (lastAddedTypeKey && typeOptions.some((t) => t.key === lastAddedTypeKey)) {
      setAccountType(lastAddedTypeKey);
      onClearLastAddedType?.();
      return;
    }
    if (typeOptions.length > 0 && !typeOptions.some((t) => t.key === accountType)) {
      setAccountType(typeOptions[0].key);
    }
  }, [isOpen, lastAddedTypeKey, typeOptions, accountType, onClearLastAddedType]);

  if (!isOpen) return null;

  const selectedTypeOpt = typeOptions.find((t) => t.key === accountType);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('অ্যাকাউন্টের নাম লিখুন।');
      return;
    }
    if (!selectedTypeOpt) {
      setError('অনুগ্রহ করে প্রথমে একটি অ্যাকাউন্টের ধরন যোগ করুন।');
      return;
    }

    const baseType = toBaseAccountType(selectedTypeOpt.iconKey);
    const customBinding = selectedTypeOpt.isCustom
      ? { typeKey: selectedTypeOpt.key, name: selectedTypeOpt.name }
      : null;

    setSubmitting(true);
    try {
      if (isEditing && editingAccount) {
        await updateAccountInfo(
          uid,
          editingAccount.id,
          name.trim(),
          baseType,
          customBinding,
        );
      } else {
        const balanceVal = Number(initialBalance || 0);
        if (!Number.isFinite(balanceVal) || balanceVal < 0) {
          setError('সঠিক প্রারম্ভিক ব্যালেন্স লিখুন।');
          setSubmitting(false);
          return;
        }
        await createAccount(uid, name.trim(), baseType, balanceVal, customBinding);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অ্যাকাউন্ট সংরক্ষণ করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <h2 id="account-modal-title" className="text-lg font-bold text-slate-900">
            {isEditing ? 'অ্যাকাউন্ট সম্পাদনা করুন' : 'নতুন পারিবারিক অ্যাকাউন্ট'}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              অ্যাকাউন্টের নাম
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="যেমন: পারিবারিক ব্যাংক, হাতের ক্যাশ, বিকাশ"
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                অ্যাকাউন্টের ধরন
              </label>
              <button
                type="button"
                onClick={onOpenManageTypes}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                ধরন যোগ / মুছুন
              </button>
            </div>

            {typeOptions.length === 0 ? (
              <button
                type="button"
                onClick={onOpenManageTypes}
                className="w-full px-3 py-2.5 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/50 hover:bg-[#CCFBF1] border border-[#0F766E]/30 rounded-lg cursor-pointer"
              >
                + নতুন অ্যাকাউন্টের ধরন যোগ করুন
              </button>
            ) : (
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              >
                {typeOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {!isEditing && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                বর্তমান / প্রারম্ভিক ব্যালেন্স
              </label>
              <input
                type="text"
                inputMode="none"
                readOnly
                value={initialBalance}
                onClick={() => setCalculatorOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setCalculatorOpen(true);
                  }
                }}
                placeholder="যেমন: 50000"
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E] cursor-pointer"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting || typeOptions.length === 0}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে...' : isEditing ? 'আপডেট করুন' : 'অ্যাকাউন্ট তৈরি করুন'}
            </button>
          </div>
        </form>
      </div>

      <AmountCalculatorModal
        isOpen={calculatorOpen}
        initialValue={initialBalance}
        currency={currency}
        allowZero
        onApply={(value) => {
          setInitialBalance(value);
          setError(null);
          setCalculatorOpen(false);
        }}
        onClose={() => setCalculatorOpen(false)}
      />
    </div>
  );
}
