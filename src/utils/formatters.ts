import type {
  AccountType,
  AccountTypeIconKey,
  AccountTypeItem,
  CategoryKey,
  CategoryLimits,
  CurrencyCode,
  DefaultAccountType,
} from '../types/budget';

export interface CategoryMeta {
  key: CategoryKey;
  label: string;
  shortLabel: string;
  color: string;
  bgSoft: string;
  textColor: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    key: 'food',
    label: 'খাবার ও বাজার',
    shortLabel: 'বাজার',
    color: '#0F766E',
    bgSoft: '#CCFBF1',
    textColor: '#115E59',
  },
  {
    key: 'housing',
    label: 'বাসা ভাড়া ও রক্ষণাবেক্ষণ',
    shortLabel: 'বাসা',
    color: '#1D4ED8',
    bgSoft: '#DBEAFE',
    textColor: '#1E40AF',
  },
  {
    key: 'utilities',
    label: 'বিদ্যুৎ, গ্যাস ও ইন্টারনেট',
    shortLabel: 'বিল',
    color: '#0369A1',
    bgSoft: '#E0F2FE',
    textColor: '#075985',
  },
  {
    key: 'education',
    label: 'শিক্ষা ও পড়াশোনা',
    shortLabel: 'শিক্ষা',
    color: '#4338CA',
    bgSoft: '#E0E7FF',
    textColor: '#3730A3',
  },
  {
    key: 'health',
    label: 'চিকিৎসা ও ওষুধ',
    shortLabel: 'চিকিৎসা',
    color: '#BE123C',
    bgSoft: '#FFE4E6',
    textColor: '#9F1239',
  },
  {
    key: 'transport',
    label: 'যাতায়াত ও জ্বালানি',
    shortLabel: 'যাতায়াত',
    color: '#B45309',
    bgSoft: '#FEF3C7',
    textColor: '#92400E',
  },
  {
    key: 'shopping',
    label: 'পোশাক ও কেনাকাটা',
    shortLabel: 'কেনাকাটা',
    color: '#6D28D9',
    bgSoft: '#EDE9FE',
    textColor: '#5B21B6',
  },
  {
    key: 'others',
    label: 'অতিথি ও অন্যান্য',
    shortLabel: 'অন্যান্য',
    color: '#475569',
    bgSoft: '#F1F5F9',
    textColor: '#334155',
  },
];

export const CATEGORY_MAP: Record<string, CategoryMeta> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<string, CategoryMeta>,
);

const CUSTOM_CATEGORY_COLORS = [
  '#0F766E',
  '#0369A1',
  '#4338CA',
  '#B45309',
  '#BE123C',
  '#6D28D9',
];

export function getCategoryMeta(key: CategoryKey, customName?: string): CategoryMeta {
  const builtIn = CATEGORY_MAP[key];
  if (builtIn) {
    const trimmed = customName?.trim();
    if (trimmed && trimmed !== builtIn.label) {
      return {
        ...builtIn,
        label: trimmed,
        shortLabel: trimmed,
      };
    }
    return builtIn;
  }
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) % CUSTOM_CATEGORY_COLORS.length;
  }
  const color = CUSTOM_CATEGORY_COLORS[Math.abs(hash)] || '#0F766E';
  const label = customName?.trim() || 'কাস্টম খাত';
  return {
    key,
    label,
    shortLabel: label,
    color,
    bgSoft: '#F1F5F9',
    textColor: '#334155',
  };
}

export const DEFAULT_CATEGORY_LIMITS: CategoryLimits = {
  food: 15000,
  housing: 18000,
  utilities: 4500,
  education: 6000,
  health: 3000,
  transport: 3500,
  shopping: 3000,
  others: 2000,
};

export const EMPTY_CATEGORY_LIMITS: CategoryLimits = {
  food: 0,
  housing: 0,
  utilities: 0,
  education: 0,
  health: 0,
  transport: 0,
  shopping: 0,
  others: 0,
};

export const ACCOUNT_TYPE_LABELS: Record<DefaultAccountType, string> = {
  bank: 'ব্যাংক অ্যাকাউন্ট',
  cash: 'নগদ / ক্যাশ',
  mobile: 'মোবাইল ওয়ালেট (বিকাশ/নগদ)',
  card: 'ডেবিট / ক্রেডিট কার্ড',
};

export interface AccountTypeOption {
  key: AccountType;
  name: string;
  iconKey: AccountTypeIconKey;
  isCustom: boolean;
  savedItemId?: string;
}

export const DEFAULT_ACCOUNT_TYPES: {
  key: DefaultAccountType;
  name: string;
  iconKey: AccountTypeIconKey;
}[] = [
  { key: 'bank', name: ACCOUNT_TYPE_LABELS.bank, iconKey: 'bank' },
  { key: 'cash', name: ACCOUNT_TYPE_LABELS.cash, iconKey: 'cash' },
  { key: 'mobile', name: ACCOUNT_TYPE_LABELS.mobile, iconKey: 'mobile' },
  { key: 'card', name: ACCOUNT_TYPE_LABELS.card, iconKey: 'card' },
];

export const ACCOUNT_TYPE_ICON_OPTIONS: { key: AccountTypeIconKey; label: string }[] = [
  { key: 'bank', label: 'ব্যাংক' },
  { key: 'cash', label: 'ক্যাশ' },
  { key: 'mobile', label: 'মোবাইল' },
  { key: 'card', label: 'কার্ড' },
  { key: 'wallet', label: 'ওয়ালেট / অন্যান্য' },
];

export function buildAccountTypeList(accountTypes: AccountTypeItem[]): {
  activeTypes: AccountTypeOption[];
  hasHiddenDefaults: boolean;
} {
  const byKey = new Map<string, AccountTypeItem>();
  for (const item of accountTypes) {
    byKey.set(item.typeKey || item.id, item);
  }

  let hasHiddenDefaults = false;
  const activeDefaults: AccountTypeOption[] = [];
  for (const def of DEFAULT_ACCOUNT_TYPES) {
    const saved = byKey.get(def.key);
    if (saved?.hidden) {
      hasHiddenDefaults = true;
      continue;
    }
    activeDefaults.push({
      key: def.key,
      name: saved?.name?.trim() || def.name,
      iconKey: saved?.iconKey || def.iconKey,
      isCustom: false,
      savedItemId: saved?.id,
    });
  }

  const defaultKeys = new Set<string>(DEFAULT_ACCOUNT_TYPES.map((d) => d.key));
  const customTypes: AccountTypeOption[] = accountTypes
    .filter((item) => !item.hidden && !defaultKeys.has(item.typeKey || item.id))
    .map((item) => ({
      key: item.typeKey || item.id,
      name: item.name,
      iconKey: item.iconKey || 'wallet',
      isCustom: true,
      savedItemId: item.id,
    }));

  return {
    activeTypes: [...activeDefaults, ...customTypes],
    hasHiddenDefaults,
  };
}

export const ACCOUNT_TYPES_SENTINEL_MONTH = '1970-01';
export const ACCOUNT_TYPES_CATEGORY_KEY = 'account_types';
export const ACCOUNT_TYPE_MAP_SENTINEL_MONTH = '1970-02';
export const ACCOUNT_TYPE_MAP_CATEGORY_KEY = 'account_type_map';

export function toBaseAccountType(iconKey: AccountTypeIconKey): DefaultAccountType {
  if (iconKey === 'bank' || iconKey === 'cash' || iconKey === 'mobile' || iconKey === 'card') {
    return iconKey;
  }
  return 'cash';
}

export function extractAccountTypesFromBudgetItems(
  budgetItems: {
    id: string;
    ownerId: string;
    monthKey: string;
    categoryKey: string;
    nodeId: string;
    parentId: string;
    name: string;
    hidden?: boolean;
  }[],
): AccountTypeItem[] {
  return budgetItems
    .filter(
      (i) =>
        i.monthKey === ACCOUNT_TYPES_SENTINEL_MONTH &&
        i.categoryKey === ACCOUNT_TYPES_CATEGORY_KEY,
    )
    .map((i) => ({
      id: i.id,
      ownerId: i.ownerId,
      typeKey: i.nodeId,
      name: i.name,
      iconKey: (['bank', 'cash', 'mobile', 'card', 'wallet'].includes(i.parentId)
        ? i.parentId
        : 'wallet') as AccountTypeIconKey,
      hidden: Boolean(i.hidden),
    }));
}

export function extractAccountTypeBindings(
  budgetItems: {
    monthKey: string;
    categoryKey: string;
    nodeId: string;
    parentId: string;
    name: string;
    hidden?: boolean;
  }[],
): Map<string, { typeKey: string; name: string }> {
  const map = new Map<string, { typeKey: string; name: string }>();
  for (const item of budgetItems) {
    if (
      item.monthKey === ACCOUNT_TYPE_MAP_SENTINEL_MONTH &&
      item.categoryKey === ACCOUNT_TYPE_MAP_CATEGORY_KEY &&
      !item.hidden
    ) {
      map.set(item.nodeId, { typeKey: item.parentId, name: item.name });
    }
  }
  return map;
}

export function resolveAccountTypeDisplay(
  accountType: AccountType,
  accountTypes: AccountTypeItem[],
  fallbackName?: string,
): { name: string; iconKey: AccountTypeIconKey } {
  const saved = accountTypes.find((t) => (t.typeKey || t.id) === accountType);
  if (saved && !saved.hidden) {
    return {
      name: saved.name,
      iconKey: saved.iconKey || 'wallet',
    };
  }
  const def = DEFAULT_ACCOUNT_TYPES.find((d) => d.key === accountType);
  if (def) {
    return {
      name: fallbackName?.trim() || def.name,
      iconKey: def.iconKey,
    };
  }
  return {
    name: fallbackName?.trim() || 'কাস্টম ধরন',
    iconKey: saved?.iconKey || 'wallet',
  };
}

export const FAMILY_MEMBERS = ['পরিবার (যৌথ)', 'বাবা', 'মা', 'সন্তান', 'অন্যান্য'];

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

export function toEnDigits(value: string): string {
  return value.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  BDT: '৳',
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
};

export function formatMoney(amount: number, currency: CurrencyCode = 'BDT'): string {
  const symbol = CURRENCY_SYMBOLS[currency] || '৳';
  const safe = Number.isFinite(amount) ? amount : 0;
  const absVal = Math.abs(safe);
  const hasFraction = Math.round(absVal * 100) % 100 !== 0;
  const formatted = absVal.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const sign = safe < 0 ? '-' : '';
  return `${sign}${symbol}${toBnDigits(formatted)}`;
}

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export const BN_WEEKDAYS_SHORT = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabelBn(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Number(mStr) - 1;
  const mName = BN_MONTHS[mIdx] || mStr;
  return `${mName} ${toBnDigits(yStr)}`;
}

export function formatDateBn(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const mName = BN_MONTHS[Number(m) - 1] || m;
  return `${toBnDigits(Number(d))} ${mName}, ${toBnDigits(y)}`;
}

export function formatShortDateBn(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [, m, d] = parts;
  const mName = BN_MONTHS[Number(m) - 1] || m;
  return `${toBnDigits(Number(d))} ${mName}`;
}

export interface CalendarCell {
  dateStr: string | null;
  dayNum: number | null;
}

export function getDaysInMonthGrid(monthKey: string): CalendarCell[] {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const firstDay = new Date(year, monthIdx, 1).getDay(); // 0 (Sun) - 6 (Sat)
  const totalDays = new Date(year, monthIdx + 1, 0).getDate();

  const cells: CalendarCell[] = [];
  for (let i = 0; i < firstDay; i += 1) {
    cells.push({ dateStr: null, dayNum: null });
  }
  for (let d = 1; d <= totalDays; d += 1) {
    const dayStr = String(d).padStart(2, '0');
    cells.push({
      dateStr: `${monthKey}-${dayStr}`,
      dayNum: d,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateStr: null, dayNum: null });
  }
  return cells;
}

export function getMonthOptions(centerMonthKey: string): string[] {
  const list: string[] = [];
  for (let i = -6; i <= 6; i += 1) {
    list.push(shiftMonthKey(centerMonthKey, i));
  }
  return list;
}
