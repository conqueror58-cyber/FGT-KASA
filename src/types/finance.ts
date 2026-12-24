export type AccountType = 'cash' | 'bank';
export type CardColorTheme = 'blue' | 'red' | 'slate' | 'emerald' | 'amber' | 'violet';
export type AvatarColor = 'emerald' | 'blue' | 'pink' | 'orange' | 'violet' | 'teal' | 'slate';
export type PaymentMethod = 'card' | 'cash' | 'person';
export type ExpenseEntryType = 'expense' | 'refund';
export type TransactionType = 'income' | 'expense';
export type CategoryType = 'expense' | 'income' | 'ledger_expense';
export type BudgetScope = 'personal' | 'all';
export type RecurringPaymentMethod = 'account' | 'card';
export type RecurringProcessChannel = 'card' | 'cash' | 'bank';

export interface ProcessRecurringOptions {
  amount?: number;
  channel?: RecurringProcessChannel;
  cardId?: string;
  accountId?: string;
}

export interface PayInstallmentOptions {
  accountId?: string;
  periodMonth?: string;
  date?: string;
  amount?: number;
  recordToLedger?: boolean;
}

export interface MonthlyBudgetSettings {
  monthlyBudgetTarget: number;
  budgetAlertPercent: number;
  budgetScope: BudgetScope;
}

export type PageId =
  | 'overview'
  | 'cards'
  | 'people'
  | 'expenses'
  | 'income-expense'
  | 'expense-analysis'
  | 'accounts'
  | 'installments'
  | 'recurring'
  | 'shopping-list'
  | 'settings';

export type PeriodPreset = 'this_month' | 'last_month' | 'last_3_months' | 'this_year' | 'all_time';

export const BLUEPRINT_LIMITS = {
  idMax: 128,
  idRegex: /^[a-zA-Z0-9_-]+$/,
  accountNameMax: 80,
  bankNameMax: 60,
  cardLabelMax: 40,
  personNameMax: 80,
  relationMax: 60,
  descriptionMax: 160,
  categoryMax: 60,
  shoppingItemTitleMax: 120,
  recurringTitleMax: 100,
  noteMax: 160,
  installmentTitleMax: 100,
  installmentSubtitleMax: 100,
  installmentMaxMonths: 240,
  expenseMaxInstallments: 60,
  dateRegex: /^\d{4}-\d{2}-\d{2}$/,
  monthRegex: /^\d{4}-\d{2}$/,
  hexColorRegex: /^#[0-9a-fA-F]{6}$/,
} as const;

export interface Account {
  id: string;
  ownerId: string;
  name: string;
  type: AccountType;
  openingBalance: number;
  currency: 'TRY';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreditCard {
  id: string;
  ownerId: string;
  bankName: string;
  cardLabel: string;
  colorTheme: CardColorTheme;
  limit: number;
  cutoffDay: number;
  dueDay: number;
  sharedLimitGroupId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Person {
  id: string;
  ownerId: string;
  name: string;
  relation: string;
  avatarColor: AvatarColor;
  openingBalance?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Expense {
  id: string;
  ownerId: string;
  description: string;
  paymentMethod: PaymentMethod;
  cardId: string;
  accountId: string;
  payerPersonId?: string;
  personId: string;
  amount: number;
  pointsUsed: boolean;
  statementAmount: number;
  category: string;
  date: string;
  installmentCount: number;
  installmentAmounts?: number[];
  personSinglePayment?: boolean;
  dueMonth: string;
  isPersonal: boolean;
  isPaid: boolean;
  entryType?: ExpenseEntryType;
  refundOfExpenseId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Transaction {
  id: string;
  ownerId: string;
  type: TransactionType;
  title: string;
  category: string;
  amount: number;
  date: string;
  accountId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CollectionDirection = 'collection' | 'payment';

export interface CollectionEntry {
  id: string;
  ownerId: string;
  personId: string;
  direction?: CollectionDirection;
  amount: number;
  date: string;
  periodMonth: string;
  note: string;
  accountId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CardPayment {
  id: string;
  ownerId: string;
  cardId: string;
  accountId: string;
  amount: number;
  date: string;
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InstallmentPlan {
  id: string;
  ownerId: string;
  title: string;
  subtitle: string;
  category: string;
  totalAmount: number;
  monthlyAmount: number;
  totalMonths: number;
  paidMonths: number;
  nextDueDate: string;
  accountId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  ownerId: string;
  name: string;
  type: CategoryType;
  color: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShoppingItem {
  id: string;
  ownerId: string;
  title: string;
  checked: boolean;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecurringItem {
  id: string;
  ownerId: string;
  title: string;
  type: TransactionType;
  category: string;
  amount: number;
  paymentMethod: RecurringPaymentMethod;
  accountId: string;
  cardId: string;
  dayOfMonth: number;
  nextDueDate: string;
  isActive: boolean;
  lastProcessedDate: string;
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ComputedCardMetrics {
  card: CreditCard;
  effectiveLimit: number;
  ownUsed: number;
  groupUsed: number;
  remainingLimit: number;
  currentPeriodDue: number;
  futurePeriodsDue: number;
  sharedWithCards: CreditCard[];
}

export interface ComputedPersonMetrics {
  person: Person;
  openingBalance: number;
  totalSpent: number;
  totalCollected: number;
  totalPaidToPerson: number;
  totalPaidByPerson: number;
  remainingReceivable: number;
  transactionCount: number;
  periodSpent: number;
  periodCollected: number;
  periodPaidToPerson: number;
  periodPaidByPerson: number;
  periodRemaining: number;
  periodTransactionCount: number;
}

export interface UpcomingPaymentItem {
  id: string;
  kind: 'card' | 'installment' | 'recurring';
  title: string;
  subtitle: string;
  dueDate: string;
  daysLeft: number;
  amount: number;
  targetPage: PageId;
}

export interface LedgerDisplayItem {
  id: string;
  source: 'transaction' | 'expense_slice';
  type: TransactionType;
  title: string;
  subtitle: string;
  category: string;
  amount: number;
  date: string;
  accountId: string;
  expenseId?: string;
}
