import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  CreditCard,
  Plus,
  RotateCcw,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  VALIDATION_LIMITS,
  type Account,
  type AccountTypeIconKey,
  type AccountTypeItem,
} from '../types/budget';
import {
  ACCOUNT_TYPE_ICON_OPTIONS,
  buildAccountTypeList,
  toBnDigits,
  type AccountTypeOption,
} from '../utils/formatters';
import {
  addAccountType,
  deleteOrHideAccountType,
  restoreDefaultAccountTypes,
} from '../firebase/budgetService';

interface AccountTypesModalProps {
  isOpen: boolean;
  onClose: () => void;
  uid: string;
  accountTypes: AccountTypeItem[];
  accountTypeBindings: Map<string, { typeKey: string; name: string }>;
  accounts: Account[];
  onTypeAdded?: (newTypeKey: string) => void;
}

export function AccountTypeIconGlyph({
  iconKey,
  className = 'w-4 h-4 text-[#0F766E]',
}: {
  iconKey: AccountTypeIconKey;
  className?: string;
}) {
  if (iconKey === 'bank') return <Building2 className={className} />;
  if (iconKey === 'mobile') return <Smartphone className={className} />;
  if (iconKey === 'card') return <CreditCard className={className} />;
  if (iconKey === 'wallet') return <Wallet className={className} />;
  return <Banknote className={className} />;
}

export function AccountTypesModal({
  isOpen,
  onClose,
  uid,
  accountTypes,
  accountTypeBindings,
  accounts,
  onTypeAdded,
}: AccountTypesModalProps) {
  const [name, setName] = useState('');
  const [iconKey, setIconKey] = useState<AccountTypeIconKey>('wallet');
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { activeTypes, hasHiddenDefaults } = useMemo(
    () => buildAccountTypeList(accountTypes),
    [accountTypes],
  );

  const accountCountByType = useMemo(() => {
    const map: Record<string, number> = {};
    for (const acc of accounts) {
      const effectiveKey = accountTypeBindings.get(acc.id)?.typeKey || acc.accountType;
      map[effectiveKey] = (map[effectiveKey] || 0) + 1;
    }
    return map;
  }, [accounts, accountTypeBindings]);

  if (!isOpen) return null;

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim().slice(0, VALIDATION_LIMITS.MAX_ACCOUNT_TYPE_NAME_LENGTH);
    if (!trimmed) {
      setError('অ্যাকাউন্টের ধরনের নাম লিখুন।');
      return;
    }
    const duplicate = activeTypes.some(
      (t) => t.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setError('এই নামে একটি অ্যাকাউন্টের ধরন ইতিমধ্যে রয়েছে।');
      return;
    }

    setSaving(true);
    try {
      const newKey = await addAccountType(uid, trimmed, iconKey);
      setName('');
      setIconKey('wallet');
      onTypeAdded?.(newKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'নতুন ধরন যোগ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (opt: AccountTypeOption) => {
    setError(null);
    setBusyKey(opt.key);
    try {
      await deleteOrHideAccountType(uid, {
        typeKey: opt.key,
        name: opt.name,
        iconKey: opt.iconKey,
        isCustom: opt.isCustom,
        savedItemId: opt.savedItemId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অ্যাকাউন্টের ধরন মুছে ফেলা যায়নি।');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestoreDefaults = async () => {
    setError(null);
    setBusyKey('restore');
    try {
      await restoreDefaultAccountTypes(uid, accountTypes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পূর্বনির্ধারিত ধরন ফিরিয়ে আনা যায়নি।');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-types-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="account-types-modal-title" className="text-base sm:text-lg font-bold text-slate-900">
              অ্যাকাউন্টের ধরন ব্যবস্থাপনা
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              নতুন অ্যাকাউন্টের ধরন যোগ করুন অথবা অপ্রয়োজনীয় ধরন মুছে ফেলুন
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Add New Account Type Form */}
          <form
            onSubmit={handleAdd}
            className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <label
              htmlFor="new-account-type-name"
              className="block text-xs font-semibold text-slate-800"
            >
              নতুন অ্যাকাউন্টের ধরন যোগ করুন
            </label>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="new-account-type-name"
                type="text"
                required
                maxLength={VALIDATION_LIMITS.MAX_ACCOUNT_TYPE_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="যেমন: সঞ্চয়ী / ডিপিএস / পারিবারিক ফান্ড"
                className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                {saving ? 'যোগ হচ্ছে...' : 'যোগ করুন'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-medium text-slate-500 mr-1">আইকন:</span>
              {ACCOUNT_TYPE_ICON_OPTIONS.map((opt) => {
                const selected = iconKey === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setIconKey(opt.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#CCFBF1]/70 border-[#0F766E] text-[#0F766E]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <AccountTypeIconGlyph
                      iconKey={opt.key}
                      className={`w-3.5 h-3.5 ${selected ? 'text-[#0F766E]' : 'text-slate-500'}`}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </form>

          {/* Active Account Types List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-700">
                সক্রিয় ধরনসমূহ ({toBnDigits(activeTypes.length)}টি)
              </h3>
              {hasHiddenDefaults && (
                <button
                  type="button"
                  disabled={busyKey === 'restore'}
                  onClick={() => void handleRestoreDefaults()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" />
                  পূর্বনির্ধারিত ধরন ফিরিয়ে আনুন
                </button>
              )}
            </div>

            {activeTypes.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
                কোনো সক্রিয় অ্যাকাউন্টের ধরন নেই। উপরের ফর্ম থেকে নতুন ধরন যোগ করুন।
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {activeTypes.map((opt) => {
                  const usedCount = accountCountByType[opt.key] || 0;
                  return (
                    <div
                      key={opt.key}
                      className="px-4 py-3 bg-white flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#CCFBF1]/60 flex items-center justify-center shrink-0">
                          <AccountTypeIconGlyph iconKey={opt.iconKey} className="w-4 h-4 text-[#0F766E]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {opt.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {usedCount > 0
                              ? `${toBnDigits(usedCount)}টি অ্যাকাউন্টে ব্যবহৃত`
                              : 'এখনো কোনো অ্যাকাউন্টে ব্যবহৃত হয়নি'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyKey === opt.key}
                        onClick={() => void handleDelete(opt)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                        aria-label={`${opt.name} ধরন মুছুন`}
                        title={`${opt.name} মুছুন`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>মুছুন</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            সম্পন্ন
          </button>
        </div>
      </div>
    </div>
  );
}
