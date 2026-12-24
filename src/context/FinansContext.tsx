import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Account,
  BLUEPRINT_LIMITS,
  BudgetScope,
  CardPayment,
  Category,
  CategoryType,
  CollectionDirection,
  CollectionEntry,
  ComputedCardMetrics,
  ComputedPersonMetrics,
  CreditCard,
  Expense,
  InstallmentPlan,
  LedgerDisplayItem,
  MonthlyBudgetSettings,
  PageId,
  PayInstallmentOptions,
  PaymentMethod,
  PeriodPreset,
  Person,
  ProcessRecurringOptions,
  RecurringItem,
  ShoppingItem,
  Transaction,
  UpcomingPaymentItem,
} from '../types/finance';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  addMonths,
  addMonthsToDate,
  advanceRecurringDate,
  daysBetweenToday,
  formatMonthLabel,
  formatTRY,
  generateDocId,
  getCurrentMonthKey,
  getExpenseInstallmentSlices,
  getNextDayOccurrence,
  getPersonExpenseSlices,
  getSignedExpenseAmount,
  getTodayDateStr,
  isDateInPeriod,
  isMonthInPeriod,
} from '../lib/format';
import { BackupBundle } from '../lib/excel';

export interface ToastMessage {
  id: string;
  text: string;
  variant: 'success' | 'error' | 'info';
}

export const STARTER_CATEGORIES: { name: string; type: CategoryType; color: string }[] = [
  { name: 'Market', type: 'expense', color: '#3b82f6' },
  { name: 'Yemek', type: 'expense', color: '#f97316' },
  { name: 'Fatura', type: 'expense', color: '#ef4444' },
  { name: 'Ulaşım', type: 'expense', color: '#eab308' },
  { name: 'Giyim', type: 'expense', color: '#f59e0b' },
  { name: 'Sağlık', type: 'expense', color: '#ec4899' },
  { name: 'Araç Gideri', type: 'expense', color: '#10b981' },
  { name: 'Eğitim', type: 'expense', color: '#14b8a6' },
  { name: 'Bağış', type: 'expense', color: '#06b6d4' },
  { name: 'Diğer', type: 'expense', color: '#64748b' },
  { name: 'Maaş', type: 'income', color: '#10b981' },
  { name: 'Ek Gelir', type: 'income', color: '#3b82f6' },
  { name: 'Diğer', type: 'income', color: '#64748b' },
  { name: 'Market', type: 'ledger_expense', color: '#10b981' },
  { name: 'Fatura', type: 'ledger_expense', color: '#ef4444' },
  { name: 'Sağlık', type: 'ledger_expense', color: '#f59e0b' },
  { name: 'Diğer', type: 'ledger_expense', color: '#64748b' },
];

interface FinansContextValue {
  user: User | null;
  authLoading: boolean;
  dataLoading: boolean;
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  periodPreset: PeriodPreset;
  setPeriodPreset: (preset: PeriodPreset) => void;
  anchorMonth: string;
  setAnchorMonth: (month: string) => void;

  accounts: Account[];
  creditCards: CreditCard[];
  people: Person[];
  expenses: Expense[];
  transactions: Transaction[];
  collections: CollectionEntry[];
  cardPayments: CardPayment[];
  installments: InstallmentPlan[];
  categories: Category[];

  accountBalances: Record<string, number>;
  cardMetricsMap: Record<string, ComputedCardMetrics>;
  personMetricsMap: Record<string, ComputedPersonMetrics>;
  upcomingPayments: UpcomingPaymentItem[];
  mergedLedgerItems: LedgerDisplayItem[];

  toasts: ToastMessage[];
  pushToast: (text: string, variant?: ToastMessage['variant']) => void;
  dismissToast: (id: string) => void;

  budgetSettings: MonthlyBudgetSettings;
  saveBudgetSettings: (settings: MonthlyBudgetSettings) => Promise<void>;

  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  saveAccount: (data: Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;

  saveCreditCard: (data: Omit<CreditCard, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteCreditCard: (id: string) => Promise<void>;
  linkCardsSharedLimit: (cardIdA: string, cardIdB: string, sharedLimit?: number) => Promise<void>;
  unlinkCardSharedLimit: (cardId: string) => Promise<void>;

  savePerson: (data: Omit<Person, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deletePerson: (id: string) => Promise<void>;

  saveExpense: (data: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  saveSplitExpense: (
    baseData: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'personId' | 'isPersonal'>,
    myShare: number,
    personShares: Array<{ personId: string; amount: number }>,
    replaceExpenseId?: string,
  ) => Promise<void>;
  saveRefundExpense: (
    originalExpense: Expense,
    refundData: {
      amount: number;
      date: string;
      dueMonth: string;
      installmentCount: number;
      description: string;
    },
  ) => Promise<void>;
  bulkImportExpenses: (items: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]) => Promise<void>;
  toggleExpensePaid: (id: string, isPaid: boolean) => Promise<void>;
  bulkSetExpensesPaid: (ids: string[], isPaid: boolean) => Promise<void>;
  bulkDeleteExpenses: (ids: string[]) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;

  saveTransaction: (data: Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  transferBetweenAccounts: (params: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    date: string;
    note?: string;
  }) => Promise<void>;
  bulkImportTransactions: (items: Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;

  saveCollection: (
    data: Omit<CollectionEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;

  saveCardPayment: (data: Omit<CardPayment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteCardPayment: (id: string) => Promise<void>;

  saveInstallment: (data: Omit<InstallmentPlan, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  payInstallmentMonth: (installment: InstallmentPlan, options?: PayInstallmentOptions) => Promise<void>;
  deleteInstallment: (id: string) => Promise<void>;

  saveCategory: (data: Omit<Category, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  loadStarterCategories: () => Promise<void>;

  shoppingItems: ShoppingItem[];
  addShoppingItems: (rawText: string) => Promise<void>;
  toggleShoppingItem: (id: string, checked: boolean) => Promise<void>;
  deleteShoppingItem: (id: string) => Promise<void>;
  clearCheckedShoppingItems: () => Promise<void>;

  recurringItems: RecurringItem[];
  saveRecurringItem: (
    data: Omit<RecurringItem, 'id' | 'ownerId' | 'lastProcessedDate' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<void>;
  toggleRecurringActive: (id: string, isActive: boolean) => Promise<void>;
  processRecurringItem: (item: RecurringItem, options?: ProcessRecurringOptions) => Promise<boolean>;
  addVariableBillTemplates: () => Promise<void>;
  deleteRecurringItem: (id: string) => Promise<void>;

  restoreBackupBundle: (bundle: BackupBundle, replaceExisting: boolean) => Promise<void>;
}

const FinansContext = createContext<FinansContextValue | undefined>(undefined);

function clampStr(val: string, max: number, fallback = ''): string {
  const trimmed = String(val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, max);
}

function sanitizeId(id: string): string {
  if (!id) return '';
  return BLUEPRINT_LIMITS.idRegex.test(id) ? id.slice(0, BLUEPRINT_LIMITS.idMax) : '';
}

function sanitizeInstallmentAmounts(raw: unknown, count: number): number[] {
  if (count <= 1 || !Array.isArray(raw) || raw.length !== count) return [];
  return raw.map((val) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : 0;
  });
}

const ACTIVE_PAGE_STORAGE_KEY = 'finanstakip_active_page';
const VALID_PAGES: PageId[] = [
  'overview',
  'cards',
  'people',
  'expenses',
  'income-expense',
  'expense-analysis',
  'accounts',
  'installments',
  'recurring',
  'shopping-list',
  'settings',
];

export function FinansProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const loadedUidRef = useRef<string | null>(null);

  const [activePage, setActivePageState] = useState<PageId>(() => {
    try {
      const saved = sessionStorage.getItem(ACTIVE_PAGE_STORAGE_KEY) as PageId | null;
      if (saved && VALID_PAGES.includes(saved)) return saved;
    } catch {
      // sessionStorage erişimi engellenirse varsayılan sayfayı kullan
    }
    return 'overview';
  });

  const setActivePage = useCallback((page: PageId) => {
    setActivePageState(page);
    try {
      sessionStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, page);
    } catch {
      // Yoksay
    }
  }, []);

  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('this_month');
  const [anchorMonth, setAnchorMonth] = useState<string>(() => getCurrentMonthKey());

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [collections, setCollections] = useState<CollectionEntry[]>([]);
  const [cardPayments, setCardPayments] = useState<CardPayment[]>([]);
  const [installments, setInstallments] = useState<InstallmentPlan[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([]);
  const [recurringItems, setRecurringItems] = useState<RecurringItem[]>([]);
  const [budgetSettings, setBudgetSettings] = useState<MonthlyBudgetSettings>({
    monthlyBudgetTarget: 0,
    budgetAlertPercent: 80,
    budgetScope: 'personal',
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  if (fatalError) {
    throw fatalError;
  }

  const pushToast = useCallback((text: string, variant: ToastMessage['variant'] = 'success') => {
    const id = generateDocId();
    setToasts((prev) => [...prev, { id, text, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      if (currentUser) {
        const userRef = doc(db, 'users', currentUser.uid);
        try {
          const snap = await getDoc(userRef);
          const safeEmail = clampStr(currentUser.email || 'user@example.com', 254, 'user@example.com');
          const safeDisplay = clampStr(currentUser.displayName || '', 120, '');
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: currentUser.uid,
              email: safeEmail,
              displayName: safeDisplay,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingData = snap.data();
            if (existingData.email !== safeEmail || existingData.displayName !== safeDisplay) {
              await updateDoc(userRef, {
                email: safeEmail,
                displayName: safeDisplay,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}`);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
          }
        }
      } else {
        setAccounts([]);
        setCreditCards([]);
        setPeople([]);
        setExpenses([]);
        setTransactions([]);
        setCollections([]);
        setCardPayments([]);
        setInstallments([]);
        setCategories([]);
        setShoppingItems([]);
        setRecurringItems([]);
        setBudgetSettings({
          monthlyBudgetTarget: 0,
          budgetAlertPercent: 80,
          budgetScope: 'personal',
        });
      }
    });
    return () => unsub();
  }, []);

  const currentUid = user?.uid || null;

  useEffect(() => {
    if (!currentUid) {
      loadedUidRef.current = null;
      setDataLoading(false);
      return;
    }
    if (loadedUidRef.current !== currentUid) {
      setDataLoading(true);
    }
    const uid = currentUid;
    let readyCount = 0;
    const markReady = () => {
      readyCount += 1;
      if (readyCount >= 11) {
        loadedUidRef.current = uid;
        setDataLoading(false);
      }
    };

    const subscribeCol = <T extends { id: string; date?: string; order?: number; nextDueDate?: string }>(
      subPath: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortMode: 'date_desc' | 'order_asc' | 'due_asc' | 'none' = 'none',
    ) => {
      const fullPath = `users/${uid}/${subPath}`;
      const q = query(collection(db, fullPath), where('ownerId', '==', uid));
      return onSnapshot(
        q,
        (snapshot) => {
          const rows = snapshot.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id } as T));
          if (sortMode === 'date_desc') {
            rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          } else if (sortMode === 'order_asc') {
            rows.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
          } else if (sortMode === 'due_asc') {
            rows.sort((a, b) => String(a.nextDueDate || '').localeCompare(String(b.nextDueDate || '')));
          }
          setter(rows);
          markReady();
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, fullPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
          }
          markReady();
        },
      );
    };

    const userProfileUnsub = onSnapshot(
      doc(db, `users/${uid}`),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const target =
          typeof d.monthlyBudgetTarget === 'number' && Number.isFinite(d.monthlyBudgetTarget)
            ? Math.max(0, d.monthlyBudgetTarget)
            : 0;
        const alertPct =
          typeof d.budgetAlertPercent === 'number' && Number.isFinite(d.budgetAlertPercent)
            ? Math.min(99, Math.max(1, Math.round(d.budgetAlertPercent)))
            : 80;
        const scope: BudgetScope = d.budgetScope === 'all' ? 'all' : 'personal';
        setBudgetSettings({
          monthlyBudgetTarget: target,
          budgetAlertPercent: alertPct,
          budgetScope: scope,
        });
      },
      () => {
        // Bütçe ayarları okunamazsa varsayılanları koru
      },
    );

    const unsubs = [
      userProfileUnsub,
      subscribeCol<Account>('accounts', setAccounts),
      subscribeCol<CreditCard>('creditCards', setCreditCards),
      subscribeCol<Person>('people', setPeople),
      subscribeCol<Expense>('expenses', setExpenses, 'date_desc'),
      subscribeCol<Transaction>('transactions', setTransactions, 'date_desc'),
      subscribeCol<CollectionEntry>('collections', setCollections, 'date_desc'),
      subscribeCol<CardPayment>('cardPayments', setCardPayments, 'date_desc'),
      subscribeCol<InstallmentPlan>('installments', setInstallments),
      subscribeCol<Category>('categories', setCategories),
      subscribeCol<ShoppingItem>('shoppingItems', setShoppingItems, 'order_asc'),
      subscribeCol<RecurringItem>('recurringItems', setRecurringItems, 'due_asc'),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUid]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Giriş yapılamadı.';
      pushToast(`Giriş hatası: ${msg}`, 'error');
    }
  }, [pushToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  // --- Computed Balances & Metrics ---
  const accountBalances = useMemo(() => {
    const map: Record<string, number> = {};
    for (const acc of accounts) {
      map[acc.id] = Number(acc.openingBalance) || 0;
    }
    for (const tx of transactions) {
      if (!tx.accountId || !(tx.accountId in map)) continue;
      map[tx.accountId] += tx.type === 'income' ? tx.amount : -tx.amount;
    }
    for (const col of collections) {
      if (!col.accountId || !(col.accountId in map)) continue;
      map[col.accountId] += col.direction === 'payment' ? -col.amount : col.amount;
    }
    for (const exp of expenses) {
      if (exp.paymentMethod === 'cash' && exp.accountId && exp.accountId in map) {
        map[exp.accountId] -= getSignedExpenseAmount(exp);
      }
    }
    for (const cp of cardPayments) {
      if (cp.accountId && cp.accountId in map) {
        map[cp.accountId] -= cp.amount;
      }
    }
    return map;
  }, [accounts, transactions, collections, expenses, cardPayments]);

  const cardMetricsMap = useMemo(() => {
    const currentMonth = anchorMonth;
    const ownUsedByCard: Record<string, number> = {};
    const currentDueByCard: Record<string, number> = {};
    const futureDueByCard: Record<string, number> = {};
    const paidByCard: Record<string, number> = {};

    for (const card of creditCards) {
      ownUsedByCard[card.id] = 0;
      currentDueByCard[card.id] = 0;
      futureDueByCard[card.id] = 0;
      paidByCard[card.id] = 0;
    }

    for (const cp of cardPayments) {
      if (cp.cardId in paidByCard) {
        paidByCard[cp.cardId] += cp.amount;
      }
    }

    for (const exp of expenses) {
      if (exp.paymentMethod !== 'card' || !exp.cardId || !(exp.cardId in ownUsedByCard)) continue;
      if (exp.isPaid) continue;
      const slices = getExpenseInstallmentSlices(exp);
      for (const slice of slices) {
        ownUsedByCard[exp.cardId] += slice.amount;
        if (slice.dueMonth <= currentMonth) {
          currentDueByCard[exp.cardId] += slice.amount;
        } else {
          futureDueByCard[exp.cardId] += slice.amount;
        }
      }
    }

    for (const card of creditCards) {
      const paid = paidByCard[card.id] || 0;
      ownUsedByCard[card.id] = Math.max(0, Number((ownUsedByCard[card.id] - paid).toFixed(2)));
      const remainingAfterCurrent = Math.max(0, paid - currentDueByCard[card.id]);
      currentDueByCard[card.id] = Math.max(0, Number((currentDueByCard[card.id] - paid).toFixed(2)));
      futureDueByCard[card.id] = Math.max(0, Number((futureDueByCard[card.id] - remainingAfterCurrent).toFixed(2)));
    }

    const result: Record<string, ComputedCardMetrics> = {};
    for (const card of creditCards) {
      const sharedPeers = card.sharedLimitGroupId
        ? creditCards.filter((c) => c.sharedLimitGroupId === card.sharedLimitGroupId && c.id !== card.id)
        : [];
      const groupCards = [card, ...sharedPeers];
      const effectiveLimit = groupCards.reduce((max, c) => Math.max(max, c.limit), card.limit);
      const groupUsed = Number(
        groupCards.reduce((sum, c) => sum + (ownUsedByCard[c.id] || 0), 0).toFixed(2),
      );
      const remainingLimit = Number((effectiveLimit - groupUsed).toFixed(2));

      result[card.id] = {
        card,
        effectiveLimit,
        ownUsed: ownUsedByCard[card.id] || 0,
        groupUsed,
        remainingLimit,
        currentPeriodDue: currentDueByCard[card.id] || 0,
        futurePeriodsDue: futureDueByCard[card.id] || 0,
        sharedWithCards: sharedPeers,
      };
    }
    return result;
  }, [creditCards, expenses, cardPayments, anchorMonth]);

  const personMetricsMap = useMemo(() => {
    const result: Record<string, ComputedPersonMetrics> = {};
    for (const person of people) {
      const openingBalance = Number(person.openingBalance) || 0;
      const personExpenses = expenses.filter((e) => e.personId === person.id);
      const totalSpent = personExpenses.reduce(
        (sum, e) => sum + getSignedExpenseAmount(e),
        0,
      );
      let periodSpent = 0;
      let periodTransactionCount = 0;
      for (const exp of personExpenses) {
        const slices = getPersonExpenseSlices(exp).filter((s) =>
          isMonthInPeriod(s.dueMonth, periodPreset, anchorMonth),
        );
        if (slices.length > 0) {
          periodTransactionCount += 1;
          periodSpent += slices.reduce((s, sl) => s + sl.amount, 0);
        }
      }
      const personEntries = collections.filter((c) => c.personId === person.id);
      const personCollections = personEntries.filter(
        (c) => (c.direction ?? 'collection') === 'collection',
      );
      const personOutgoingPayments = personEntries.filter((c) => c.direction === 'payment');

      const totalCollected = personCollections.reduce((sum, c) => sum + c.amount, 0);
      const periodCollected = personCollections
        .filter((c) => isMonthInPeriod(c.periodMonth || c.date.slice(0, 7), periodPreset, anchorMonth))
        .reduce((sum, c) => sum + c.amount, 0);

      const totalPaidToPerson = personOutgoingPayments.reduce((sum, c) => sum + c.amount, 0);
      const periodPaidToPerson = personOutgoingPayments
        .filter((c) => isMonthInPeriod(c.periodMonth || c.date.slice(0, 7), periodPreset, anchorMonth))
        .reduce((sum, c) => sum + c.amount, 0);

      const personPaidExpenses = expenses.filter(
        (e) => e.paymentMethod === 'person' && (e.payerPersonId || '') === person.id,
      );
      const totalPaidByPerson = personPaidExpenses.reduce(
        (sum, e) => sum + getSignedExpenseAmount(e),
        0,
      );
      let periodPaidByPerson = 0;
      for (const exp of personPaidExpenses) {
        const slices = getPersonExpenseSlices(exp).filter((s) =>
          isMonthInPeriod(s.dueMonth, periodPreset, anchorMonth),
        );
        if (slices.length > 0) {
          periodPaidByPerson += slices.reduce((s, sl) => s + sl.amount, 0);
        }
      }

      result[person.id] = {
        person,
        openingBalance: Number(openingBalance.toFixed(2)),
        totalSpent: Number(totalSpent.toFixed(2)),
        totalCollected: Number(totalCollected.toFixed(2)),
        totalPaidToPerson: Number(totalPaidToPerson.toFixed(2)),
        totalPaidByPerson: Number(totalPaidByPerson.toFixed(2)),
        remainingReceivable: Number(
          (
            openingBalance +
            totalSpent +
            totalPaidToPerson -
            totalCollected -
            totalPaidByPerson
          ).toFixed(2),
        ),
        transactionCount: personExpenses.length,
        periodSpent: Number(periodSpent.toFixed(2)),
        periodCollected: Number(periodCollected.toFixed(2)),
        periodPaidToPerson: Number(periodPaidToPerson.toFixed(2)),
        periodPaidByPerson: Number(periodPaidByPerson.toFixed(2)),
        periodRemaining: Number(
          (periodSpent + periodPaidToPerson - periodCollected - periodPaidByPerson).toFixed(2),
        ),
        periodTransactionCount,
      };
    }
    return result;
  }, [people, expenses, collections, periodPreset, anchorMonth]);

  const upcomingPayments = useMemo(() => {
    const items: UpcomingPaymentItem[] = [];
    for (const card of creditCards) {
      const metrics = cardMetricsMap[card.id];
      if (!metrics || metrics.currentPeriodDue <= 0) continue;
      const nextDue = getNextDayOccurrence(card.dueDay);
      items.push({
        id: `card-${card.id}`,
        kind: 'card',
        title: card.cardLabel,
        subtitle: `Kart son ödeme · ${card.bankName}`,
        dueDate: nextDue.dateStr,
        daysLeft: nextDue.daysLeft,
        amount: metrics.currentPeriodDue,
        targetPage: 'cards',
      });
    }
    for (const ins of installments) {
      if (ins.paidMonths >= ins.totalMonths) continue;
      items.push({
        id: `ins-${ins.id}`,
        kind: 'installment',
        title: ins.title,
        subtitle: `Taksit (${ins.paidMonths + 1}/${ins.totalMonths})`,
        dueDate: ins.nextDueDate,
        daysLeft: daysBetweenToday(ins.nextDueDate),
        amount: ins.monthlyAmount,
        targetPage: 'installments',
      });
    }
    for (const rec of recurringItems) {
      if (!rec.isActive || rec.type !== 'expense') continue;
      items.push({
        id: `rec-${rec.id}`,
        kind: 'recurring',
        title: rec.title,
        subtitle: `Sabit ödeme · ${rec.category}`,
        dueDate: rec.nextDueDate,
        daysLeft: daysBetweenToday(rec.nextDueDate),
        amount: rec.amount,
        targetPage: 'recurring',
      });
    }
    items.sort((a, b) => a.daysLeft - b.daysLeft);
    return items;
  }, [creditCards, cardMetricsMap, installments, recurringItems]);

  const mergedLedgerItems = useMemo(() => {
    const items: LedgerDisplayItem[] = [];
    for (const tx of transactions) {
      if (tx.category === 'Transfer') continue;
      items.push({
        id: tx.id,
        source: 'transaction',
        type: tx.type,
        title: tx.category,
        subtitle: tx.title,
        category: tx.category,
        amount: tx.amount,
        date: tx.date,
        accountId: tx.accountId,
      });
    }
    for (const exp of expenses) {
      if (!exp.isPersonal) continue;
      const slices = getExpenseInstallmentSlices(exp);
      for (const slice of slices) {
        const suffix = slices.length > 1 ? ` ${exp.pointsUsed ? exp.statementAmount : exp.amount} ${slices.length}/${slice.sliceIndex}` : '';
        items.push({
          id: `${exp.id}-slice-${slice.sliceIndex}`,
          source: 'expense_slice',
          type: 'expense',
          title: exp.category,
          subtitle: `${exp.description}${suffix}`,
          category: exp.category,
          amount: slice.amount,
          date: `${slice.dueMonth}-${exp.date.slice(8, 10)}`,
          accountId: exp.accountId,
          expenseId: exp.id,
        });
      }
    }
    items.sort((a, b) => b.date.localeCompare(a.date));
    return items;
  }, [transactions, expenses]);

  // --- CRUD Mutations ---
  const requireUid = useCallback(() => {
    if (!user) throw new Error('Oturum açık değil.');
    return user.uid;
  }, [user]);

  const checkBudgetQuotaForMonth = useCallback(
    (monthKey: string, nextExpenses: Expense[], nextTransactions: Transaction[]) => {
      const target = Number(budgetSettings.monthlyBudgetTarget) || 0;
      if (target <= 0 || !BLUEPRINT_LIMITS.monthRegex.test(monthKey)) return;
      const scope = budgetSettings.budgetScope;
      let spent = 0;
      for (const exp of nextExpenses) {
        if (scope === 'personal' && !exp.isPersonal) continue;
        const slices = getExpenseInstallmentSlices(exp);
        for (const sl of slices) {
          if (sl.dueMonth === monthKey) spent += sl.amount;
        }
      }
      for (const tx of nextTransactions) {
        if (tx.type === 'expense' && tx.category !== 'Transfer' && tx.date.startsWith(monthKey)) {
          spent += tx.amount;
        }
      }
      spent = Number(spent.toFixed(2));
      const pct = (spent / target) * 100;
      const alertPct = Math.min(99, Math.max(1, Math.round(budgetSettings.budgetAlertPercent || 80)));

      if (spent >= target) {
        pushToast(
          `Kota uyarısı: ${formatMonthLabel(monthKey)} bütçe hedefiniz (${formatTRY(target)}) aşıldı! Güncel: ${formatTRY(spent)}`,
          'error',
        );
      } else if (pct >= alertPct) {
        pushToast(
          `Kota uyarısı: ${formatMonthLabel(monthKey)} harcama kotanızın %${Math.round(pct)} seviyesine ulaştınız (${formatTRY(spent)} / ${formatTRY(target)}).`,
          'info',
        );
      }
    },
    [budgetSettings, pushToast],
  );

  const saveBudgetSettings = useCallback(
    async (settings: MonthlyBudgetSettings) => {
      const uid = requireUid();
      const path = `users/${uid}`;
      const monthlyBudgetTarget = Math.max(
        0,
        Number.isFinite(Number(settings.monthlyBudgetTarget))
          ? Number(Number(settings.monthlyBudgetTarget).toFixed(2))
          : 0,
      );
      const budgetAlertPercent = Math.min(
        99,
        Math.max(1, Math.round(Number(settings.budgetAlertPercent) || 80)),
      );
      const budgetScope: BudgetScope = settings.budgetScope === 'all' ? 'all' : 'personal';

      try {
        await updateDoc(doc(db, path), {
          monthlyBudgetTarget,
          budgetAlertPercent,
          budgetScope,
          updatedAt: serverTimestamp(),
        });
        setBudgetSettings({ monthlyBudgetTarget, budgetAlertPercent, budgetScope });
        pushToast(
          monthlyBudgetTarget > 0
            ? 'Aylık bütçe hedefi ve harcama kotası kaydedildi.'
            : 'Aylık bütçe hedefi temizlendi.',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const saveAccount = useCallback(
    async (data: Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/accounts/${id}`;
      const payload = {
        ownerId: uid,
        name: clampStr(data.name, BLUEPRINT_LIMITS.accountNameMax, 'Hesap'),
        type: data.type === 'cash' ? 'cash' : 'bank',
        openingBalance: Number.isFinite(Number(data.openingBalance)) ? Number(data.openingBalance) : 0,
        currency: 'TRY' as const,
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Hesap güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast('Hesap oluşturuldu.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/accounts/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Hesap silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const saveCreditCard = useCallback(
    async (data: Omit<CreditCard, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/creditCards/${id}`;
      const payload = {
        ownerId: uid,
        bankName: clampStr(data.bankName, BLUEPRINT_LIMITS.bankNameMax, 'Banka'),
        cardLabel: clampStr(data.cardLabel, BLUEPRINT_LIMITS.cardLabelMax, 'Kart'),
        colorTheme: data.colorTheme,
        limit: Math.max(0, Number(data.limit) || 0),
        cutoffDay: Math.min(31, Math.max(1, Math.round(Number(data.cutoffDay) || 1))),
        dueDay: Math.min(31, Math.max(1, Math.round(Number(data.dueDay) || 10))),
        sharedLimitGroupId: sanitizeId(data.sharedLimitGroupId),
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Kart güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast('Kredi kartı eklendi.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const deleteCreditCard = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/creditCards/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Kredi kartı silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const linkCardsSharedLimit = useCallback(
    async (cardIdA: string, cardIdB: string, sharedLimit?: number) => {
      const uid = requireUid();
      const cardA = creditCards.find((c) => c.id === cardIdA);
      const cardB = creditCards.find((c) => c.id === cardIdB);
      if (!cardA || !cardB || cardA.id === cardB.id) return;

      const groupId = cardA.sharedLimitGroupId || cardB.sharedLimitGroupId || `grp-${generateDocId().slice(0, 12)}`;
      const targetLimit =
        typeof sharedLimit === 'number' && sharedLimit >= 0
          ? sharedLimit
          : Math.max(cardA.limit, cardB.limit);

      const affected = creditCards.filter(
        (c) =>
          c.id === cardA.id ||
          c.id === cardB.id ||
          (cardA.sharedLimitGroupId && c.sharedLimitGroupId === cardA.sharedLimitGroupId) ||
          (cardB.sharedLimitGroupId && c.sharedLimitGroupId === cardB.sharedLimitGroupId),
      );

      const batch = writeBatch(db);
      for (const c of affected) {
        batch.update(doc(db, `users/${uid}/creditCards/${c.id}`), {
          sharedLimitGroupId: groupId,
          limit: targetLimit,
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        pushToast('Ortak limit bağlantısı kuruldu.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/creditCards`);
      }
    },
    [requireUid, creditCards, pushToast],
  );

  const unlinkCardSharedLimit = useCallback(
    async (cardId: string) => {
      const uid = requireUid();
      const target = creditCards.find((c) => c.id === cardId);
      if (!target || !target.sharedLimitGroupId) return;
      const peers = creditCards.filter(
        (c) => c.sharedLimitGroupId === target.sharedLimitGroupId && c.id !== target.id,
      );
      const batch = writeBatch(db);
      batch.update(doc(db, `users/${uid}/creditCards/${target.id}`), {
        sharedLimitGroupId: '',
        updatedAt: serverTimestamp(),
      });
      if (peers.length === 1) {
        batch.update(doc(db, `users/${uid}/creditCards/${peers[0].id}`), {
          sharedLimitGroupId: '',
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        pushToast('Ortak limit bağı kaldırıldı.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/creditCards/${cardId}`);
      }
    },
    [requireUid, creditCards, pushToast],
  );

  const savePerson = useCallback(
    async (data: Omit<Person, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/people/${id}`;
      const payload = {
        ownerId: uid,
        name: clampStr(data.name, BLUEPRINT_LIMITS.personNameMax, 'Kişi'),
        relation: clampStr(data.relation, BLUEPRINT_LIMITS.relationMax, ''),
        avatarColor: data.avatarColor,
        openingBalance: Number.isFinite(Number(data.openingBalance)) ? Number(data.openingBalance) : 0,
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Kişi güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast('Kişi eklendi.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const deletePerson = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/people/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Kişi silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const saveExpense = useCallback(
    async (data: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/expenses/${id}`;
      const existingExpense = existingId ? expenses.find((e) => e.id === id) : undefined;
      const amount = Math.max(0.01, Number(data.amount) || 0.01);
      const pointsUsed = Boolean(data.pointsUsed);
      const statementAmount = pointsUsed ? Math.max(0, Number(data.statementAmount) || 0) : amount;
      const entryType =
        data.entryType === 'refund' || (!data.entryType && existingExpense?.entryType === 'refund')
          ? 'refund'
          : 'expense';
      const refundOfExpenseId = sanitizeId(
        data.refundOfExpenseId ?? existingExpense?.refundOfExpenseId ?? '',
      );

      const normalizedMethod: PaymentMethod =
        data.paymentMethod === 'cash'
          ? 'cash'
          : data.paymentMethod === 'person'
          ? 'person'
          : 'card';
      const installmentCount = Math.min(60, Math.max(1, Math.round(Number(data.installmentCount) || 1)));
      const installmentAmounts = sanitizeInstallmentAmounts(data.installmentAmounts, installmentCount);
      const cleanPersonId = sanitizeId(data.personId);
      const personSinglePayment = Boolean(data.personSinglePayment && installmentCount > 1 && cleanPersonId);

      const payload = {
        ownerId: uid,
        description: clampStr(data.description, BLUEPRINT_LIMITS.descriptionMax, 'Harcama'),
        paymentMethod: normalizedMethod,
        cardId: normalizedMethod === 'card' ? sanitizeId(data.cardId) : '',
        accountId: normalizedMethod === 'cash' ? sanitizeId(data.accountId) : '',
        payerPersonId: normalizedMethod === 'person' ? sanitizeId(data.payerPersonId || '') : '',
        personId: cleanPersonId,
        amount,
        pointsUsed,
        statementAmount,
        category: clampStr(data.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
        date: BLUEPRINT_LIMITS.dateRegex.test(data.date) ? data.date : getTodayDateStr(),
        installmentCount,
        installmentAmounts,
        personSinglePayment,
        dueMonth: BLUEPRINT_LIMITS.monthRegex.test(data.dueMonth) ? data.dueMonth : getCurrentMonthKey(),
        isPersonal: Boolean(data.isPersonal),
        isPaid: Boolean(data.isPaid),
        entryType,
        refundOfExpenseId,
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast(entryType === 'refund' ? 'İade kaydı güncellendi.' : 'Harcama güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast(entryType === 'refund' ? 'İade kaydı eklendi.' : 'Harcama eklendi.');
        }
        if (entryType === 'expense') {
          const simulatedExp: Expense = {
            id,
            ownerId: uid,
            description: payload.description,
            paymentMethod: payload.paymentMethod,
            cardId: payload.cardId,
            accountId: payload.accountId,
            payerPersonId: payload.payerPersonId,
            personId: payload.personId,
            amount: payload.amount,
            pointsUsed: payload.pointsUsed,
            statementAmount: payload.statementAmount,
            category: payload.category,
            date: payload.date,
            installmentCount: payload.installmentCount,
            installmentAmounts: payload.installmentAmounts,
            personSinglePayment: payload.personSinglePayment,
            dueMonth: payload.dueMonth,
            isPersonal: payload.isPersonal,
            isPaid: payload.isPaid,
            entryType: 'expense',
            refundOfExpenseId: payload.refundOfExpenseId,
          };
          const nextExpenses = existingId
            ? expenses.map((e) => (e.id === id ? simulatedExp : e))
            : [...expenses, simulatedExp];
          checkBudgetQuotaForMonth(payload.dueMonth, nextExpenses, transactions);
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, expenses, transactions, checkBudgetQuotaForMonth, pushToast],
  );

  const saveSplitExpense = useCallback(
    async (
      baseData: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'personId' | 'isPersonal'>,
      myShare: number,
      personShares: Array<{ personId: string; amount: number }>,
      replaceExpenseId?: string,
    ) => {
      const uid = requireUid();
      const totalAmount = Math.max(0.01, Number(baseData.amount) || 0.01);
      const pointsUsed = Boolean(baseData.pointsUsed);
      const totalStatement = pointsUsed ? Math.max(0, Number(baseData.statementAmount) || 0) : totalAmount;
      const ratio = totalAmount > 0 ? totalStatement / totalAmount : 1;

      const entries: Array<{ labelSuffix: string; amount: number; personId: string; isPersonal: boolean }> = [];
      if (myShare > 0) {
        entries.push({
          labelSuffix: `Benim Payım · ${myShare.toLocaleString('tr-TR')}/${totalAmount.toLocaleString('tr-TR')} TL`,
          amount: Number(myShare.toFixed(2)),
          personId: '',
          isPersonal: true,
        });
      }
      for (const share of personShares) {
        if (share.amount > 0 && share.personId) {
          entries.push({
            labelSuffix: `Pay · ${share.amount.toLocaleString('tr-TR')}/${totalAmount.toLocaleString('tr-TR')} TL`,
            amount: Number(share.amount.toFixed(2)),
            personId: sanitizeId(share.personId),
            isPersonal: false,
          });
        }
      }

      if (entries.length === 0) return;

      const batch = writeBatch(db);
      if (replaceExpenseId) {
        const cleanReplaceId = sanitizeId(replaceExpenseId);
        if (cleanReplaceId) {
          batch.delete(doc(db, `users/${uid}/expenses/${cleanReplaceId}`));
        }
      }

      let allocatedStatement = 0;

      const splitPaymentMethod: PaymentMethod =
        baseData.paymentMethod === 'cash'
          ? 'cash'
          : baseData.paymentMethod === 'person'
          ? 'person'
          : 'card';
      const splitCardId = splitPaymentMethod === 'card' ? sanitizeId(baseData.cardId) : '';
      const splitAccountId = splitPaymentMethod === 'cash' ? sanitizeId(baseData.accountId) : '';
      const splitPayerPersonId =
        splitPaymentMethod === 'person' ? sanitizeId(baseData.payerPersonId || '') : '';

      const splitInstallmentCount = Math.min(
        60,
        Math.max(1, Math.round(Number(baseData.installmentCount) || 1)),
      );
      const baseCustomAmounts = sanitizeInstallmentAmounts(
        baseData.installmentAmounts,
        splitInstallmentCount,
      );
      const baseCustomSum = baseCustomAmounts.reduce((s, v) => s + v, 0);

      entries.forEach((entry, idx) => {
        const isLast = idx === entries.length - 1;
        const entryStatement = pointsUsed
          ? isLast
            ? Number(Math.max(0, totalStatement - allocatedStatement).toFixed(2))
            : Number((entry.amount * ratio).toFixed(2))
          : entry.amount;
        allocatedStatement += entryStatement;

        let entryInstallmentAmounts: number[] = [];
        if (baseCustomAmounts.length === splitInstallmentCount && baseCustomSum > 0) {
          let running = 0;
          entryInstallmentAmounts = baseCustomAmounts.map((sliceAmt, sIdx) => {
            if (sIdx === baseCustomAmounts.length - 1) {
              return Number(Math.max(0, entryStatement - running).toFixed(2));
            }
            const part = Number(((sliceAmt / baseCustomSum) * entryStatement).toFixed(2));
            running += part;
            return part;
          });
        }

        const id = generateDocId();
        const desc = clampStr(
          `${baseData.description.trim()} (${entry.labelSuffix})`,
          BLUEPRINT_LIMITS.descriptionMax,
          'Harcama',
        );

        batch.set(doc(db, `users/${uid}/expenses/${id}`), {
          ownerId: uid,
          description: desc,
          paymentMethod: splitPaymentMethod,
          cardId: splitCardId,
          accountId: splitAccountId,
          payerPersonId: splitPayerPersonId,
          personId: entry.personId,
          amount: entry.amount,
          pointsUsed,
          statementAmount: entryStatement,
          category: clampStr(baseData.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
          date: BLUEPRINT_LIMITS.dateRegex.test(baseData.date) ? baseData.date : getTodayDateStr(),
          installmentCount: splitInstallmentCount,
          installmentAmounts: entryInstallmentAmounts,
          personSinglePayment: Boolean(
            baseData.personSinglePayment && splitInstallmentCount > 1 && entry.personId,
          ),
          dueMonth: BLUEPRINT_LIMITS.monthRegex.test(baseData.dueMonth) ? baseData.dueMonth : getCurrentMonthKey(),
          isPersonal: entry.isPersonal,
          isPaid: Boolean(baseData.isPaid),
          entryType: 'expense',
          refundOfExpenseId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      try {
        await batch.commit();
        pushToast(
          replaceExpenseId
            ? `Harcama güncellenerek ${entries.length} paya bölündü.`
            : `Harcama ${entries.length} paya bölünerek kaydedildi.`,
        );
        const safeDueMonth = BLUEPRINT_LIMITS.monthRegex.test(baseData.dueMonth)
          ? baseData.dueMonth
          : getCurrentMonthKey();
        const simulatedSplits: Expense[] = entries.map((entry, idx) => {
          const entryStmt = pointsUsed ? Number((entry.amount * ratio).toFixed(2)) : entry.amount;
          let simCustom: number[] = [];
          if (baseCustomAmounts.length === splitInstallmentCount && baseCustomSum > 0) {
            let running = 0;
            simCustom = baseCustomAmounts.map((sliceAmt, sIdx) => {
              if (sIdx === baseCustomAmounts.length - 1) {
                return Number(Math.max(0, entryStmt - running).toFixed(2));
              }
              const part = Number(((sliceAmt / baseCustomSum) * entryStmt).toFixed(2));
              running += part;
              return part;
            });
          }
          return {
            id: `sim-${idx}-${Date.now()}`,
            ownerId: uid,
            description: baseData.description,
            paymentMethod: splitPaymentMethod,
            cardId: splitCardId,
            accountId: splitAccountId,
            payerPersonId: splitPayerPersonId,
            personId: entry.personId,
            amount: entry.amount,
            pointsUsed,
            statementAmount: entryStmt,
            category: baseData.category,
            date: baseData.date,
            installmentCount: splitInstallmentCount,
            installmentAmounts: simCustom,
            personSinglePayment: Boolean(
              baseData.personSinglePayment && splitInstallmentCount > 1 && entry.personId,
            ),
            dueMonth: safeDueMonth,
            isPersonal: entry.isPersonal,
            isPaid: Boolean(baseData.isPaid),
            entryType: 'expense',
            refundOfExpenseId: '',
          };
        });
        const filteredPrev = replaceExpenseId
          ? expenses.filter((e) => e.id !== sanitizeId(replaceExpenseId))
          : expenses;
        checkBudgetQuotaForMonth(safeDueMonth, [...filteredPrev, ...simulatedSplits], transactions);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/expenses`);
      }
    },
    [requireUid, expenses, transactions, checkBudgetQuotaForMonth, pushToast],
  );

  const saveRefundExpense = useCallback(
    async (
      originalExpense: Expense,
      refundData: {
        amount: number;
        date: string;
        dueMonth: string;
        installmentCount: number;
        description: string;
      },
    ) => {
      const uid = requireUid();
      const id = generateDocId();
      const path = `users/${uid}/expenses/${id}`;
      const amount = Math.max(0.01, Number(refundData.amount) || 0.01);
      const installmentCount = Math.min(
        60,
        Math.max(1, Math.round(Number(refundData.installmentCount) || 1)),
      );
      const safeDate = BLUEPRINT_LIMITS.dateRegex.test(refundData.date)
        ? refundData.date
        : getTodayDateStr();
      const safeDueMonth = BLUEPRINT_LIMITS.monthRegex.test(refundData.dueMonth)
        ? refundData.dueMonth
        : getCurrentMonthKey();

      const origMethod: PaymentMethod =
        originalExpense.paymentMethod === 'cash'
          ? 'cash'
          : originalExpense.paymentMethod === 'person'
          ? 'person'
          : 'card';

      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          description: clampStr(
            refundData.description,
            BLUEPRINT_LIMITS.descriptionMax,
            `İade: ${originalExpense.description}`,
          ),
          paymentMethod: origMethod,
          cardId: origMethod === 'card' ? sanitizeId(originalExpense.cardId) : '',
          accountId: origMethod === 'cash' ? sanitizeId(originalExpense.accountId) : '',
          payerPersonId:
            origMethod === 'person' ? sanitizeId(originalExpense.payerPersonId || '') : '',
          personId: sanitizeId(originalExpense.personId),
          amount,
          pointsUsed: false,
          statementAmount: amount,
          category: clampStr(originalExpense.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
          date: safeDate,
          installmentCount,
          installmentAmounts: [],
          personSinglePayment: Boolean(
            originalExpense.personSinglePayment && installmentCount > 1 && sanitizeId(originalExpense.personId),
          ),
          dueMonth: safeDueMonth,
          isPersonal: Boolean(originalExpense.isPersonal),
          isPaid: false,
          entryType: 'refund',
          refundOfExpenseId: sanitizeId(originalExpense.id),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast(
          installmentCount > 1
            ? `İade ${installmentCount} döneme dağıtılarak kaydedildi.`
            : 'İade kaydı oluşturuldu.',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const bulkImportExpenses = useCallback(
    async (items: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]) => {
      const uid = requireUid();
      if (items.length === 0) return;
      for (let i = 0; i < items.length; i += 400) {
        const chunk = items.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const item of chunk) {
          const id = generateDocId();
          const amount = Math.max(0.01, Number(item.amount) || 0.01);
          const itemMethod: PaymentMethod =
            item.paymentMethod === 'cash'
              ? 'cash'
              : item.paymentMethod === 'person'
              ? 'person'
              : 'card';
          const itemInstallmentCount = Math.min(
            60,
            Math.max(1, Math.round(Number(item.installmentCount) || 1)),
          );
          batch.set(doc(db, `users/${uid}/expenses/${id}`), {
            ownerId: uid,
            description: clampStr(item.description, BLUEPRINT_LIMITS.descriptionMax, 'Harcama'),
            paymentMethod: itemMethod,
            cardId: itemMethod === 'card' ? sanitizeId(item.cardId) : '',
            accountId: itemMethod === 'cash' ? sanitizeId(item.accountId) : '',
            payerPersonId:
              itemMethod === 'person' ? sanitizeId(item.payerPersonId || '') : '',
            personId: sanitizeId(item.personId),
            amount,
            pointsUsed: Boolean(item.pointsUsed),
            statementAmount: item.pointsUsed ? Math.max(0, Number(item.statementAmount) || 0) : amount,
            category: clampStr(item.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
            date: BLUEPRINT_LIMITS.dateRegex.test(item.date) ? item.date : getTodayDateStr(),
            installmentCount: itemInstallmentCount,
            installmentAmounts: sanitizeInstallmentAmounts(item.installmentAmounts, itemInstallmentCount),
            personSinglePayment: Boolean(
              item.personSinglePayment && itemInstallmentCount > 1 && sanitizeId(item.personId),
            ),
            dueMonth: BLUEPRINT_LIMITS.monthRegex.test(item.dueMonth) ? item.dueMonth : getCurrentMonthKey(),
            isPersonal: Boolean(item.isPersonal),
            isPaid: Boolean(item.isPaid),
            entryType: item.entryType === 'refund' ? 'refund' : 'expense',
            refundOfExpenseId: sanitizeId(item.refundOfExpenseId || ''),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/expenses`);
        }
      }
      pushToast(`${items.length} harcama Excel'den içe aktarıldı.`);
    },
    [requireUid, pushToast],
  );

  const toggleExpensePaid = useCallback(
    async (id: string, isPaid: boolean) => {
      const uid = requireUid();
      const path = `users/${uid}/expenses/${id}`;
      try {
        await updateDoc(doc(db, path), { isPaid, updatedAt: serverTimestamp() });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [requireUid],
  );

  const bulkSetExpensesPaid = useCallback(
    async (ids: string[], isPaid: boolean) => {
      const uid = requireUid();
      if (ids.length === 0) return;
      const batch = writeBatch(db);
      for (const id of ids) {
        batch.update(doc(db, `users/${uid}/expenses/${id}`), {
          isPaid,
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        pushToast(`${ids.length} kayıt güncellendi.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/expenses`);
      }
    },
    [requireUid, pushToast],
  );

  const bulkDeleteExpenses = useCallback(
    async (ids: string[]) => {
      const uid = requireUid();
      if (ids.length === 0) return;
      const batch = writeBatch(db);
      for (const id of ids) {
        batch.delete(doc(db, `users/${uid}/expenses/${id}`));
      }
      try {
        await batch.commit();
        pushToast(`${ids.length} harcama silindi.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/expenses`);
      }
    },
    [requireUid, pushToast],
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/expenses/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Harcama silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const saveTransaction = useCallback(
    async (data: Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/transactions/${id}`;
      const payload = {
        ownerId: uid,
        type: data.type === 'expense' ? 'expense' : 'income',
        title: clampStr(data.title, BLUEPRINT_LIMITS.descriptionMax, 'İşlem'),
        category: clampStr(data.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
        amount: Math.max(0.01, Number(data.amount) || 0.01),
        date: BLUEPRINT_LIMITS.dateRegex.test(data.date) ? data.date : getTodayDateStr(),
        accountId: sanitizeId(data.accountId),
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Kayıt güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast(payload.type === 'income' ? 'Gelir eklendi.' : 'Gider eklendi.');
        }
        if (payload.type === 'expense' && payload.category !== 'Transfer') {
          const simulatedTx: Transaction = {
            id,
            ownerId: uid,
            type: 'expense',
            title: payload.title,
            category: payload.category,
            amount: payload.amount,
            date: payload.date,
            accountId: payload.accountId,
          };
          const nextTxs = existingId
            ? transactions.map((t) => (t.id === id ? simulatedTx : t))
            : [...transactions, simulatedTx];
          checkBudgetQuotaForMonth(payload.date.slice(0, 7), expenses, nextTxs);
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, expenses, transactions, checkBudgetQuotaForMonth, pushToast],
  );

  const transferBetweenAccounts = useCallback(
    async (params: {
      fromAccountId: string;
      toAccountId: string;
      amount: number;
      date: string;
      note?: string;
    }) => {
      const uid = requireUid();
      const fromId = sanitizeId(params.fromAccountId);
      const toId = sanitizeId(params.toAccountId);
      if (!fromId || !toId || fromId === toId) {
        pushToast('Lütfen farklı iki hesap seçin.', 'error');
        return;
      }
      const fromAcc = accounts.find((a) => a.id === fromId);
      const toAcc = accounts.find((a) => a.id === toId);
      const safeAmount = Math.max(0.01, Number(params.amount) || 0.01);
      const safeDate = BLUEPRINT_LIMITS.dateRegex.test(params.date) ? params.date : getTodayDateStr();
      const noteText = params.note?.trim();

      const outTitle = clampStr(
        noteText ? `${noteText} (${toAcc?.name || 'Hedef'} hesabına)` : `${toAcc?.name || 'Hedef'} hesabına transfer`,
        BLUEPRINT_LIMITS.descriptionMax,
        'Hesap Transferi',
      );
      const inTitle = clampStr(
        noteText ? `${noteText} (${fromAcc?.name || 'Kaynak'} hesabından)` : `${fromAcc?.name || 'Kaynak'} hesabından transfer`,
        BLUEPRINT_LIMITS.descriptionMax,
        'Hesap Transferi',
      );

      const batch = writeBatch(db);
      const outId = generateDocId();
      const inId = generateDocId();

      batch.set(doc(db, `users/${uid}/transactions/${outId}`), {
        ownerId: uid,
        type: 'expense',
        title: outTitle,
        category: 'Transfer',
        amount: safeAmount,
        date: safeDate,
        accountId: fromId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `users/${uid}/transactions/${inId}`), {
        ownerId: uid,
        type: 'income',
        title: inTitle,
        category: 'Transfer',
        amount: safeAmount,
        date: safeDate,
        accountId: toId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast('Hesaplar arası transfer kaydedildi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/transactions`);
      }
    },
    [requireUid, accounts, pushToast],
  );

  const bulkImportTransactions = useCallback(
    async (items: Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]) => {
      const uid = requireUid();
      if (items.length === 0) return;
      for (let i = 0; i < items.length; i += 400) {
        const chunk = items.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const item of chunk) {
          const id = generateDocId();
          batch.set(doc(db, `users/${uid}/transactions/${id}`), {
            ownerId: uid,
            type: item.type === 'expense' ? 'expense' : 'income',
            title: clampStr(item.title, BLUEPRINT_LIMITS.descriptionMax, 'İşlem'),
            category: clampStr(item.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
            amount: Math.max(0.01, Number(item.amount) || 0.01),
            date: BLUEPRINT_LIMITS.dateRegex.test(item.date) ? item.date : getTodayDateStr(),
            accountId: sanitizeId(item.accountId),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/transactions`);
        }
      }
      pushToast(`${items.length} gelir/gider kaydı içe aktarıldı.`);
    },
    [requireUid, pushToast],
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/transactions/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Kayıt silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const saveCollection = useCallback(
    async (
      data: Omit<CollectionEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
      existingId?: string,
    ) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/collections/${id}`;
      const direction: CollectionDirection = data.direction === 'payment' ? 'payment' : 'collection';
      const safeDate = BLUEPRINT_LIMITS.dateRegex.test(data.date) ? data.date : getTodayDateStr();
      const safePeriod = BLUEPRINT_LIMITS.monthRegex.test(data.periodMonth)
        ? data.periodMonth
        : safeDate.slice(0, 7);
      const payload = {
        ownerId: uid,
        personId: sanitizeId(data.personId),
        direction,
        amount: Math.max(0.01, Number(data.amount) || 0.01),
        date: safeDate,
        periodMonth: safePeriod,
        note: clampStr(data.note, BLUEPRINT_LIMITS.noteMax, ''),
        accountId: sanitizeId(data.accountId),
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast(direction === 'payment' ? 'Kişi ödemesi güncellendi.' : 'Tahsilat güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast(direction === 'payment' ? 'Kişiye ödeme kaydedildi.' : 'Tahsilat kaydedildi.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const deleteCollection = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/collections/${id}`;
      const existingItem = collections.find((c) => c.id === id);
      try {
        await deleteDoc(doc(db, path));
        pushToast(existingItem?.direction === 'payment' ? 'Kişi ödemesi silindi.' : 'Tahsilat silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, collections, pushToast],
  );

  const saveCardPayment = useCallback(
    async (data: Omit<CardPayment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const uid = requireUid();
      const id = generateDocId();
      const path = `users/${uid}/cardPayments/${id}`;
      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          cardId: sanitizeId(data.cardId),
          accountId: sanitizeId(data.accountId),
          amount: Math.max(0.01, Number(data.amount) || 0.01),
          date: BLUEPRINT_LIMITS.dateRegex.test(data.date) ? data.date : getTodayDateStr(),
          note: clampStr(data.note, BLUEPRINT_LIMITS.noteMax, ''),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('Kart ödemesi kaydedildi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const deleteCardPayment = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/cardPayments/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Kart ödemesi silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const saveInstallment = useCallback(
    async (data: Omit<InstallmentPlan, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/installments/${id}`;
      const totalMonths = Math.min(240, Math.max(1, Math.round(Number(data.totalMonths) || 1)));
      const paidMonths = Math.min(totalMonths, Math.max(0, Math.round(Number(data.paidMonths) || 0)));

      const payload = {
        ownerId: uid,
        title: clampStr(data.title, BLUEPRINT_LIMITS.installmentTitleMax, 'Taksit'),
        subtitle: clampStr(data.subtitle, BLUEPRINT_LIMITS.installmentSubtitleMax, ''),
        category: clampStr(data.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
        totalAmount: Math.max(0.01, Number(data.totalAmount) || 0.01),
        monthlyAmount: Math.max(0.01, Number(data.monthlyAmount) || 0.01),
        totalMonths,
        paidMonths,
        nextDueDate: BLUEPRINT_LIMITS.dateRegex.test(data.nextDueDate) ? data.nextDueDate : getTodayDateStr(),
        accountId: sanitizeId(data.accountId),
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Taksit planı güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast('Taksit planı eklendi.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const payInstallmentMonth = useCallback(
    async (installment: InstallmentPlan, options?: PayInstallmentOptions) => {
      const uid = requireUid();
      if (installment.paidMonths >= installment.totalMonths) return;

      const today = getTodayDateStr();
      const safePeriod =
        options?.periodMonth && BLUEPRINT_LIMITS.monthRegex.test(options.periodMonth)
          ? options.periodMonth
          : BLUEPRINT_LIMITS.monthRegex.test(installment.nextDueDate.slice(0, 7))
            ? installment.nextDueDate.slice(0, 7)
            : getCurrentMonthKey();

      let safeDate = options?.date && BLUEPRINT_LIMITS.dateRegex.test(options.date) ? options.date : '';
      if (!safeDate) {
        if (safePeriod === today.slice(0, 7)) {
          safeDate = today;
        } else {
          const [py, pm] = safePeriod.split('-').map(Number);
          const preferredDay = Number(installment.nextDueDate.slice(8, 10)) || 1;
          const maxDay = new Date(py, pm, 0).getDate();
          const clampedDay = Math.min(Math.max(1, preferredDay), maxDay);
          safeDate = `${safePeriod}-${String(clampedDay).padStart(2, '0')}`;
        }
      }

      const rawAmount =
        options?.amount !== undefined ? Number(options.amount) : Number(installment.monthlyAmount);
      const finalAmount =
        Number.isFinite(rawAmount) && rawAmount > 0
          ? Number(rawAmount.toFixed(2))
          : Math.max(0.01, Number(installment.monthlyAmount) || 0.01);

      const safeAccountId = sanitizeId(options?.accountId || '');
      const shouldRecordToLedger = options?.recordToLedger !== false;

      const batch = writeBatch(db);
      const nextPaid = installment.paidMonths + 1;
      const nextDate = addMonthsToDate(installment.nextDueDate, 1);
      batch.update(doc(db, `users/${uid}/installments/${installment.id}`), {
        paidMonths: nextPaid,
        nextDueDate: nextDate,
        updatedAt: serverTimestamp(),
      });

      let createdTx: Transaction | null = null;
      if (shouldRecordToLedger) {
        const txId = generateDocId();
        const txTitle = clampStr(
          `${installment.title} (${nextPaid}/${installment.totalMonths} Taksit · ${formatMonthLabel(safePeriod)})`,
          BLUEPRINT_LIMITS.descriptionMax,
          installment.title,
        );
        const txCategory = clampStr(
          installment.category || 'Diğer',
          BLUEPRINT_LIMITS.categoryMax,
          'Diğer',
        );
        const txPayload = {
          ownerId: uid,
          type: 'expense' as const,
          title: txTitle,
          category: txCategory,
          amount: finalAmount,
          date: safeDate,
          accountId: safeAccountId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, `users/${uid}/transactions/${txId}`), txPayload);
        createdTx = { ...txPayload, id: txId };
      } else if (safeAccountId) {
        const targetAcc = accounts.find((a) => a.id === safeAccountId);
        if (targetAcc) {
          batch.update(doc(db, `users/${uid}/accounts/${targetAcc.id}`), {
            openingBalance: Number((targetAcc.openingBalance - finalAmount).toFixed(2)),
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        pushToast(
          shouldRecordToLedger
            ? `${installment.title} (${nextPaid}/${installment.totalMonths}) — ${formatMonthLabel(safePeriod)} dönemi için ${formatTRY(finalAmount)} ödendi ve Gelir / Gider'e işlendi.`
            : `${installment.title} için ${nextPaid}/${installment.totalMonths} taksit (${formatMonthLabel(safePeriod)}) ödendi.`,
        );
        if (createdTx) {
          checkBudgetQuotaForMonth(safeDate.slice(0, 7), expenses, [...transactions, createdTx]);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/installments/${installment.id}`);
      }
    },
    [requireUid, accounts, expenses, transactions, checkBudgetQuotaForMonth, pushToast],
  );

  const deleteInstallment = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/installments/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Taksit planı silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const saveCategory = useCallback(
    async (data: Omit<Category, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/categories/${id}`;
      const payload = {
        ownerId: uid,
        name: clampStr(data.name, BLUEPRINT_LIMITS.categoryMax, 'Kategori'),
        type: data.type,
        color: BLUEPRINT_LIMITS.hexColorRegex.test(data.color) ? data.color : '#10b981',
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Kategori güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast('Kategori eklendi.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/categories/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Kategori silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const loadStarterCategories = useCallback(async () => {
    const uid = requireUid();
    const existingKeys = new Set(categories.map((c) => `${c.type}:${c.name.toLocaleLowerCase('tr-TR')}`));
    const toCreate = STARTER_CATEGORIES.filter(
      (c) => !existingKeys.has(`${c.type}:${c.name.toLocaleLowerCase('tr-TR')}`),
    );
    if (toCreate.length === 0) {
      pushToast('Tüm varsayılan kategoriler zaten mevcut.', 'info');
      return;
    }
    const batch = writeBatch(db);
    for (const item of toCreate) {
      const id = generateDocId();
      batch.set(doc(db, `users/${uid}/categories/${id}`), {
        ownerId: uid,
        name: item.name,
        type: item.type,
        color: item.color,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      pushToast(`${toCreate.length} varsayılan kategori yüklendi.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/categories`);
    }
  }, [requireUid, categories, pushToast]);

  const addShoppingItems = useCallback(
    async (rawText: string) => {
      const uid = requireUid();
      const parts = rawText
        .split(',')
        .map((s) => clampStr(s, BLUEPRINT_LIMITS.shoppingItemTitleMax, ''))
        .filter(Boolean);
      if (parts.length === 0) return;

      const maxOrder = shoppingItems.reduce((m, item) => Math.max(m, item.order || 0), 0);
      const batch = writeBatch(db);
      parts.forEach((title, idx) => {
        const id = generateDocId();
        batch.set(doc(db, `users/${uid}/shoppingItems/${id}`), {
          ownerId: uid,
          title,
          checked: false,
          order: maxOrder + idx + 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/shoppingItems`);
      }
    },
    [requireUid, shoppingItems],
  );

  const toggleShoppingItem = useCallback(
    async (id: string, checked: boolean) => {
      const uid = requireUid();
      const path = `users/${uid}/shoppingItems/${id}`;
      try {
        await updateDoc(doc(db, path), {
          checked: Boolean(checked),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [requireUid],
  );

  const deleteShoppingItem = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/shoppingItems/${id}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid],
  );

  const clearCheckedShoppingItems = useCallback(async () => {
    const uid = requireUid();
    const checkedItems = shoppingItems.filter((item) => item.checked);
    if (checkedItems.length === 0) return;

    const batch = writeBatch(db);
    for (const item of checkedItems) {
      batch.delete(doc(db, `users/${uid}/shoppingItems/${item.id}`));
    }
    try {
      await batch.commit();
      pushToast(`${checkedItems.length} alınan ürün listeden silindi.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/shoppingItems`);
    }
  }, [requireUid, shoppingItems, pushToast]);

  const saveRecurringItem = useCallback(
    async (
      data: Omit<RecurringItem, 'id' | 'ownerId' | 'lastProcessedDate' | 'createdAt' | 'updatedAt'>,
      existingId?: string,
    ) => {
      const uid = requireUid();
      const id = existingId ? sanitizeId(existingId) : generateDocId();
      const path = `users/${uid}/recurringItems/${id}`;
      const type = data.type === 'income' ? 'income' : 'expense';
      const paymentMethod = type === 'expense' && data.paymentMethod === 'card' ? 'card' : 'account';
      const rawAmount = Number(data.amount);
      const safeAmount = Number.isFinite(rawAmount) && rawAmount > 0 ? Number(rawAmount.toFixed(2)) : 0;
      const payload = {
        ownerId: uid,
        title: clampStr(data.title, BLUEPRINT_LIMITS.recurringTitleMax, 'Sabit Ödeme'),
        type,
        category: clampStr(data.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
        amount: safeAmount,
        paymentMethod,
        accountId: paymentMethod === 'account' ? sanitizeId(data.accountId) : '',
        cardId: paymentMethod === 'card' ? sanitizeId(data.cardId) : '',
        dayOfMonth: Math.min(31, Math.max(1, Math.round(Number(data.dayOfMonth) || 1))),
        nextDueDate: BLUEPRINT_LIMITS.dateRegex.test(data.nextDueDate)
          ? data.nextDueDate
          : getTodayDateStr(),
        isActive: Boolean(data.isActive),
        lastProcessedDate: '',
        note: clampStr(data.note, BLUEPRINT_LIMITS.noteMax, ''),
        updatedAt: serverTimestamp(),
      };

      try {
        if (existingId) {
          const { ownerId: _o, lastProcessedDate: _l, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Sabit ödeme güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast('Sabit ödeme eklendi.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const toggleRecurringActive = useCallback(
    async (id: string, isActive: boolean) => {
      const uid = requireUid();
      const path = `users/${uid}/recurringItems/${id}`;
      try {
        await updateDoc(doc(db, path), {
          isActive: Boolean(isActive),
          updatedAt: serverTimestamp(),
        });
        pushToast(isActive ? 'Sabit ödeme aktifleştirildi.' : 'Sabit ödeme duraklatıldı.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const processRecurringItem = useCallback(
    async (item: RecurringItem, options?: ProcessRecurringOptions): Promise<boolean> => {
      const uid = requireUid();
      const rawAmount = options?.amount !== undefined ? Number(options.amount) : Number(item.amount);
      const finalAmount = Number.isFinite(rawAmount) ? Number(rawAmount.toFixed(2)) : 0;

      if (finalAmount <= 0) {
        pushToast('Lütfen geçerli bir tutar girin.', 'error');
        return false;
      }

      const today = getTodayDateStr();
      const baseDueDate = BLUEPRINT_LIMITS.dateRegex.test(item.nextDueDate)
        ? item.nextDueDate
        : today;
      const nextDueDate = advanceRecurringDate(baseDueDate, item.dayOfMonth);

      const channel =
        item.type === 'income'
          ? 'cash'
          : options?.channel || (item.paymentMethod === 'card' ? 'card' : 'cash');

      const targetCardId = sanitizeId(options?.cardId ?? item.cardId);
      const targetAccountId = sanitizeId(options?.accountId ?? item.accountId);

      if (item.type === 'expense' && channel === 'card' && !targetCardId) {
        pushToast('Lütfen harcama için bir kredi kartı seçin.', 'error');
        return false;
      }
      if (item.type === 'expense' && channel === 'bank' && !targetAccountId) {
        pushToast('Lütfen bir banka hesabı seçin.', 'error');
        return false;
      }

      const batch = writeBatch(db);
      batch.update(doc(db, `users/${uid}/recurringItems/${item.id}`), {
        nextDueDate,
        lastProcessedDate: today,
        updatedAt: serverTimestamp(),
      });

      let createdExpense: Expense | null = null;
      let quotaMonth = today.slice(0, 7) || getCurrentMonthKey();

      if (item.type === 'expense') {
        const expId = generateDocId();
        const isCard = channel === 'card';
        const card = isCard ? creditCards.find((c) => c.id === targetCardId) : undefined;
        const cutoff = card?.cutoffDay || 23;
        const day = Number(today.slice(8, 10)) || 1;
        const baseMonth = today.slice(0, 7) || getCurrentMonthKey();
        const dueMonth = isCard && day > cutoff ? addMonths(baseMonth, 1) : baseMonth;
        quotaMonth = dueMonth;

        const expPayload = {
          ownerId: uid,
          description: clampStr(item.title, BLUEPRINT_LIMITS.descriptionMax, 'Sabit Ödeme'),
          paymentMethod: (isCard ? 'card' : 'cash') as 'card' | 'cash',
          cardId: isCard ? targetCardId : '',
          accountId: isCard ? '' : targetAccountId,
          payerPersonId: '',
          personId: '',
          amount: finalAmount,
          pointsUsed: false,
          statementAmount: finalAmount,
          category: clampStr(item.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
          date: today,
          installmentCount: 1,
          dueMonth,
          isPersonal: true,
          isPaid: false,
          entryType: 'expense' as const,
          refundOfExpenseId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, `users/${uid}/expenses/${expId}`), expPayload);
        createdExpense = { ...expPayload, id: expId };
      } else {
        const txId = generateDocId();
        const txPayload = {
          ownerId: uid,
          type: 'income' as const,
          title: clampStr(item.title, BLUEPRINT_LIMITS.descriptionMax, 'Sabit Gelir'),
          category: clampStr(item.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
          amount: finalAmount,
          date: today,
          accountId: targetAccountId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, `users/${uid}/transactions/${txId}`), txPayload);
      }

      try {
        await batch.commit();
        pushToast(
          item.type === 'expense'
            ? `${item.title} (${formatTRY(finalAmount)}) giderlere işlendi.`
            : `${item.title} (${formatTRY(finalAmount)}) gelirlere işlendi.`,
        );
        if (createdExpense) {
          checkBudgetQuotaForMonth(quotaMonth, [...expenses, createdExpense], transactions);
        }
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/recurringItems/${item.id}`);
        return false;
      }
    },
    [requireUid, creditCards, expenses, transactions, checkBudgetQuotaForMonth, pushToast],
  );

  const addVariableBillTemplates = useCallback(async () => {
    const uid = requireUid();
    const defaults = [
      { title: 'Elektrik Faturası', dayOfMonth: 15 },
      { title: 'Doğalgaz Faturası', dayOfMonth: 18 },
      { title: 'Su Faturası', dayOfMonth: 20 },
      { title: 'İnternet Faturası', dayOfMonth: 10 },
      { title: 'Cep Telefonu Faturası', dayOfMonth: 22 },
    ];
    const existingTitles = new Set(
      recurringItems.map((r) => r.title.trim().toLocaleLowerCase('tr-TR')),
    );
    const toCreate = defaults.filter(
      (d) => !existingTitles.has(d.title.toLocaleLowerCase('tr-TR')),
    );
    if (toCreate.length === 0) {
      pushToast('Standart fatura kalemleri zaten listenizde mevcut.', 'info');
      return;
    }

    const batch = writeBatch(db);
    for (const tpl of toCreate) {
      const id = generateDocId();
      const occ = getNextDayOccurrence(tpl.dayOfMonth);
      batch.set(doc(db, `users/${uid}/recurringItems/${id}`), {
        ownerId: uid,
        title: tpl.title,
        type: 'expense',
        category: 'Fatura',
        amount: 0,
        paymentMethod: 'account',
        accountId: '',
        cardId: '',
        dayOfMonth: tpl.dayOfMonth,
        nextDueDate: occ.dateStr,
        isActive: true,
        lastProcessedDate: '',
        note: 'Değişken tutarlı fatura',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      pushToast(`${toCreate.length} fatura kalemi tutarları boş olarak eklendi.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/recurringItems`);
    }
  }, [requireUid, recurringItems, pushToast]);

  const deleteRecurringItem = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/recurringItems/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Sabit ödeme silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
  );

  const restoreBackupBundle = useCallback(
    async (bundle: BackupBundle, replaceExisting: boolean) => {
      const uid = requireUid();
      const ops: Array<{ type: 'set' | 'delete'; path: string; data?: Record<string, unknown> }> = [];

      if (replaceExisting) {
        const existingMap: [string, { id: string }[]][] = [
          ['accounts', accounts],
          ['creditCards', creditCards],
          ['people', people],
          ['expenses', expenses],
          ['transactions', transactions],
          ['collections', collections],
          ['cardPayments', cardPayments],
          ['installments', installments],
          ['categories', categories],
        ];
        if (bundle.shoppingItems !== undefined) {
          existingMap.push(['shoppingItems', shoppingItems]);
        }
        if (bundle.recurringItems !== undefined) {
          existingMap.push(['recurringItems', recurringItems]);
        }
        for (const [col, list] of existingMap) {
          for (const item of list) {
            ops.push({ type: 'delete', path: `users/${uid}/${col}/${item.id}` });
          }
        }
      }

      const enqueueSet = <T extends { id: string }>(col: string, list: T[]) => {
        for (const item of list) {
          const safeId = sanitizeId(item.id) || generateDocId();
          const { id: _id, ...rest } = item;
          ops.push({
            type: 'set',
            path: `users/${uid}/${col}/${safeId}`,
            data: {
              ...rest,
              ownerId: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }
      };

      enqueueSet('accounts', bundle.accounts);
      enqueueSet('creditCards', bundle.creditCards);
      enqueueSet('people', bundle.people);
      enqueueSet(
        'expenses',
        bundle.expenses.map((e) => {
          const count = Math.min(60, Math.max(1, Math.round(Number(e.installmentCount) || 1)));
          return {
            ...e,
            installmentCount: count,
            installmentAmounts: sanitizeInstallmentAmounts(e.installmentAmounts, count),
            personSinglePayment: Boolean(e.personSinglePayment && count > 1 && sanitizeId(e.personId)),
          };
        }),
      );
      enqueueSet('transactions', bundle.transactions);
      enqueueSet(
        'collections',
        bundle.collections.map((c) => ({
          ...c,
          direction: c.direction === 'payment' ? 'payment' : 'collection',
          periodMonth: BLUEPRINT_LIMITS.monthRegex.test(c.periodMonth)
            ? c.periodMonth
            : c.date.slice(0, 7),
        })),
      );
      enqueueSet('cardPayments', bundle.cardPayments);
      enqueueSet('installments', bundle.installments);
      enqueueSet('categories', bundle.categories);
      if (bundle.shoppingItems && bundle.shoppingItems.length > 0) {
        enqueueSet('shoppingItems', bundle.shoppingItems);
      }
      if (bundle.recurringItems && bundle.recurringItems.length > 0) {
        enqueueSet('recurringItems', bundle.recurringItems);
      }

      for (let i = 0; i < ops.length; i += 400) {
        const chunk = ops.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const op of chunk) {
          const ref = doc(db, op.path);
          if (op.type === 'delete') {
            batch.delete(ref);
          } else if (op.data) {
            batch.set(ref, op.data);
          }
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        }
      }

      if (bundle.budgetSettings) {
        await saveBudgetSettings(bundle.budgetSettings);
      }

      pushToast('Yedek dosyası başarıyla geri yüklendi.');
    },
    [
      requireUid,
      accounts,
      creditCards,
      people,
      expenses,
      transactions,
      collections,
      cardPayments,
      installments,
      categories,
      shoppingItems,
      recurringItems,
      saveBudgetSettings,
      pushToast,
    ],
  );

  const value: FinansContextValue = {
    user,
    authLoading,
    dataLoading,
    activePage,
    setActivePage,
    periodPreset,
    setPeriodPreset,
    anchorMonth,
    setAnchorMonth,
    accounts,
    creditCards,
    people,
    expenses,
    transactions,
    collections,
    cardPayments,
    installments,
    categories,
    accountBalances,
    cardMetricsMap,
    personMetricsMap,
    upcomingPayments,
    mergedLedgerItems,
    toasts,
    pushToast,
    dismissToast,
    budgetSettings,
    saveBudgetSettings,
    signInWithGoogle,
    logout,
    saveAccount,
    deleteAccount,
    saveCreditCard,
    deleteCreditCard,
    linkCardsSharedLimit,
    unlinkCardSharedLimit,
    savePerson,
    deletePerson,
    saveExpense,
    saveSplitExpense,
    saveRefundExpense,
    bulkImportExpenses,
    toggleExpensePaid,
    bulkSetExpensesPaid,
    bulkDeleteExpenses,
    deleteExpense,
    saveTransaction,
    transferBetweenAccounts,
    bulkImportTransactions,
    deleteTransaction,
    saveCollection,
    deleteCollection,
    saveCardPayment,
    deleteCardPayment,
    saveInstallment,
    payInstallmentMonth,
    deleteInstallment,
    saveCategory,
    deleteCategory,
    loadStarterCategories,
    shoppingItems,
    addShoppingItems,
    toggleShoppingItem,
    deleteShoppingItem,
    clearCheckedShoppingItems,
    recurringItems,
    saveRecurringItem,
    toggleRecurringActive,
    processRecurringItem,
    addVariableBillTemplates,
    deleteRecurringItem,
    restoreBackupBundle,
  };

  return <FinansContext.Provider value={value}>{children}</FinansContext.Provider>;
}

export function useFinans(): FinansContextValue {
  const ctx = useContext(FinansContext);
  if (!ctx) throw new Error('useFinans must be used inside FinansProvider');
  return ctx;
}
