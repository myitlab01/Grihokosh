import { useEffect, useState, type FormEvent } from 'react';
import { X, AlertCircle } from 'lucide-react';
import type { Account, CurrencyCode } from '../types/budget';
import { formatMoney, getTodayDateStr } from '../utils/formatters';
import { addDepositAtomic } from '../firebase/budgetService';
import { AmountCalculatorModal } from './AmountCalculatorModal';

interface AddDepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  uid: string;
  accounts: Account[];
  currency: CurrencyCode;
  preselectedAccountId?: string;
}

export function AddDepositModal({
  isOpen,
  onClose,
  uid,
  accounts,
  currency,
  preselectedAccountId,
}: AddDepositModalProps) {
  const [accountId, setAccountId] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [source, setSource] = useState('মাসিক বেতন / আয়');
  const [date, setDate] = useState(getTodayDateStr());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calculatorOpen, setCalculatorOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAccountId(preselectedAccountId || accounts[0]?.id || '');
    setAmountStr('');
    setSource('মাসিক বেতন / আয়');
    setDate(getTodayDateStr());
    setCalculatorOpen(false);
  }, [isOpen, preselectedAccountId, accounts]);

  if (!isOpen) return null;

  const selectedAccount = accounts.find((a) => a.id === accountId);
  const amountVal = Number(amountStr);
  const validAmount = Number.isFinite(amountVal) && amountVal > 0 ? amountVal : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedAccount) {
      setError('একটি অ্যাকাউন্ট নির্বাচন করুন।');
      return;
    }
    if (!validAmount) {
      setError('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }
    if (!source.trim()) {
      setError('আয়ের উৎস লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      await addDepositAtomic(uid, selectedAccount, validAmount, source.trim(), date);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'জমা যোগ করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deposit-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <h2 id="deposit-modal-title" className="text-lg font-bold text-slate-900">
            অ্যাকাউন্টে টাকা জমা করুন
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
              অ্যাকাউন্ট নির্বাচন করুন
            </label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatMoney(acc.balance, currency)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                জমার পরিমাণ
              </label>
              <input
                type="text"
                inputMode="none"
                readOnly
                value={amountStr}
                onClick={() => setCalculatorOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setCalculatorOpen(true);
                  }
                }}
                placeholder="যেমন: 25000"
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E] cursor-pointer"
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              আয়ের উৎস / বিবরণ
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="যেমন: মাসিক বেতন, ব্যবসা, বোনাস"
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          {selectedAccount && validAmount > 0 && (
            <div className="px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 flex items-center justify-between">
              <span>জমার পর নতুন অ্যাকাউন্ট ব্যালেন্স:</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatMoney(selectedAccount.balance + validAmount, currency)}
              </span>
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
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'জমা হচ্ছে...' : 'টাকা জমা করুন'}
            </button>
          </div>
        </form>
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
