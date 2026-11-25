import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
  CardPayment,
  Category,
  CategoryType,
  CollectionEntry,
  ComputedCardMetrics,
  ComputedPersonMetrics,
  CreditCard,
  Expense,
  InstallmentPlan,
  LedgerDisplayItem,
  PageId,
  PeriodPreset,
  Person,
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
  daysBetweenToday,
  generateDocId,
  getCurrentMonthKey,
  getExpenseInstallmentSlices,
  getNextDayOccurrence,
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
  bulkImportExpenses: (items: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]) => Promise<void>;
  toggleExpensePaid: (id: string, isPaid: boolean) => Promise<void>;
  bulkSetExpensesPaid: (ids: string[], isPaid: boolean) => Promise<void>;
  bulkDeleteExpenses: (ids: string[]) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;

  saveTransaction: (data: Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  bulkImportTransactions: (items: Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;

  saveCollection: (data: Omit<CollectionEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;

  saveCardPayment: (data: Omit<CardPayment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteCardPayment: (id: string) => Promise<void>;

  saveInstallment: (data: Omit<InstallmentPlan, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  payInstallmentMonth: (installment: InstallmentPlan, payFromAccountId?: string) => Promise<void>;
  deleteInstallment: (id: string) => Promise<void>;

  saveCategory: (data: Omit<Category, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  loadStarterCategories: () => Promise<void>;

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

export function FinansProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [activePage, setActivePage] = useState<PageId>('overview');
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
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    setDataLoading(true);
    const uid = user.uid;
    let readyCount = 0;
    const markReady = () => {
      readyCount += 1;
      if (readyCount >= 9) {
        setDataLoading(false);
      }
    };

    const subscribeCol = <T extends { id: string; date?: string }>(
      subPath: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortMode: 'date_desc' | 'none' = 'none',
    ) => {
      const fullPath = `users/${uid}/${subPath}`;
      const q = query(collection(db, fullPath), where('ownerId', '==', uid));
      return onSnapshot(
        q,
        (snapshot) => {
          const rows = snapshot.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id } as T));
          if (sortMode === 'date_desc') {
            rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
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

    const unsubs = [
      subscribeCol<Account>('accounts', setAccounts),
      subscribeCol<CreditCard>('creditCards', setCreditCards),
      subscribeCol<Person>('people', setPeople),
      subscribeCol<Expense>('expenses', setExpenses, 'date_desc'),
      subscribeCol<Transaction>('transactions', setTransactions, 'date_desc'),
      subscribeCol<CollectionEntry>('collections', setCollections, 'date_desc'),
      subscribeCol<CardPayment>('cardPayments', setCardPayments, 'date_desc'),
      subscribeCol<InstallmentPlan>('installments', setInstallments),
      subscribeCol<Category>('categories', setCategories),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user]);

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
      map[col.accountId] += col.amount;
    }
    for (const exp of expenses) {
      if (exp.paymentMethod === 'cash' && exp.accountId && exp.accountId in map) {
        const effective = exp.pointsUsed ? exp.statementAmount : exp.amount;
        map[exp.accountId] -= effective;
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
      const personExpenses = expenses.filter((e) => e.personId === person.id);
      const totalSpent = personExpenses.reduce(
        (sum, e) => sum + (e.pointsUsed ? e.statementAmount : e.amount),
        0,
      );
      let periodSpent = 0;
      let periodTransactionCount = 0;
      for (const exp of personExpenses) {
        const slices = getExpenseInstallmentSlices(exp).filter((s) =>
          isMonthInPeriod(s.dueMonth, periodPreset, anchorMonth),
        );
        if (slices.length > 0) {
          periodTransactionCount += 1;
          periodSpent += slices.reduce((s, sl) => s + sl.amount, 0);
        }
      }
      const personCollections = collections.filter((c) => c.personId === person.id);
      const totalCollected = personCollections.reduce((sum, c) => sum + c.amount, 0);
      const periodCollected = personCollections
        .filter((c) => isMonthInPeriod(c.periodMonth || c.date.slice(0, 7), periodPreset, anchorMonth))
        .reduce((sum, c) => sum + c.amount, 0);

      result[person.id] = {
        person,
        totalSpent: Number(totalSpent.toFixed(2)),
        totalCollected: Number(totalCollected.toFixed(2)),
        remainingReceivable: Number(Math.max(0, totalSpent - totalCollected).toFixed(2)),
        transactionCount: personExpenses.length,
        periodSpent: Number(periodSpent.toFixed(2)),
        periodCollected: Number(periodCollected.toFixed(2)),
        periodRemaining: Number((periodSpent - periodCollected).toFixed(2)),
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
    items.sort((a, b) => a.daysLeft - b.daysLeft);
    return items;
  }, [creditCards, cardMetricsMap, installments]);

  const mergedLedgerItems = useMemo(() => {
    const items: LedgerDisplayItem[] = [];
    for (const tx of transactions) {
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
      const amount = Math.max(0.01, Number(data.amount) || 0.01);
      const pointsUsed = Boolean(data.pointsUsed);
      const statementAmount = pointsUsed ? Math.max(0, Number(data.statementAmount) || 0) : amount;

      const payload = {
        ownerId: uid,
        description: clampStr(data.description, BLUEPRINT_LIMITS.descriptionMax, 'Harcama'),
        paymentMethod: data.paymentMethod === 'cash' ? 'cash' : 'card',
        cardId: data.paymentMethod === 'card' ? sanitizeId(data.cardId) : '',
        accountId: data.paymentMethod === 'cash' ? sanitizeId(data.accountId) : '',
        personId: sanitizeId(data.personId),
        amount,
        pointsUsed,
        statementAmount,
        category: clampStr(data.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
        date: BLUEPRINT_LIMITS.dateRegex.test(data.date) ? data.date : getTodayDateStr(),
        installmentCount: Math.min(60, Math.max(1, Math.round(Number(data.installmentCount) || 1))),
        dueMonth: BLUEPRINT_LIMITS.monthRegex.test(data.dueMonth) ? data.dueMonth : getCurrentMonthKey(),
        isPersonal: Boolean(data.isPersonal),
        isPaid: Boolean(data.isPaid),
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          const { ownerId: _o, ...updateFields } = payload;
          await updateDoc(doc(db, path), updateFields);
          pushToast('Harcama güncellendi.');
        } else {
          await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
          pushToast('Harcama eklendi.');
        }
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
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

      entries.forEach((entry, idx) => {
        const isLast = idx === entries.length - 1;
        const entryStatement = pointsUsed
          ? isLast
            ? Number(Math.max(0, totalStatement - allocatedStatement).toFixed(2))
            : Number((entry.amount * ratio).toFixed(2))
          : entry.amount;
        allocatedStatement += entryStatement;

        const id = generateDocId();
        const desc = clampStr(
          `${baseData.description.trim()} (${entry.labelSuffix})`,
          BLUEPRINT_LIMITS.descriptionMax,
          'Harcama',
        );

        batch.set(doc(db, `users/${uid}/expenses/${id}`), {
          ownerId: uid,
          description: desc,
          paymentMethod: baseData.paymentMethod === 'cash' ? 'cash' : 'card',
          cardId: baseData.paymentMethod === 'card' ? sanitizeId(baseData.cardId) : '',
          accountId: baseData.paymentMethod === 'cash' ? sanitizeId(baseData.accountId) : '',
          personId: entry.personId,
          amount: entry.amount,
          pointsUsed,
          statementAmount: entryStatement,
          category: clampStr(baseData.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
          date: BLUEPRINT_LIMITS.dateRegex.test(baseData.date) ? baseData.date : getTodayDateStr(),
          installmentCount: Math.min(60, Math.max(1, Math.round(Number(baseData.installmentCount) || 1))),
          dueMonth: BLUEPRINT_LIMITS.monthRegex.test(baseData.dueMonth) ? baseData.dueMonth : getCurrentMonthKey(),
          isPersonal: entry.isPersonal,
          isPaid: Boolean(baseData.isPaid),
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
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/expenses`);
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
          batch.set(doc(db, `users/${uid}/expenses/${id}`), {
            ownerId: uid,
            description: clampStr(item.description, BLUEPRINT_LIMITS.descriptionMax, 'Harcama'),
            paymentMethod: item.paymentMethod === 'cash' ? 'cash' : 'card',
            cardId: item.paymentMethod === 'card' ? sanitizeId(item.cardId) : '',
            accountId: item.paymentMethod === 'cash' ? sanitizeId(item.accountId) : '',
            personId: sanitizeId(item.personId),
            amount,
            pointsUsed: Boolean(item.pointsUsed),
            statementAmount: item.pointsUsed ? Math.max(0, Number(item.statementAmount) || 0) : amount,
            category: clampStr(item.category, BLUEPRINT_LIMITS.categoryMax, 'Diğer'),
            date: BLUEPRINT_LIMITS.dateRegex.test(item.date) ? item.date : getTodayDateStr(),
            installmentCount: Math.min(60, Math.max(1, Math.round(Number(item.installmentCount) || 1))),
            dueMonth: BLUEPRINT_LIMITS.monthRegex.test(item.dueMonth) ? item.dueMonth : getCurrentMonthKey(),
            isPersonal: Boolean(item.isPersonal),
            isPaid: Boolean(item.isPaid),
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
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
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
    async (data: Omit<CollectionEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const uid = requireUid();
      const id = generateDocId();
      const path = `users/${uid}/collections/${id}`;
      const safeDate = BLUEPRINT_LIMITS.dateRegex.test(data.date) ? data.date : getTodayDateStr();
      const safePeriod = BLUEPRINT_LIMITS.monthRegex.test(data.periodMonth)
        ? data.periodMonth
        : safeDate.slice(0, 7);
      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          personId: sanitizeId(data.personId),
          amount: Math.max(0.01, Number(data.amount) || 0.01),
          date: safeDate,
          periodMonth: safePeriod,
          note: clampStr(data.note, BLUEPRINT_LIMITS.noteMax, ''),
          accountId: sanitizeId(data.accountId),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('Tahsilat kaydedildi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [requireUid, pushToast],
  );

  const deleteCollection = useCallback(
    async (id: string) => {
      const uid = requireUid();
      const path = `users/${uid}/collections/${id}`;
      try {
        await deleteDoc(doc(db, path));
        pushToast('Tahsilat silindi.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [requireUid, pushToast],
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
    async (installment: InstallmentPlan, payFromAccountId?: string) => {
      const uid = requireUid();
      if (installment.paidMonths >= installment.totalMonths) return;

      const batch = writeBatch(db);
      const nextPaid = installment.paidMonths + 1;
      const nextDate = addMonthsToDate(installment.nextDueDate, 1);
      batch.update(doc(db, `users/${uid}/installments/${installment.id}`), {
        paidMonths: nextPaid,
        nextDueDate: nextDate,
        updatedAt: serverTimestamp(),
      });

      if (payFromAccountId) {
        const targetAcc = accounts.find((a) => a.id === payFromAccountId);
        if (targetAcc) {
          batch.update(doc(db, `users/${uid}/accounts/${targetAcc.id}`), {
            openingBalance: Number((targetAcc.openingBalance - installment.monthlyAmount).toFixed(2)),
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        pushToast(`${installment.title} için ${nextPaid}/${installment.totalMonths} taksit ödendi.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/installments/${installment.id}`);
      }
    },
    [requireUid, accounts, pushToast],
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
      enqueueSet('expenses', bundle.expenses);
      enqueueSet('transactions', bundle.transactions);
      enqueueSet(
        'collections',
        bundle.collections.map((c) => ({
          ...c,
          periodMonth: BLUEPRINT_LIMITS.monthRegex.test(c.periodMonth)
            ? c.periodMonth
            : c.date.slice(0, 7),
        })),
      );
      enqueueSet('cardPayments', bundle.cardPayments);
      enqueueSet('installments', bundle.installments);
      enqueueSet('categories', bundle.categories);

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
    bulkImportExpenses,
    toggleExpensePaid,
    bulkSetExpensesPaid,
    bulkDeleteExpenses,
    deleteExpense,
    saveTransaction,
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
    restoreBackupBundle,
  };

  return <FinansContext.Provider value={value}>{children}</FinansContext.Provider>;
}

export function useFinans(): FinansContextValue {
  const ctx = useContext(FinansContext);
  if (!ctx) throw new Error('useFinans must be used inside FinansProvider');
  return ctx;
}
