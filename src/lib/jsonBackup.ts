import {
  Account,
  BLUEPRINT_LIMITS,
  BudgetScope,
  CardPayment,
  Category,
  CollectionEntry,
  CreditCard,
  Expense,
  InstallmentPlan,
  MonthlyBudgetSettings,
  Person,
  RecurringItem,
  ShoppingItem,
  Transaction,
} from '../types/finance';
import { BackupBundle } from './excel';
import { getCurrentMonthKey, getTodayDateStr } from './format';

export interface JsonBackupPayload {
  app: 'FinansTakip';
  version: 1;
  exportedAt: string;
  data: BackupBundle;
}

function sanitizeId(raw: unknown): string {
  const s = String(raw ?? '').trim().slice(0, BLUEPRINT_LIMITS.idMax);
  return BLUEPRINT_LIMITS.idRegex.test(s) ? s : '';
}

function normalizeDate(raw: unknown): string {
  const s = String(raw ?? '').trim();
  return BLUEPRINT_LIMITS.dateRegex.test(s) ? s : getTodayDateStr();
}

function normalizeMonth(raw: unknown, fallbackDate: string): string {
  const s = String(raw ?? '').trim();
  if (BLUEPRINT_LIMITS.monthRegex.test(s)) return s;
  const fromDate = fallbackDate.slice(0, 7);
  return BLUEPRINT_LIMITS.monthRegex.test(fromDate) ? fromDate : getCurrentMonthKey();
}

function stripFirestoreMeta<T extends { ownerId?: unknown; createdAt?: unknown; updatedAt?: unknown }>(
  rows: T[],
) {
  return rows.map(({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest);
}

export function exportJsonBackup(params: {
  accounts: Account[];
  creditCards: CreditCard[];
  people: Person[];
  expenses: Expense[];
  transactions: Transaction[];
  collections: CollectionEntry[];
  cardPayments: CardPayment[];
  installments: InstallmentPlan[];
  categories: Category[];
  shoppingItems: ShoppingItem[];
  recurringItems: RecurringItem[];
  budgetSettings: MonthlyBudgetSettings;
}): void {
  const payload: JsonBackupPayload = {
    app: 'FinansTakip',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      accounts: stripFirestoreMeta(params.accounts),
      creditCards: stripFirestoreMeta(params.creditCards),
      people: stripFirestoreMeta(params.people),
      expenses: stripFirestoreMeta(params.expenses),
      transactions: stripFirestoreMeta(params.transactions),
      collections: stripFirestoreMeta(params.collections),
      cardPayments: stripFirestoreMeta(params.cardPayments),
      installments: stripFirestoreMeta(params.installments),
      categories: stripFirestoreMeta(params.categories),
      shoppingItems: stripFirestoreMeta(params.shoppingItems),
      recurringItems: stripFirestoreMeta(params.recurringItems),
      budgetSettings: {
        monthlyBudgetTarget: Math.max(0, Number(params.budgetSettings.monthlyBudgetTarget) || 0),
        budgetAlertPercent: Math.min(
          99,
          Math.max(1, Math.round(Number(params.budgetSettings.budgetAlertPercent) || 80)),
        ),
        budgetScope: params.budgetSettings.budgetScope === 'all' ? 'all' : 'personal',
      },
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `FinansTakip_Yedek_${getTodayDateStr()}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function parseJsonBackup(file: File): Promise<BackupBundle> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Record<string, unknown>;
  const root =
    parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  if (!root || typeof root !== 'object') {
    throw new Error('Geçersiz JSON yapısı');
  }

  const arr = (key: string): Record<string, unknown>[] => {
    const val = root[key];
    return Array.isArray(val)
      ? val.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      : [];
  };

  const accounts = arr('accounts').map((a) => ({
    id: sanitizeId(a.id),
    name: String(a.name ?? 'Hesap').trim().slice(0, 80) || 'Hesap',
    type: (a.type === 'cash' ? 'cash' : 'bank') as Account['type'],
    openingBalance: Number.isFinite(Number(a.openingBalance)) ? Number(a.openingBalance) : 0,
    currency: 'TRY' as const,
  }));

  const creditCards = arr('creditCards').map((c) => ({
    id: sanitizeId(c.id),
    bankName: String(c.bankName ?? 'Banka').trim().slice(0, 60) || 'Banka',
    cardLabel: String(c.cardLabel ?? 'Kart').trim().slice(0, 40) || 'Kart',
    colorTheme: (['blue', 'red', 'slate', 'emerald', 'amber', 'violet'].includes(String(c.colorTheme))
      ? c.colorTheme
      : 'blue') as CreditCard['colorTheme'],
    limit: Math.max(0, Number(c.limit) || 0),
    cutoffDay: Math.min(31, Math.max(1, Math.round(Number(c.cutoffDay) || 1))),
    dueDay: Math.min(31, Math.max(1, Math.round(Number(c.dueDay) || 10))),
    sharedLimitGroupId: sanitizeId(c.sharedLimitGroupId),
  }));

  const people = arr('people').map((p) => ({
    id: sanitizeId(p.id),
    name: String(p.name ?? 'Kişi').trim().slice(0, 80) || 'Kişi',
    relation: String(p.relation ?? '').trim().slice(0, 60),
    avatarColor: (['emerald', 'blue', 'pink', 'orange', 'violet', 'teal', 'slate'].includes(
      String(p.avatarColor),
    )
      ? p.avatarColor
      : 'emerald') as Person['avatarColor'],
    openingBalance: Number.isFinite(Number(p.openingBalance)) ? Number(p.openingBalance) : 0,
  }));

  const expenses = arr('expenses').map((e) => {
    const date = normalizeDate(e.date);
    const amount = Math.max(0.01, Number(e.amount) || 1);
    const pointsUsed = Boolean(e.pointsUsed);
    const installmentCount = Math.min(60, Math.max(1, Math.round(Number(e.installmentCount) || 1)));
    const rawCustom = Array.isArray(e.installmentAmounts) ? e.installmentAmounts : [];
    const installmentAmounts =
      installmentCount > 1 && rawCustom.length === installmentCount
        ? rawCustom.map((v) => Math.max(0, Number((Number(v) || 0).toFixed(2))))
        : [];
    const paymentMethod: Expense['paymentMethod'] =
      e.paymentMethod === 'cash'
        ? 'cash'
        : e.paymentMethod === 'person'
        ? 'person'
        : 'card';
    return {
      id: sanitizeId(e.id),
      description: String(e.description ?? 'Harcama').trim().slice(0, 160) || 'Harcama',
      paymentMethod,
      cardId: paymentMethod === 'card' ? sanitizeId(e.cardId) : '',
      accountId: paymentMethod === 'cash' ? sanitizeId(e.accountId) : '',
      payerPersonId: paymentMethod === 'person' ? sanitizeId(e.payerPersonId) : '',
      personId: sanitizeId(e.personId),
      amount,
      pointsUsed,
      statementAmount: pointsUsed ? Math.max(0, Number(e.statementAmount) || 0) : amount,
      category: String(e.category ?? 'Diğer').trim().slice(0, 60) || 'Diğer',
      date,
      installmentCount,
      installmentAmounts,
      personSinglePayment: Boolean(e.personSinglePayment && installmentCount > 1 && sanitizeId(e.personId)),
      dueMonth: normalizeMonth(e.dueMonth, date),
      isPersonal: Boolean(e.isPersonal),
      isPaid: Boolean(e.isPaid),
      entryType: (e.entryType === 'refund' ? 'refund' : 'expense') as Expense['entryType'],
      refundOfExpenseId: sanitizeId(e.refundOfExpenseId),
    };
  });

  const transactions = arr('transactions').map((t) => ({
    id: sanitizeId(t.id),
    type: (t.type === 'expense' ? 'expense' : 'income') as Transaction['type'],
    title: String(t.title ?? 'İşlem').trim().slice(0, 160) || 'İşlem',
    category: String(t.category ?? 'Diğer').trim().slice(0, 60) || 'Diğer',
    amount: Math.max(0.01, Number(t.amount) || 1),
    date: normalizeDate(t.date),
    accountId: sanitizeId(t.accountId),
  }));

  const collections = arr('collections')
    .map((c) => {
      const date = normalizeDate(c.date);
      const personId = sanitizeId(c.personId);
      if (!personId) return null;
      return {
        id: sanitizeId(c.id),
        personId,
        direction: (c.direction === 'payment' ? 'payment' : 'collection') as CollectionEntry['direction'],
        amount: Math.max(0.01, Number(c.amount) || 1),
        date,
        periodMonth: normalizeMonth(c.periodMonth, date),
        note: String(c.note ?? '').trim().slice(0, 160),
        accountId: sanitizeId(c.accountId),
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  const cardPayments = arr('cardPayments')
    .map((cp) => {
      const cardId = sanitizeId(cp.cardId);
      if (!cardId) return null;
      return {
        id: sanitizeId(cp.id),
        cardId,
        accountId: sanitizeId(cp.accountId),
        amount: Math.max(0.01, Number(cp.amount) || 1),
        date: normalizeDate(cp.date),
        note: String(cp.note ?? '').trim().slice(0, 160),
      };
    })
    .filter((cp): cp is NonNullable<typeof cp> => cp !== null);

  const installments = arr('installments').map((ins) => {
    const totalMonths = Math.min(240, Math.max(1, Math.round(Number(ins.totalMonths) || 1)));
    const paidMonths = Math.min(totalMonths, Math.max(0, Math.round(Number(ins.paidMonths) || 0)));
    return {
      id: sanitizeId(ins.id),
      title: String(ins.title ?? 'Taksit').trim().slice(0, 100) || 'Taksit',
      subtitle: String(ins.subtitle ?? '').trim().slice(0, 100),
      category: String(ins.category ?? 'Diğer').trim().slice(0, 60) || 'Diğer',
      totalAmount: Math.max(0.01, Number(ins.totalAmount) || 1),
      monthlyAmount: Math.max(0.01, Number(ins.monthlyAmount) || 1),
      totalMonths,
      paidMonths,
      nextDueDate: normalizeDate(ins.nextDueDate),
      accountId: sanitizeId(ins.accountId),
    };
  });

  const categories = arr('categories').map((cat) => ({
    id: sanitizeId(cat.id),
    name: String(cat.name ?? 'Kategori').trim().slice(0, 60) || 'Kategori',
    type: (['expense', 'income', 'ledger_expense'].includes(String(cat.type))
      ? cat.type
      : 'expense') as Category['type'],
    color: BLUEPRINT_LIMITS.hexColorRegex.test(String(cat.color)) ? String(cat.color) : '#10b981',
  }));

  const shoppingItems = Array.isArray(root.shoppingItems)
    ? arr('shoppingItems')
        .map((s, idx) => {
          const title = String(s.title ?? '').trim().slice(0, BLUEPRINT_LIMITS.shoppingItemTitleMax);
          if (!title) return null;
          return {
            id: sanitizeId(s.id),
            title,
            checked: Boolean(s.checked),
            order: Math.max(0, Math.round(Number(s.order) || idx + 1)),
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null)
    : undefined;

  const recurringItems = Array.isArray(root.recurringItems)
    ? arr('recurringItems')
        .map((r) => {
          const title = String(r.title ?? '').trim().slice(0, BLUEPRINT_LIMITS.recurringTitleMax);
          if (!title) return null;
          const nextDueDate = normalizeDate(r.nextDueDate);
          const lastRaw = String(r.lastProcessedDate ?? '').trim();
          const lastProcessedDate = BLUEPRINT_LIMITS.dateRegex.test(lastRaw) ? lastRaw : '';
          const type: RecurringItem['type'] = r.type === 'income' ? 'income' : 'expense';
          const paymentMethod: RecurringItem['paymentMethod'] =
            type === 'expense' && r.paymentMethod === 'card' ? 'card' : 'account';
          return {
            id: sanitizeId(r.id),
            title,
            type,
            category: String(r.category ?? 'Diğer').trim().slice(0, 60) || 'Diğer',
            amount: Math.max(0, Number(r.amount) || 0),
            paymentMethod,
            accountId: paymentMethod === 'account' ? sanitizeId(r.accountId) : '',
            cardId: paymentMethod === 'card' ? sanitizeId(r.cardId) : '',
            dayOfMonth: Math.min(31, Math.max(1, Math.round(Number(r.dayOfMonth) || 1))),
            nextDueDate,
            isActive: r.isActive === undefined ? true : Boolean(r.isActive),
            lastProcessedDate,
            note: String(r.note ?? '').trim().slice(0, 160),
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null)
    : undefined;

  let budgetSettings: MonthlyBudgetSettings | undefined;
  if (root.budgetSettings && typeof root.budgetSettings === 'object') {
    const bs = root.budgetSettings as Record<string, unknown>;
    const budgetScope: BudgetScope = bs.budgetScope === 'all' ? 'all' : 'personal';
    budgetSettings = {
      monthlyBudgetTarget: Math.max(
        0,
        Number.isFinite(Number(bs.monthlyBudgetTarget))
          ? Number(Number(bs.monthlyBudgetTarget).toFixed(2))
          : 0,
      ),
      budgetAlertPercent: Math.min(
        99,
        Math.max(1, Math.round(Number(bs.budgetAlertPercent) || 80)),
      ),
      budgetScope,
    };
  }

  return {
    accounts,
    creditCards,
    people,
    expenses,
    transactions,
    collections,
    cardPayments,
    installments,
    categories,
    ...(shoppingItems !== undefined ? { shoppingItems } : {}),
    ...(recurringItems !== undefined ? { recurringItems } : {}),
    ...(budgetSettings !== undefined ? { budgetSettings } : {}),
  };
}
