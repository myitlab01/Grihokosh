export type DefaultCategoryKey =
  | 'food'
  | 'housing'
  | 'utilities'
  | 'education'
  | 'health'
  | 'transport'
  | 'shopping'
  | 'others';

export type CategoryKey = DefaultCategoryKey | (string & {});

export type DefaultAccountType = 'bank' | 'cash' | 'mobile' | 'card';

export type AccountType = DefaultAccountType | (string & {});

export type AccountTypeIconKey = DefaultAccountType | 'wallet';

export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';

export type CategoryLimits = Record<DefaultCategoryKey, number>;

export interface UserWorkspace {
  ownerId: string;
  familyName: string;
  currency: CurrencyCode;
  seeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccountTypeItem {
  id: string;
  ownerId: string;
  typeKey: string;
  name: string;
  iconKey: AccountTypeIconKey;
  hidden?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Account {
  id: string;
  ownerId: string;
  name: string;
  accountType: DefaultAccountType;
  balance: number;
  initialBalance: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MonthlyBudget {
  id: string; // YYYY-MM
  ownerId: string;
  monthKey: string;
  totalLimit: number;
  categoryLimits: CategoryLimits;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BudgetItem {
  id: string; // `${monthKey}_${nodeId}`
  ownerId: string;
  monthKey: string;
  categoryKey: CategoryKey;
  nodeId: string;
  parentId: string;
  level: 1 | 2 | 3;
  name: string;
  limit: number;
  hidden?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Expense {
  id: string;
  ownerId: string;
  accountId: string;
  accountName: string;
  category: CategoryKey;
  categoryName?: string;
  subCategoryId?: string;
  subCategoryName?: string;
  subSubCategoryId?: string;
  subSubCategoryName?: string;
  amount: number;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  title: string;
  location: string;
  member: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Deposit {
  id: string;
  ownerId: string;
  accountId: string;
  accountName: string;
  amount: number;
  source: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  createdAt?: unknown;
}

// Validation constants synchronized with firebase-blueprint.json & firestore.rules
export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  MONTH_KEY_PATTERN: /^[0-9]{4}-(0[1-9]|1[0-2])$/,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  MAX_FAMILY_NAME_LENGTH: 80,
  MAX_ACCOUNT_NAME_LENGTH: 60,
  MAX_ACCOUNT_TYPE_NAME_LENGTH: 50,
  MAX_BUDGET_NOTES_LENGTH: 200,
  MAX_NODE_NAME_LENGTH: 60,
  MAX_EXPENSE_TITLE_LENGTH: 100,
  MAX_LOCATION_LENGTH: 80,
  MAX_MEMBER_LENGTH: 50,
  MAX_DEPOSIT_SOURCE_LENGTH: 80,
  MAX_MONETARY_AMOUNT: 10000000,
  MAX_BALANCE_AMOUNT: 100000000,
} as const;
