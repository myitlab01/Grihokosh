import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Info,
  LogIn,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { auth } from './firebase/config';
import {
  ensureWorkspace,
  LOCAL_GUEST_UID,
  subscribeAccounts,
  subscribeBudgetItems,
  subscribeBudgets,
  subscribeDeposits,
  subscribeExpenses,
  subscribeWorkspace,
} from './firebase/budgetService';
import type {
  Account,
  BudgetItem,
  CategoryKey,
  Deposit,
  Expense,
  MonthlyBudget,
  UserWorkspace,
} from './types/budget';
import {
  extractAccountTypeBindings,
  extractAccountTypesFromBudgetItems,
  formatMonthLabelBn,
  getCurrentMonthKey,
  getMonthOptions,
  shiftMonthKey,
} from './utils/formatters';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { HomeView } from './components/HomeView';
import { BudgetsView } from './components/BudgetsView';
import { AccountsView } from './components/AccountsView';
import { ExpensesView } from './components/ExpensesView';
import { SyncAndExportView } from './components/SyncAndExportView';
import { AddExpenseModal } from './components/AddExpenseModal';
import { AccountModal } from './components/AccountModal';
import { AccountTypesModal } from './components/AccountTypesModal';
import { AddDepositModal } from './components/AddDepositModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useAutoDriveSync } from './hooks/useAutoDriveSync';
import { clearDriveAccessToken } from './services/googleDriveAuthService';
import { clearDropboxInMemorySession } from './services/dropboxSyncService';
import { EmailVerificationCard } from './components/EmailPasswordAuthForm';

type NavTab = 'home' | 'budgets' | 'accounts' | 'expenses' | 'sync' | 'about';

function HomeNavIcon({
  active = false,
  className = 'w-5 h-5',
}: {
  active?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {active ? (
        <>
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 3.2L19.5 9.2V18.5A2 2 0 0 1 17.5 20.5H6.5A2 2 0 0 1 4.5 18.5V9.2L12 3.2ZM9.75 20.5V15.25A2.25 2.25 0 0 1 14.25 15.25V20.5H9.75Z"
            fill="currentColor"
          />
          <path
            d="M2.5 10.8L12 3.2L21.5 10.8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <path
            d="M12 3.2L19.5 9.2V18.5A2 2 0 0 1 17.5 20.5H6.5A2 2 0 0 1 4.5 18.5V9.2L12 3.2Z"
            fill="currentColor"
            fillOpacity="0.08"
          />
          <path
            d="M2.5 10.8L12 3.2L21.5 10.8"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M4.5 9.2V18.5A2 2 0 0 0 6.5 20.5H17.5A2 2 0 0 0 19.5 18.5V9.2"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9.75 20.5V15.25A2.25 2.25 0 0 1 14.25 15.25V20.5"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

function BudgetAppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [, setVerificationVersion] = useState(0);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  const [workspace, setWorkspace] = useState<UserWorkspace | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [budgets, setBudgets] = useState<MonthlyBudget[]>([]);
  const [budgetItems, setBudgetItems] = useState<BudgetItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [pendingSyncMap, setPendingSyncMap] = useState<Record<string, boolean>>({});

  const updatePendingSync = useCallback((key: string, pending: boolean) => {
    setPendingSyncMap((prev) => {
      if (Boolean(prev[key]) === pending) return prev;
      return { ...prev, [key]: pending };
    });
  }, []);

  const hasPendingWrites = useMemo(
    () => Object.values(pendingSyncMap).some(Boolean),
    [pendingSyncMap],
  );

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window === 'undefined') return 'home';
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (
      tab === 'budgets' ||
      tab === 'accounts' ||
      tab === 'expenses' ||
      tab === 'sync' ||
      tab === 'about'
    ) {
      return tab;
    }
    return 'home';
  });
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(getCurrentMonthKey());
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<CategoryKey | 'all'>('all');
  const [headerSearchQuery, setHeaderSearchQuery] = useState('');
  const [expenseSearchQuery, setExpenseSearchQuery] = useState('');
  const [expenseSearchAllMonths, setExpenseSearchAllMonths] = useState(false);
  const [focusSearchTrigger, setFocusSearchTrigger] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals
  const [expenseModalOpen, setExpenseModalOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('action') === 'add-expense';
  });
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [presetExpenseTarget, setPresetExpenseTarget] = useState<{
    category?: CategoryKey;
    subCategoryId?: string;
    subSubCategoryId?: string;
  } | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [accountTypesModalOpen, setAccountTypesModalOpen] = useState(false);
  const [lastAddedTypeKey, setLastAddedTypeKey] = useState<string | null>(null);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [depositAccountId, setDepositAccountId] = useState<string | undefined>(undefined);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const hasOpenLayer =
    authModalOpen ||
    accountTypesModalOpen ||
    accountModalOpen ||
    expenseModalOpen ||
    depositModalOpen ||
    mobileMenuOpen ||
    activeTab !== 'home';

  const sentinelPushedRef = useRef(false);
  const layerActionsRef = useRef({
    authModalOpen,
    accountTypesModalOpen,
    accountModalOpen,
    expenseModalOpen,
    depositModalOpen,
    mobileMenuOpen,
    activeTab,
  });
  layerActionsRef.current = {
    authModalOpen,
    accountTypesModalOpen,
    accountModalOpen,
    expenseModalOpen,
    depositModalOpen,
    mobileMenuOpen,
    activeTab,
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hasOpenLayer && !sentinelPushedRef.current) {
      window.history.pushState({ __gkBackTrap: true }, '', window.location.href);
      sentinelPushedRef.current = true;
    } else if (!hasOpenLayer && sentinelPushedRef.current) {
      sentinelPushedRef.current = false;
      if ((window.history.state as { __gkBackTrap?: boolean } | null)?.__gkBackTrap) {
        window.history.back();
      }
    }
  }, [hasOpenLayer]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      if (!sentinelPushedRef.current) return;
      sentinelPushedRef.current = false;
      const cur = layerActionsRef.current;
      if (cur.authModalOpen) {
        setAuthModalOpen(false);
      } else if (cur.accountTypesModalOpen) {
        setAccountTypesModalOpen(false);
      } else if (cur.accountModalOpen) {
        setAccountModalOpen(false);
        setEditingAccount(null);
      } else if (cur.expenseModalOpen) {
        setExpenseModalOpen(false);
        setEditingExpense(null);
        setPresetExpenseTarget(null);
      } else if (cur.depositModalOpen) {
        setDepositModalOpen(false);
        setDepositAccountId(undefined);
      } else if (cur.mobileMenuOpen) {
        setMobileMenuOpen(false);
      } else if (cur.activeTab !== 'home') {
        setActiveTab('home');
        setExpenseCategoryFilter('all');
        setExpenseSearchAllMonths(false);
        setExpenseSearchQuery('');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = CapApp.addListener('backButton', ({ canGoBack }) => {
      const cur = layerActionsRef.current;
      if (cur.authModalOpen) {
        setAuthModalOpen(false);
      } else if (cur.accountTypesModalOpen) {
        setAccountTypesModalOpen(false);
      } else if (cur.accountModalOpen) {
        setAccountModalOpen(false);
        setEditingAccount(null);
      } else if (cur.expenseModalOpen) {
        setExpenseModalOpen(false);
        setEditingExpense(null);
        setPresetExpenseTarget(null);
      } else if (cur.depositModalOpen) {
        setDepositModalOpen(false);
        setDepositAccountId(undefined);
      } else if (cur.mobileMenuOpen) {
        setMobileMenuOpen(false);
      } else if (cur.activeTab !== 'home') {
        setActiveTab('home');
        setExpenseCategoryFilter('all');
        setExpenseSearchAllMonths(false);
        setExpenseSearchQuery('');
      } else if (canGoBack) {
        window.history.back();
      } else {
        void CapApp.exitApp();
      }
    });
    return () => {
      void listenerPromise.then((h) => h.remove());
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setAuthModalOpen(false);
      } else {
        setPendingSyncMap({});
        clearDriveAccessToken();
        clearDropboxInMemorySession();
      }
    });
    return unsub;
  }, []);

  const needsEmailVerification = Boolean(user && !user.emailVerified);
  const uid = user && user.emailVerified ? user.uid : undefined;
  const activeUid = uid || LOCAL_GUEST_UID;
  const displayName = user?.displayName;

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    setDataLoading(true);
    setFirestoreError(null);

    void ensureWorkspace(activeUid, displayName).catch((err) => {
      if (active) setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    });

    const unsubWorkspace = subscribeWorkspace(
      activeUid,
      (ws) => {
        if (active) setWorkspace(ws);
      },
      (err) => {
        if (active) setFirestoreError(err);
      },
      (pending) => {
        if (active) updatePendingSync('workspace', pending);
      },
    );

    const unsubAccounts = subscribeAccounts(
      activeUid,
      (items) => {
        if (active) {
          setAccounts(items);
          setDataLoading(false);
        }
      },
      (err) => {
        if (active) setFirestoreError(err);
      },
      (pending) => {
        if (active) updatePendingSync('accounts', pending);
      },
    );

    const unsubBudgets = subscribeBudgets(
      activeUid,
      (items) => {
        if (active) setBudgets(items);
      },
      (err) => {
        if (active) setFirestoreError(err);
      },
      (pending) => {
        if (active) updatePendingSync('budgets', pending);
      },
    );

    const unsubBudgetItems = subscribeBudgetItems(
      activeUid,
      (items) => {
        if (active) setBudgetItems(items);
      },
      (err) => {
        if (active) setFirestoreError(err);
      },
      (pending) => {
        if (active) updatePendingSync('budgetItems', pending);
      },
    );

    const unsubExpenses = subscribeExpenses(
      activeUid,
      (items) => {
        if (active) setExpenses(items);
      },
      (err) => {
        if (active) setFirestoreError(err);
      },
      (pending) => {
        if (active) updatePendingSync('expenses', pending);
      },
    );

    const unsubDeposits = subscribeDeposits(
      activeUid,
      (items) => {
        if (active) setDeposits(items);
      },
      (err) => {
        if (active) setFirestoreError(err);
      },
      (pending) => {
        if (active) updatePendingSync('deposits', pending);
      },
    );

    const handleOnlineReconnect = () => {
      if (activeUid !== LOCAL_GUEST_UID) {
        void ensureWorkspace(activeUid, displayName).catch(() => undefined);
      }
    };
    window.addEventListener('online', handleOnlineReconnect);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnlineReconnect);
      unsubWorkspace();
      unsubAccounts();
      unsubBudgets();
      unsubBudgetItems();
      unsubExpenses();
      unsubDeposits();
    };
  }, [authReady, activeUid, displayName, updatePendingSync]);

  if (firestoreError) {
    throw firestoreError;
  }

  const accountTypes = useMemo(
    () => extractAccountTypesFromBudgetItems(budgetItems),
    [budgetItems],
  );

  const accountTypeBindings = useMemo(
    () => extractAccountTypeBindings(budgetItems),
    [budgetItems],
  );

  const monthOptions = useMemo(() => {
    const base = getMonthOptions(getCurrentMonthKey());
    const allKeys = new Set([...base, selectedMonthKey, ...budgets.map((b) => b.monthKey)]);
    return Array.from(allKeys).sort((a, b) => b.localeCompare(a));
  }, [selectedMonthKey, budgets]);

  const autoSync = useAutoDriveSync({
    uid: activeUid,
    dataLoading,
    workspace,
    accounts,
    budgets,
    budgetItems,
    expenses,
    deposits,
  });

  const isHomeTab = activeTab === 'home';
  const hasModalOrDrawerOpen =
    authModalOpen ||
    accountTypesModalOpen ||
    accountModalOpen ||
    expenseModalOpen ||
    depositModalOpen ||
    mobileMenuOpen;
  const isDashboardLocked = isHomeTab && !hasModalOrDrawerOpen;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    if (isDashboardLocked) {
      html.style.overflow = 'hidden';
      html.style.overscrollBehavior = 'none';
      body.style.overflow = 'hidden';
      body.style.overscrollBehavior = 'none';
      body.style.touchAction = 'none';
    } else {
      html.style.overflow = '';
      html.style.overscrollBehavior = '';
      body.style.overflow = '';
      body.style.overscrollBehavior = '';
      body.style.touchAction = '';
    }
    return () => {
      html.style.overflow = '';
      html.style.overscrollBehavior = '';
      body.style.overflow = '';
      body.style.overscrollBehavior = '';
      body.style.touchAction = '';
    };
  }, [isDashboardLocked]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-sm text-slate-600">লোড হচ্ছে...</div>
      </div>
    );
  }

  if (authModalOpen && !user) {
    return <AuthGate onContinueWithoutLogin={() => setAuthModalOpen(false)} />;
  }

  const currency = workspace?.currency || 'BDT';

  const navItems: { id: NavTab; label: string; shortLabel: string; icon: typeof CalendarRange }[] = [
    { id: 'home', label: 'ড্যাশবোর্ড', shortLabel: 'হোম', icon: CalendarRange },
    { id: 'budgets', label: 'মাসিক বাজেট', shortLabel: 'বাজেট', icon: CalendarRange },
    { id: 'accounts', label: 'অ্যাকাউন্ট ও জমা', shortLabel: 'অ্যাকাউন্ট', icon: Wallet },
    { id: 'expenses', label: 'দৈনিক খরচ', shortLabel: 'খরচ', icon: ReceiptText },
    { id: 'sync', label: 'ডাটা সিঙ্ক', shortLabel: 'সিঙ্ক', icon: Cloud },
    { id: 'about', label: 'অ্যাবাউট', shortLabel: 'অ্যাবাউট', icon: Info },
  ];

  const sidebarItems = navItems.filter(
    (item) => item.id === 'home' || item.id === 'sync' || item.id === 'about',
  );
  const mobileDrawerItems = sidebarItems.filter((item) => item.id !== 'sync');

  const handleNavigate = (tab: NavTab, categoryFilter?: CategoryKey) => {
    setActiveTab(tab);
    setExpenseCategoryFilter(categoryFilter || 'all');
    if (tab !== 'expenses') {
      setExpenseSearchAllMonths(false);
      setExpenseSearchQuery('');
    }
    setMobileMenuOpen(false);
  };

  const handleOpenDatabaseSearch = (queryText = '') => {
    setActiveTab('expenses');
    setExpenseCategoryFilter('all');
    setExpenseSearchAllMonths(true);
    setExpenseSearchQuery(queryText);
    setFocusSearchTrigger((c) => c + 1);
    setMobileMenuOpen(false);
  };

  const handleOpenAddExpense = (preset?: {
    category?: CategoryKey;
    subCategoryId?: string;
    subSubCategoryId?: string;
  }) => {
    setEditingExpense(null);
    setPresetExpenseTarget(preset || null);
    setExpenseModalOpen(true);
  };

  const handleEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setPresetExpenseTarget(null);
    setExpenseModalOpen(true);
  };

  const handleOpenNewAccount = () => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  };

  const handleEditAccount = (acc: Account) => {
    setEditingAccount(acc);
    setAccountModalOpen(true);
  };

  const handleOpenDeposit = (accountId?: string) => {
    setDepositAccountId(accountId);
    setDepositModalOpen(true);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const pageTitleMap: Record<NavTab, string> = {
    home: 'পারিবারিক বাজেট ড্যাশবোর্ড',
    budgets: 'মাসিক বাজেট পরিকল্পনা',
    accounts: 'অ্যাকাউন্ট ও তহবিল',
    expenses: 'দৈনিক খরচের খাতা',
    sync: 'ক্লাউড সিঙ্ক ও ফাইল',
    about: 'অ্যাবাউট',
  };

  const monthSwitcherControl = (
    <div className="inline-flex items-center bg-slate-100 rounded-md sm:rounded-lg sm:p-0.5">
      <button
        type="button"
        onClick={() => setSelectedMonthKey((m) => shiftMonthKey(m, -1))}
        className="p-1 sm:p-1.5 text-slate-600 hover:text-slate-900 rounded-md transition-colors cursor-pointer"
        aria-label="আগের মাস"
      >
        <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
      </button>
      <select
        value={selectedMonthKey}
        onChange={(e) => setSelectedMonthKey(e.target.value)}
        aria-label="মাস নির্বাচন করুন"
        className="bg-transparent text-[11px] sm:text-sm font-semibold text-slate-800 px-1 sm:px-1.5 py-0.5 sm:py-1 leading-tight focus:outline-none cursor-pointer"
      >
        {monthOptions.map((mk) => (
          <option key={mk} value={mk}>
            {formatMonthLabelBn(mk)}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => setSelectedMonthKey((m) => shiftMonthKey(m, 1))}
        className="p-1 sm:p-1.5 text-slate-600 hover:text-slate-900 rounded-md transition-colors cursor-pointer"
        aria-label="পরের মাস"
      >
        <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
      </button>
    </div>
  );

  return (
    <div
      className={`bg-white text-slate-900 flex ${
        isHomeTab
          ? `h-[100dvh] overflow-hidden overscroll-none ${isDashboardLocked ? 'touch-none' : ''}`
          : 'min-h-screen min-h-[100dvh]'
      }`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="px-6 py-5 border-b border-slate-200">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-tight text-slate-900 cursor-pointer whitespace-nowrap"
          >
            <img
              src="/assets/aistudio/icon_512X512__4ec549e0.png"
              alt="গৃহকোষ লোগো"
              className="w-8 h-8 object-contain shrink-0"
            />
            <span>গৃহকোষ</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0F766E]/10 text-[#0F766E] font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.id === 'home' ? (
                  <HomeNavIcon active={active} className="w-[18px] h-[18px] shrink-0" />
                ) : (
                  <Icon className="w-4 h-4 shrink-0" />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="px-1">
            <div className="text-sm font-semibold text-slate-900 truncate">
              {workspace?.familyName || user?.displayName || 'আমার পরিবার'}
            </div>
            <div className="text-xs text-slate-500 truncate">
              {user ? user.email : 'লোকাল মোড (লগইন ঐচ্ছিক)'}
            </div>
          </div>
          <PWAInstallButton variant="sidebar" />
          {user ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              লগ-আউট করুন
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              লগইন / ক্লাউড সিঙ্ক
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col z-10 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <img
                  src="/assets/aistudio/icon_512X512__4ec549e0.png"
                  alt="গৃহকোষ লোগো"
                  className="w-7 h-7 object-contain shrink-0"
                />
                <span className="font-display text-xl font-bold text-slate-900">গৃহকোষ</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="মেনু বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {mobileDrawerItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#0F766E]/10 text-[#0F766E] font-semibold'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {item.id === 'home' ? (
                      <HomeNavIcon active={active} className="w-[18px] h-[18px] shrink-0" />
                    ) : (
                      <Icon className="w-4 h-4 shrink-0" />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-800 truncate">
                {workspace?.familyName || user?.displayName || 'আমার পরিবার'}
              </div>
              <div className="text-xs text-slate-500 truncate">
                {user ? user.email : 'লোকাল মোড (লগইন ঐচ্ছিক)'}
              </div>
              <PWAInstallButton variant="sidebar" />
              {user ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  লগ-আউট করুন
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  লগইন / ক্লাউড সিঙ্ক
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 lg:pl-64 flex flex-col min-w-0 ${
          isHomeTab ? 'h-full overflow-hidden' : ''
        }`}
      >
        {/* Top Workspace Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 pt-[env(safe-area-inset-top)]">
          <div className="px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
                aria-label="মেনু খুলুন"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-sm sm:text-lg font-bold text-slate-900 truncate">
                {pageTitleMap[activeTab]}
              </h1>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {/* Global Full-Database Expense Search */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleOpenDatabaseSearch(headerSearchQuery);
                }}
                className="hidden md:flex items-center relative w-52 xl:w-64"
              >
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={headerSearchQuery}
                  onChange={(e) => setHeaderSearchQuery(e.target.value)}
                  placeholder="সকল খরচ খুঁজুন..."
                  aria-label="সম্পূর্ণ খরচের ডাটাবেজে খুঁজুন"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-100 border border-transparent rounded-lg focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-[#0F766E]"
                />
              </form>

              <button
                type="button"
                onClick={() => handleOpenDatabaseSearch('')}
                className="md:hidden p-2 text-slate-600 hover:text-[#0F766E] hover:bg-slate-100 rounded-lg cursor-pointer"
                aria-label="সম্পূর্ণ খরচের ডাটাবেজে খুঁজুন"
                title="সম্পূর্ণ ডাটাবেজে খুঁজুন"
              >
                <Search className="w-4 h-4" />
              </button>

              <div className="lg:hidden">
                <PWAInstallButton variant="header" />
              </div>

              {/* Desktop / Tablet Month Switcher */}
              <div className="hidden sm:block">{monthSwitcherControl}</div>

              <button
                type="button"
                onClick={() => handleOpenAddExpense()}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">নতুন খরচ যোগ করুন</span>
                <span className="sm:hidden">খরচ</span>
              </button>
            </div>
          </div>

          {/* Mobile Compact Month Bar (< sm) */}
          <div className="sm:hidden px-3 py-1 border-t border-slate-100 bg-white flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">নির্বাচিত মাস:</span>
            {monthSwitcherControl}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main
          className={`flex-1 max-w-[1320px] w-full mx-auto px-3 sm:px-6 lg:px-8 ${
            isHomeTab
              ? `overflow-hidden overscroll-none py-3 sm:py-5 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-6 ${
                  isDashboardLocked ? 'touch-none' : ''
                }`
              : 'py-4 sm:py-6 pb-24 lg:pb-8'
          }`}
        >
          {dataLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-4 gap-1.5 sm:gap-3 lg:gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-20 sm:h-24 bg-white border border-slate-200 rounded-lg sm:rounded-xl animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {needsEmailVerification && user && activeTab !== 'sync' && (
                <div className="mb-4">
                  <EmailVerificationCard
                    email={user.email}
                    onVerified={() => {
                      setUser(auth.currentUser);
                      setVerificationVersion((v) => v + 1);
                    }}
                    onSignOut={() => void handleSignOut()}
                  />
                </div>
              )}

              {activeTab === 'home' && (
                <HomeView
                  uid={activeUid}
                  workspace={workspace}
                  selectedMonthKey={selectedMonthKey}
                  accounts={accounts}
                  budgets={budgets}
                  budgetItems={budgetItems}
                  expenses={expenses}
                  currency={currency}
                  onAddAccount={handleOpenNewAccount}
                  onNavigate={handleNavigate}
                />
              )}

              {activeTab === 'budgets' && (
                <BudgetsView
                  uid={activeUid}
                  selectedMonthKey={selectedMonthKey}
                  onSelectMonth={setSelectedMonthKey}
                  budgets={budgets}
                  budgetItems={budgetItems}
                  expenses={expenses}
                  currency={currency}
                />
              )}

              {activeTab === 'accounts' && (
                <AccountsView
                  uid={activeUid}
                  accounts={accounts}
                  accountTypes={accountTypes}
                  accountTypeBindings={accountTypeBindings}
                  expenses={expenses}
                  deposits={deposits}
                  selectedMonthKey={selectedMonthKey}
                  currency={currency}
                  onOpenNewAccount={handleOpenNewAccount}
                  onEditAccount={handleEditAccount}
                  onOpenDeposit={handleOpenDeposit}
                  onOpenManageTypes={() => setAccountTypesModalOpen(true)}
                />
              )}

              {activeTab === 'expenses' && (
                <ExpensesView
                  key={`${selectedMonthKey}-${expenseCategoryFilter}`}
                  uid={activeUid}
                  selectedMonthKey={selectedMonthKey}
                  expenses={expenses}
                  accounts={accounts}
                  budgetItems={budgetItems}
                  currency={currency}
                  initialCategoryFilter={expenseCategoryFilter}
                  initialSearchQuery={expenseSearchQuery}
                  initialSearchAllMonths={expenseSearchAllMonths}
                  focusSearchTrigger={focusSearchTrigger}
                  onAddExpense={() => handleOpenAddExpense()}
                  onEditExpense={handleEditExpense}
                />
              )}

              {activeTab === 'sync' && (
                <SyncAndExportView
                  uid={activeUid}
                  user={user}
                  hasPendingWrites={hasPendingWrites}
                  workspace={workspace}
                  accounts={accounts}
                  budgets={budgets}
                  budgetItems={budgetItems}
                  expenses={expenses}
                  deposits={deposits}
                  autoSync={autoSync}
                  onVerifiedRefresh={() => {
                    setUser(auth.currentUser);
                    setVerificationVersion((v) => v + 1);
                  }}
                />
              )}

              {activeTab === 'about' && (
                <section className="max-w-2xl mx-auto">
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
                    <div className="flex items-center gap-3">
                      <img
                        src="/assets/aistudio/icon_512X512__4ec549e0.png"
                        alt="গৃহকোষ অ্যাপ আইকন"
                        className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 p-1 object-contain shrink-0"
                      />
                      <div>
                        <div className="flex items-baseline gap-2.5">
                          <h2 className="font-display text-xl font-bold text-slate-900">গৃহকোষ</h2>
                          <span className="text-xs font-mono font-semibold text-[#0F766E]">
                            Version 1.0
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-500">
                          পারিবারিক বাজেট ও দৈনিক খরচের সমন্বিত হিসাব
                        </p>
                      </div>
                    </div>

                    <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl">
                      <p className="text-sm sm:text-base font-semibold text-slate-800 leading-relaxed">
                        This &quot;গৃহকোষ&quot; app is designed by
                        <br />
                        ANUPAM HALDER
                        <br />
                        Keshabpur, Jashore, Bangladesh.
                      </p>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="মোবাইল ন্যাভিগেশন"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14">
          {navItems
            .filter((item) => item.id !== 'about')
            .map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    active ? 'text-[#0F766E] font-semibold' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.id === 'home' ? (
                    <HomeNavIcon active={active} className="w-5 h-5 shrink-0 transition-transform duration-150" />
                  ) : (
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                  )}
                  <span className="truncate max-w-full px-1">{item.shortLabel}</span>
                </button>
              );
            })}
        </div>
      </nav>

      {/* Modals */}
      <AddExpenseModal
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
          setPresetExpenseTarget(null);
        }}
        uid={activeUid}
        accounts={accounts}
        budgetItems={budgetItems}
        currency={currency}
        defaultMonthKey={selectedMonthKey}
        editingExpense={editingExpense}
        presetTarget={presetExpenseTarget}
        onOpenAddAccount={handleOpenNewAccount}
      />

      <AccountModal
        isOpen={accountModalOpen}
        onClose={() => {
          setAccountModalOpen(false);
          setEditingAccount(null);
        }}
        uid={activeUid}
        currency={currency}
        accountTypes={accountTypes}
        accountTypeBindings={accountTypeBindings}
        editingAccount={editingAccount}
        lastAddedTypeKey={lastAddedTypeKey}
        onClearLastAddedType={() => setLastAddedTypeKey(null)}
        onOpenManageTypes={() => setAccountTypesModalOpen(true)}
      />

      <AccountTypesModal
        isOpen={accountTypesModalOpen}
        onClose={() => setAccountTypesModalOpen(false)}
        uid={activeUid}
        accountTypes={accountTypes}
        accountTypeBindings={accountTypeBindings}
        accounts={accounts}
        onTypeAdded={(newTypeKey) => setLastAddedTypeKey(newTypeKey)}
      />

      <AddDepositModal
        isOpen={depositModalOpen}
        onClose={() => {
          setDepositModalOpen(false);
          setDepositAccountId(undefined);
        }}
        uid={activeUid}
        accounts={accounts}
        currency={currency}
        preselectedAccountId={depositAccountId}
      />

      <OfflineIndicator hasPendingWrites={hasPendingWrites} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BudgetAppShell />
    </ErrorBoundary>
  );
}
