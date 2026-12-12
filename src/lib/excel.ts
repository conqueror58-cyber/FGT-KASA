import * as XLSX from 'xlsx';
import {
  Account,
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
import {
  formatDateTR,
  formatMonthLabel,
  getCurrentMonthKey,
  getSignedExpenseAmount,
  getTodayDateStr,
} from './format';

export function downloadExpensesTemplate(): void {
  const headers = [
    'Tarih (YYYY-AA-GG)',
    'Açıklama',
    'Ödeme Şekli (Kart/Nakit/Kişi)',
    'Kart veya Hesap',
    'Kişi (Opsiyonel)',
    'Tutar',
    'Ekstre Tutarı (Opsiyonel)',
    'Kategori',
    'Taksit Sayısı',
    'Vade Dönemi (YYYY-AA)',
    'Bana Ait (Evet/Hayır)',
    'Ödendi (Evet/Hayır)',
  ];
  const sampleRow = [
    getTodayDateStr(),
    'Örnek Market Alışverişi',
    'Kart',
    'K-3614',
    '',
    450,
    450,
    'Market',
    1,
    getCurrentMonthKey(),
    'Evet',
    'Hayır',
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 4, 18) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Harcamalar');
  XLSX.writeFile(wb, 'FinansTakip_Harcama_Sablonu.xlsx');
}

export function downloadTransactionsTemplate(): void {
  const headers = [
    'Tür (Gelir/Gider)',
    'Tarih (YYYY-AA-GG)',
    'Başlık',
    'Kategori',
    'Tutar',
    'Hesap (Opsiyonel)',
  ];
  const sampleRows = [
    ['Gelir', getTodayDateStr(), 'Aylık Maaş', 'Maaş', 90000, 'KUVEYTTÜRK'],
    ['Gider', getTodayDateStr(), 'İnternet Faturası', 'Fatura', 550, 'KUVEYTTÜRK'],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 4, 20) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Gelir_Gider');
  XLSX.writeFile(wb, 'FinansTakip_GelirGider_Sablonu.xlsx');
}

function normalizeDateString(raw: unknown): string {
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{2}[./]\d{2}[./]\d{4}$/.test(str)) {
    const [d, m, y] = str.split(/[./]/);
    return `${y}-${m}-${d}`;
  }
  return getTodayDateStr();
}

function parseBoolTR(raw: unknown, fallback = false): boolean {
  const str = String(raw ?? '').trim().toLocaleLowerCase('tr-TR');
  if (!str) return fallback;
  return str === 'evet' || str === 'true' || str === '1' || str === 'e' || str === 'yes';
}

function parseNum(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? '')
    .replace(/[^\d,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export async function parseExpensesExcel(
  file: File,
  cards: CreditCard[],
  accounts: Account[],
  people: Person[],
): Promise<Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const results: Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[] = [];
  for (const row of rows) {
    const description = String(
      row['Açıklama'] ?? row['Aciklama'] ?? row['description'] ?? '',
    ).trim().slice(0, 160);
    const amount = parseNum(row['Tutar'] ?? row['amount'] ?? 0);
    if (!description || amount <= 0) continue;

    const methodRaw = String(
      row['Ödeme Şekli (Kart/Nakit/Kişi)'] ??
        row['Ödeme Şekli (Kart/Nakit)'] ??
        row['Ödeme Şekli'] ??
        row['paymentMethod'] ??
        'Kart',
    )
      .trim()
      .toLocaleLowerCase('tr-TR');
    const paymentMethod: Expense['paymentMethod'] =
      methodRaw.includes('nakit') || methodRaw === 'cash'
        ? 'cash'
        : methodRaw.includes('kişi') || methodRaw.includes('kisi') || methodRaw === 'person'
        ? 'person'
        : 'card';

    const targetLabel = String(row['Kart veya Hesap'] ?? row['Kart'] ?? '').trim().toLocaleLowerCase('tr-TR');
    const matchedCard = cards.find(
      (c) =>
        c.cardLabel.toLocaleLowerCase('tr-TR') === targetLabel ||
        `${c.bankName} ${c.cardLabel}`.toLocaleLowerCase('tr-TR') === targetLabel,
    );
    const matchedAccount = accounts.find((a) => a.name.toLocaleLowerCase('tr-TR') === targetLabel);
    const matchedPayerPerson = people.find((p) => p.name.toLocaleLowerCase('tr-TR') === targetLabel);

    const personLabel = String(row['Kişi (Opsiyonel)'] ?? row['Kişi'] ?? '').trim().toLocaleLowerCase('tr-TR');
    const matchedPerson = people.find((p) => p.name.toLocaleLowerCase('tr-TR') === personLabel);

    const statementRaw = parseNum(row['Ekstre Tutarı (Opsiyonel)'] ?? row['Ekstre Tutarı'] ?? 0);
    const statementAmount = statementRaw > 0 ? statementRaw : amount;
    const pointsUsed = statementRaw > 0 && Math.abs(statementRaw - amount) > 0.001;

    const date = normalizeDateString(row['Tarih (YYYY-AA-GG)'] ?? row['Tarih'] ?? row['date']);
    const dueRaw = String(row['Vade Dönemi (YYYY-AA)'] ?? row['Vade Dönemi'] ?? '').trim();
    const dueMonth = /^\d{4}-\d{2}$/.test(dueRaw) ? dueRaw : date.slice(0, 7);
    const installmentCount = Math.min(60, Math.max(1, Math.round(parseNum(row['Taksit Sayısı'] ?? 1)) || 1));
    const category = String(row['Kategori'] ?? 'Diğer').trim().slice(0, 60) || 'Diğer';
    const isPersonal = parseBoolTR(row['Bana Ait (Evet/Hayır)'] ?? row['Bana Ait'], !matchedPerson);
    const isPaid = parseBoolTR(row['Ödendi (Evet/Hayır)'] ?? row['Ödendi'], false);

    results.push({
      description,
      paymentMethod,
      cardId: paymentMethod === 'card' ? (matchedCard?.id ?? '') : '',
      accountId: paymentMethod === 'cash' ? (matchedAccount?.id ?? '') : '',
      payerPersonId: paymentMethod === 'person' ? (matchedPayerPerson?.id ?? '') : '',
      personId: matchedPerson?.id ?? '',
      amount,
      pointsUsed,
      statementAmount,
      category,
      date,
      installmentCount,
      dueMonth,
      isPersonal,
      isPaid,
    });
  }
  return results;
}

export async function parseTransactionsExcel(
  file: File,
  accounts: Account[],
): Promise<Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const results: Omit<Transaction, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[] = [];
  for (const row of rows) {
    const title = String(row['Başlık'] ?? row['Açıklama'] ?? row['title'] ?? '').trim().slice(0, 160);
    const amount = parseNum(row['Tutar'] ?? row['amount'] ?? 0);
    if (!title || amount <= 0) continue;

    const typeRaw = String(row['Tür (Gelir/Gider)'] ?? row['Tür'] ?? row['type'] ?? 'Gelir')
      .trim()
      .toLocaleLowerCase('tr-TR');
    const type = typeRaw.includes('gider') || typeRaw === 'expense' ? 'expense' : 'income';
    const category = String(row['Kategori'] ?? (type === 'income' ? 'Maaş' : 'Diğer')).trim().slice(0, 60) || 'Diğer';
    const date = normalizeDateString(row['Tarih (YYYY-AA-GG)'] ?? row['Tarih'] ?? row['date']);
    const accLabel = String(row['Hesap (Opsiyonel)'] ?? row['Hesap'] ?? '').trim().toLocaleLowerCase('tr-TR');
    const matchedAcc = accounts.find((a) => a.name.toLocaleLowerCase('tr-TR') === accLabel);

    results.push({
      type,
      title,
      category,
      amount,
      date,
      accountId: matchedAcc?.id ?? '',
    });
  }
  return results;
}

export interface BackupBundle {
  accounts: Omit<Account, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  creditCards: Omit<CreditCard, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  people: Omit<Person, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  expenses: Omit<Expense, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  transactions: Omit<Transaction, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  collections: Omit<CollectionEntry, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  cardPayments: Omit<CardPayment, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  installments: Omit<InstallmentPlan, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  categories: Omit<Category, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  shoppingItems?: Omit<ShoppingItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  recurringItems?: Omit<RecurringItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  budgetSettings?: MonthlyBudgetSettings;
}

export function exportFullBackup(bundle: {
  accounts: Account[];
  creditCards: CreditCard[];
  people: Person[];
  expenses: Expense[];
  transactions: Transaction[];
  collections: CollectionEntry[];
  cardPayments: CardPayment[];
  installments: InstallmentPlan[];
  categories: Category[];
}): void {
  const wb = XLSX.utils.book_new();
  const stripMeta = <T extends { ownerId?: unknown; createdAt?: unknown; updatedAt?: unknown }>(rows: T[]) =>
    rows.map(({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest);

  const sheets: [string, Record<string, unknown>[]][] = [
    ['Hesaplar', stripMeta(bundle.accounts)],
    ['KrediKartlari', stripMeta(bundle.creditCards)],
    ['Kisiler', stripMeta(bundle.people)],
    ['Harcamalar', stripMeta(bundle.expenses)],
    ['GelirGider', stripMeta(bundle.transactions)],
    ['Tahsilatlar', stripMeta(bundle.collections)],
    ['KartOdemeleri', stripMeta(bundle.cardPayments)],
    ['Taksitler', stripMeta(bundle.installments)],
    ['Kategoriler', stripMeta(bundle.categories)],
  ];

  for (const [name, data] of sheets) {
    const ws = XLSX.utils.json_to_sheet(data.length > 0 ? data : [{ _bos: 'Veri yok' }]);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }

  XLSX.writeFile(wb, `FinansTakip_Yedek_${getTodayDateStr()}.xlsx`);
}

export async function parseFullBackup(file: File): Promise<BackupBundle> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  const readSheet = <T>(sheetName: string): T[] => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return [];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    return rows.filter((r) => !('_bos' in r) && typeof r.id === 'string' && String(r.id).trim().length > 0) as T[];
  };

  return {
    accounts: readSheet<Account>('Hesaplar').map((a) => ({
      id: String(a.id),
      name: String(a.name || 'Hesap').slice(0, 80),
      type: a.type === 'cash' ? 'cash' : 'bank',
      openingBalance: Number(a.openingBalance) || 0,
      currency: 'TRY',
    })),
    creditCards: readSheet<CreditCard>('KrediKartlari').map((c) => ({
      id: String(c.id),
      bankName: String(c.bankName || 'Banka').slice(0, 60),
      cardLabel: String(c.cardLabel || 'Kart').slice(0, 40),
      colorTheme: (['blue', 'red', 'slate', 'emerald', 'amber', 'violet'].includes(String(c.colorTheme))
        ? c.colorTheme
        : 'blue') as CreditCard['colorTheme'],
      limit: Math.max(0, Number(c.limit) || 0),
      cutoffDay: Math.min(31, Math.max(1, Math.round(Number(c.cutoffDay) || 1))),
      dueDay: Math.min(31, Math.max(1, Math.round(Number(c.dueDay) || 10))),
      sharedLimitGroupId: String(c.sharedLimitGroupId || ''),
    })),
    people: readSheet<Person>('Kisiler').map((p) => ({
      id: String(p.id),
      name: String(p.name || 'Kişi').slice(0, 80),
      relation: String(p.relation || '').slice(0, 60),
      avatarColor: (['emerald', 'blue', 'pink', 'orange', 'violet', 'teal', 'slate'].includes(String(p.avatarColor))
        ? p.avatarColor
        : 'emerald') as Person['avatarColor'],
      openingBalance: Number.isFinite(Number(p.openingBalance)) ? Number(p.openingBalance) : 0,
    })),
    expenses: readSheet<Expense>('Harcamalar').map((e) => ({
      id: String(e.id),
      description: String(e.description || 'Harcama').slice(0, 160),
      paymentMethod:
        e.paymentMethod === 'cash' ? 'cash' : e.paymentMethod === 'person' ? 'person' : 'card',
      cardId: String(e.cardId || ''),
      accountId: String(e.accountId || ''),
      payerPersonId: String(e.payerPersonId || ''),
      personId: String(e.personId || ''),
      amount: Math.max(0.01, Number(e.amount) || 1),
      pointsUsed: Boolean(e.pointsUsed),
      statementAmount: Math.max(0, Number(e.statementAmount) || 0),
      category: String(e.category || 'Diğer').slice(0, 60),
      date: normalizeDateString(e.date),
      installmentCount: Math.min(60, Math.max(1, Math.round(Number(e.installmentCount) || 1))),
      dueMonth: /^\d{4}-\d{2}$/.test(String(e.dueMonth)) ? String(e.dueMonth) : getCurrentMonthKey(),
      isPersonal: Boolean(e.isPersonal),
      isPaid: Boolean(e.isPaid),
      entryType: e.entryType === 'refund' ? 'refund' : 'expense',
      refundOfExpenseId: String(e.refundOfExpenseId || ''),
    })),
    transactions: readSheet<Transaction>('GelirGider').map((t) => ({
      id: String(t.id),
      type: t.type === 'expense' ? 'expense' : 'income',
      title: String(t.title || 'İşlem').slice(0, 160),
      category: String(t.category || 'Diğer').slice(0, 60),
      amount: Math.max(0.01, Number(t.amount) || 1),
      date: normalizeDateString(t.date),
      accountId: String(t.accountId || ''),
    })),
    collections: readSheet<CollectionEntry>('Tahsilatlar').map((c) => {
      const date = normalizeDateString(c.date);
      const rawPeriod = String(c.periodMonth ?? '').trim();
      return {
        id: String(c.id),
        personId: String(c.personId || ''),
        direction: c.direction === 'payment' ? 'payment' : 'collection',
        amount: Math.max(0.01, Number(c.amount) || 1),
        date,
        periodMonth: /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : date.slice(0, 7),
        note: String(c.note || '').slice(0, 160),
        accountId: String(c.accountId || ''),
      };
    }),
    cardPayments: readSheet<CardPayment>('KartOdemeleri').map((cp) => ({
      id: String(cp.id),
      cardId: String(cp.cardId || ''),
      accountId: String(cp.accountId || ''),
      amount: Math.max(0.01, Number(cp.amount) || 1),
      date: normalizeDateString(cp.date),
      note: String(cp.note || '').slice(0, 160),
    })),
    installments: readSheet<InstallmentPlan>('Taksitler').map((ins) => {
      const totalMonths = Math.min(240, Math.max(1, Math.round(Number(ins.totalMonths) || 1)));
      const paidMonths = Math.min(totalMonths, Math.max(0, Math.round(Number(ins.paidMonths) || 0)));
      return {
        id: String(ins.id),
        title: String(ins.title || 'Taksit').slice(0, 100),
        subtitle: String(ins.subtitle || '').slice(0, 100),
        category: String(ins.category || 'Diğer').slice(0, 60),
        totalAmount: Math.max(0.01, Number(ins.totalAmount) || 1),
        monthlyAmount: Math.max(0.01, Number(ins.monthlyAmount) || 1),
        totalMonths,
        paidMonths,
        nextDueDate: normalizeDateString(ins.nextDueDate),
        accountId: String(ins.accountId || ''),
      };
    }),
    categories: readSheet<Category>('Kategoriler').map((cat) => ({
      id: String(cat.id),
      name: String(cat.name || 'Kategori').slice(0, 60),
      type: (['expense', 'income', 'ledger_expense'].includes(String(cat.type))
        ? cat.type
        : 'expense') as Category['type'],
      color: /^#[0-9a-fA-F]{6}$/.test(String(cat.color)) ? String(cat.color) : '#10b981',
    })),
  };
}

function autoSizeColumns(rows: unknown[][]): { wch: number }[] {
  if (rows.length === 0) return [];
  const colCount = Math.max(...rows.map((r) => r.length));
  const widths: number[] = Array(colCount).fill(12);
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      if (len + 3 > widths[idx]) {
        widths[idx] = Math.min(len + 3, 48);
      }
    });
  }
  return widths.map((wch) => ({ wch }));
}

function sanitizeExcelSlug(text: string): string {
  return text
    .trim()
    .replace(/ğ/gi, 'g')
    .replace(/ü/gi, 'u')
    .replace(/ş/gi, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ö/gi, 'o')
    .replace(/ç/gi, 'c')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function exportExpensesToExcel(params: {
  expenses: Expense[];
  creditCards: CreditCard[];
  accounts: Account[];
  people: Person[];
}): void {
  const { expenses, creditCards, accounts, people } = params;
  const headers = [
    'Tarih',
    'Vade Dönemi',
    'Tür',
    'Açıklama',
    'Kategori',
    'Ödeme Şekli',
    'Kart / Hesap',
    'Kişi',
    'Taksit',
    'Tutar (TL)',
    'Gerçek Tutar (TL)',
  ];

  const sorted = [...expenses].sort((a, b) => b.date.localeCompare(a.date));
  let netTotal = 0;
  let realTotal = 0;

  const dataRows = sorted.map((e) => {
    const card = creditCards.find((c) => c.id === e.cardId);
    const acc = accounts.find((a) => a.id === e.accountId);
    const payerPerson = e.payerPersonId ? people.find((p) => p.id === e.payerPersonId) : undefined;
    const person = people.find((p) => p.id === e.personId);
    const isRefund = e.entryType === 'refund';
    const signedAmt = getSignedExpenseAmount(e);
    const signedReal = isRefund ? -e.amount : e.amount;
    netTotal = Number((netTotal + signedAmt).toFixed(2));
    realTotal = Number((realTotal + signedReal).toFixed(2));

    const sourceLabel =
      e.paymentMethod === 'card'
        ? card
          ? `${card.bankName} · ${card.cardLabel}`
          : 'Kredi Kartı'
        : e.paymentMethod === 'cash'
        ? acc?.name || 'Nakit'
        : payerPerson?.name || 'Kişiler';
    const personLabel = person?.name || (e.isPersonal ? 'Bana Ait' : 'Ortak');
    const installmentLabel =
      e.installmentCount > 1
        ? `${e.installmentCount} ${isRefund ? 'Dönem İade' : 'Taksit'}`
        : isRefund
        ? 'Tek İade'
        : 'Peşin';

    return [
      formatDateTR(e.date),
      formatMonthLabel(e.dueMonth),
      isRefund ? 'İade' : 'Harcama',
      e.description,
      e.category,
      e.paymentMethod === 'card'
        ? 'Kredi Kartı'
        : e.paymentMethod === 'cash'
        ? 'Nakit / Hesap'
        : 'Kişiler',
      sourceLabel,
      personLabel,
      installmentLabel,
      signedAmt,
      signedReal,
    ];
  });

  const totalRow = [
    '',
    '',
    '',
    `TOPLAM (${sorted.length} kayıt)`,
    '',
    '',
    '',
    '',
    '',
    netTotal,
    realTotal,
  ];

  const aoa = [headers, ...dataRows, [], totalRow];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = autoSizeColumns(aoa);
  XLSX.utils.book_append_sheet(wb, ws, 'Harcamalar');
  XLSX.writeFile(wb, `FinansTakip_Harcamalar_${getTodayDateStr()}.xlsx`);
}

export interface CardPeriodSliceExport {
  expense: Expense;
  sliceIndex: number;
  totalSlices: number;
  amount: number;
}

export function exportSingleCardMovementsToExcel(params: {
  card: CreditCard;
  selectedMonth: string;
  viewMode: 'period' | 'all';
  slices: CardPeriodSliceExport[];
  cardExpenses: Expense[];
  payments: CardPayment[];
  accounts: Account[];
  people: Person[];
  periodSummary: {
    rawUnpaidTotal: number;
    appliedPayment: number;
    netDue: number;
  };
  overallUsed: number;
}): void {
  const {
    card,
    selectedMonth,
    viewMode,
    slices,
    cardExpenses,
    payments,
    accounts,
    people,
    periodSummary,
    overallUsed,
  } = params;

  const wb = XLSX.utils.book_new();

  if (viewMode === 'period') {
    const headers = [
      'Tarih',
      'Dönem',
      'Tür',
      'Açıklama',
      'Kategori',
      'Kişi',
      'Taksit Dilimi',
      'Tutar (TL)',
    ];
    let periodNet = 0;
    const rows = slices.map((sl) => {
      const exp = sl.expense;
      const isRefund = exp.entryType === 'refund';
      const person = people.find((p) => p.id === exp.personId);
      const personLabel = person?.name || (exp.isPersonal ? 'Bana Ait' : 'Ortak');
      const sliceLabel =
        sl.totalSlices > 1
          ? `${sl.sliceIndex}/${sl.totalSlices} ${isRefund ? 'İade' : 'Taksit'}`
          : isRefund
          ? 'İade'
          : 'Peşin';
      periodNet = Number((periodNet + sl.amount).toFixed(2));
      return [
        formatDateTR(exp.date),
        formatMonthLabel(selectedMonth),
        isRefund ? 'İade' : 'Harcama',
        exp.description,
        exp.category,
        personLabel,
        sliceLabel,
        sl.amount,
      ];
    });

    const aoa = [
      headers,
      ...rows,
      [],
      ['', '', '', 'Dönem Hareketleri Net Toplamı', '', '', '', periodNet],
      ['', '', '', 'Döneme Mahsup Edilen Ödeme', '', '', '', -periodSummary.appliedPayment],
      ['', '', '', `${formatMonthLabel(selectedMonth)} Net Dönem Borcu`, '', '', '', periodSummary.netDue],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = autoSizeColumns(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Donem_Hareketleri');
  } else {
    const expHeaders = [
      'Tarih',
      'İlk Vade Dönemi',
      'Tür',
      'Açıklama',
      'Kategori',
      'Kişi',
      'Taksit',
      'Tutar (TL)',
    ];
    const sortedExps = [...cardExpenses].sort((a, b) => b.date.localeCompare(a.date));
    let expNet = 0;
    const expRows = sortedExps.map((exp) => {
      const isRefund = exp.entryType === 'refund';
      const signed = getSignedExpenseAmount(exp);
      expNet = Number((expNet + signed).toFixed(2));
      const person = people.find((p) => p.id === exp.personId);
      const personLabel = person?.name || (exp.isPersonal ? 'Bana Ait' : 'Ortak');
      const instLabel =
        exp.installmentCount > 1
          ? `${exp.installmentCount} ${isRefund ? 'Dönem İade' : 'Taksit'}`
          : isRefund
          ? 'İade'
          : 'Peşin';
      return [
        formatDateTR(exp.date),
        formatMonthLabel(exp.dueMonth),
        isRefund ? 'İade' : 'Harcama',
        exp.description,
        exp.category,
        personLabel,
        instLabel,
        signed,
      ];
    });
    const expAoa = [
      expHeaders,
      ...expRows,
      [],
      ['', '', '', `TOPLAM (${sortedExps.length} işlem)`, '', '', '', expNet],
    ];
    const wsExp = XLSX.utils.aoa_to_sheet(expAoa);
    wsExp['!cols'] = autoSizeColumns(expAoa);
    XLSX.utils.book_append_sheet(wb, wsExp, 'Tum_Hareketler');

    const payHeaders = ['Ödeme Tarihi', 'Açıklama', 'Ödenen Hesap', 'Tutar (TL)'];
    const sortedPays = [...payments].sort((a, b) => b.date.localeCompare(a.date));
    const payTotal = Number(sortedPays.reduce((s, p) => s + p.amount, 0).toFixed(2));
    const payRows = sortedPays.map((p) => {
      const acc = accounts.find((a) => a.id === p.accountId);
      return [
        formatDateTR(p.date),
        p.note || 'Kart Ödemesi',
        acc?.name || 'Hesaptan düşülmedi',
        p.amount,
      ];
    });
    const payAoa = [
      payHeaders,
      ...payRows,
      [],
      ['', `TOPLAM ÖDEME (${sortedPays.length} kayıt)`, '', payTotal],
    ];
    const wsPay = XLSX.utils.aoa_to_sheet(payAoa);
    wsPay['!cols'] = autoSizeColumns(payAoa);
    XLSX.utils.book_append_sheet(wb, wsPay, 'Kart_Odemeleri');

    const summaryAoa = [
      ['Kart Bilgisi', `${card.bankName} · ${card.cardLabel}`],
      ['Kart Limiti (TL)', card.limit],
      ['Net Harcama / İade Toplamı (TL)', expNet],
      ['Toplam Yapılan Kart Ödemesi (TL)', payTotal],
      ['Güncel Kalan Borç (TL)', overallUsed],
    ];
    const wsSum = XLSX.utils.aoa_to_sheet(summaryAoa);
    wsSum['!cols'] = autoSizeColumns(summaryAoa);
    XLSX.utils.book_append_sheet(wb, wsSum, 'Ozet');
  }

  const cardSlug = sanitizeExcelSlug(card.cardLabel) || 'Kart';
  const suffix = viewMode === 'period' ? selectedMonth : 'Tumu';
  XLSX.writeFile(wb, `FinansTakip_${cardSlug}_Hareketler_${suffix}_${getTodayDateStr()}.xlsx`);
}

export function exportAllCardsMovementsToExcel(params: {
  creditCards: CreditCard[];
  selectedMonth: string;
  expenses: Expense[];
  cardPayments: CardPayment[];
  accounts: Account[];
  people: Person[];
  cardSummaryRows: Array<{
    card: CreditCard;
    limit: number;
    remainingLimit: number;
    ownUsed: number;
    periodNetDue: number;
    periodSliceCount: number;
  }>;
  periodSlices: Array<CardPeriodSliceExport & { card: CreditCard }>;
}): void {
  const {
    creditCards,
    selectedMonth,
    expenses,
    cardPayments,
    accounts,
    people,
    cardSummaryRows,
    periodSlices,
  } = params;

  const wb = XLSX.utils.book_new();

  // Sheet 1: Card Summary
  const sumHeaders = [
    'Banka',
    'Kart',
    'Limit (TL)',
    'Kalan Limit (TL)',
    'Güncel Toplam Borç (TL)',
    `${formatMonthLabel(selectedMonth)} Dönem Borcu (TL)`,
    'Dönem Hareket Sayısı',
  ];
  const sumRows = cardSummaryRows.map((r) => [
    r.card.bankName,
    r.card.cardLabel,
    r.limit,
    r.remainingLimit,
    r.ownUsed,
    r.periodNetDue,
    r.periodSliceCount,
  ]);
  const totalOwnUsed = Number(cardSummaryRows.reduce((s, r) => s + r.ownUsed, 0).toFixed(2));
  const totalPeriodDue = Number(cardSummaryRows.reduce((s, r) => s + r.periodNetDue, 0).toFixed(2));
  const sumAoa = [
    sumHeaders,
    ...sumRows,
    [],
    ['TOPLAM', '', '', '', totalOwnUsed, totalPeriodDue, periodSlices.length],
  ];
  const wsSum = XLSX.utils.aoa_to_sheet(sumAoa);
  wsSum['!cols'] = autoSizeColumns(sumAoa);
  XLSX.utils.book_append_sheet(wb, wsSum, 'Kart_Ozeti');

  // Sheet 2: Selected Period Movements
  const periodHeaders = [
    'Kart',
    'Tarih',
    'Dönem',
    'Tür',
    'Açıklama',
    'Kategori',
    'Kişi',
    'Taksit Dilimi',
    'Tutar (TL)',
  ];
  let periodTotal = 0;
  const periodRows = [...periodSlices]
    .sort((a, b) => b.expense.date.localeCompare(a.expense.date))
    .map((sl) => {
      const exp = sl.expense;
      const isRefund = exp.entryType === 'refund';
      const person = people.find((p) => p.id === exp.personId);
      periodTotal = Number((periodTotal + sl.amount).toFixed(2));
      return [
        `${sl.card.bankName} · ${sl.card.cardLabel}`,
        formatDateTR(exp.date),
        formatMonthLabel(selectedMonth),
        isRefund ? 'İade' : 'Harcama',
        exp.description,
        exp.category,
        person?.name || (exp.isPersonal ? 'Bana Ait' : 'Ortak'),
        sl.totalSlices > 1
          ? `${sl.sliceIndex}/${sl.totalSlices} ${isRefund ? 'İade' : 'Taksit'}`
          : isRefund
          ? 'İade'
          : 'Peşin',
        sl.amount,
      ];
    });
  const periodAoa = [
    periodHeaders,
    ...periodRows,
    [],
    ['', '', '', '', `TOPLAM (${periodRows.length} hareket)`, '', '', '', periodTotal],
  ];
  const wsPeriod = XLSX.utils.aoa_to_sheet(periodAoa);
  wsPeriod['!cols'] = autoSizeColumns(periodAoa);
  XLSX.utils.book_append_sheet(wb, wsPeriod, 'Donem_Hareketleri');

  // Sheet 3: All Card Expenses
  const allExpHeaders = [
    'Kart',
    'Tarih',
    'İlk Vade Dönemi',
    'Tür',
    'Açıklama',
    'Kategori',
    'Kişi',
    'Taksit',
    'Tutar (TL)',
  ];
  const cardExps = expenses
    .filter((e) => e.paymentMethod === 'card')
    .sort((a, b) => b.date.localeCompare(a.date));
  let allExpTotal = 0;
  const allExpRows = cardExps.map((exp) => {
    const card = creditCards.find((c) => c.id === exp.cardId);
    const person = people.find((p) => p.id === exp.personId);
    const isRefund = exp.entryType === 'refund';
    const signed = getSignedExpenseAmount(exp);
    allExpTotal = Number((allExpTotal + signed).toFixed(2));
    return [
      card ? `${card.bankName} · ${card.cardLabel}` : 'Kart',
      formatDateTR(exp.date),
      formatMonthLabel(exp.dueMonth),
      isRefund ? 'İade' : 'Harcama',
      exp.description,
      exp.category,
      person?.name || (exp.isPersonal ? 'Bana Ait' : 'Ortak'),
      exp.installmentCount > 1
        ? `${exp.installmentCount} ${isRefund ? 'Dönem İade' : 'Taksit'}`
        : isRefund
        ? 'İade'
        : 'Peşin',
      signed,
    ];
  });
  const allExpAoa = [
    allExpHeaders,
    ...allExpRows,
    [],
    ['', '', '', '', `TOPLAM (${allExpRows.length} kayıt)`, '', '', '', allExpTotal],
  ];
  const wsAllExp = XLSX.utils.aoa_to_sheet(allExpAoa);
  wsAllExp['!cols'] = autoSizeColumns(allExpAoa);
  XLSX.utils.book_append_sheet(wb, wsAllExp, 'Tum_Kart_Harcamalari');

  // Sheet 4: Card Payments
  const payHeaders = ['Kart', 'Ödeme Tarihi', 'Açıklama', 'Ödenen Hesap', 'Tutar (TL)'];
  const sortedPays = [...cardPayments].sort((a, b) => b.date.localeCompare(a.date));
  const payTotal = Number(sortedPays.reduce((s, p) => s + p.amount, 0).toFixed(2));
  const payRows = sortedPays.map((p) => {
    const card = creditCards.find((c) => c.id === p.cardId);
    const acc = accounts.find((a) => a.id === p.accountId);
    return [
      card ? `${card.bankName} · ${card.cardLabel}` : 'Kart',
      formatDateTR(p.date),
      p.note || 'Kart Ödemesi',
      acc?.name || 'Hesaptan düşülmedi',
      p.amount,
    ];
  });
  const payAoa = [
    payHeaders,
    ...payRows,
    [],
    ['', '', `TOPLAM ÖDEME (${payRows.length} kayıt)`, '', payTotal],
  ];
  const wsPay = XLSX.utils.aoa_to_sheet(payAoa);
  wsPay['!cols'] = autoSizeColumns(payAoa);
  XLSX.utils.book_append_sheet(wb, wsPay, 'Kart_Odemeleri');

  XLSX.writeFile(wb, `FinansTakip_Kart_Hareketleri_${selectedMonth}_${getTodayDateStr()}.xlsx`);
}

export interface PersonStatementExcelExpenseRow {
  id: string;
  date: string;
  dueMonth: string;
  description: string;
  category: string;
  paymentLabel: string;
  installmentLabel: string;
  amount: number;
}

function sanitizeExcelFileSlug(text: string): string {
  return text
    .trim()
    .replace(/ğ/gi, 'g')
    .replace(/ü/gi, 'u')
    .replace(/ş/gi, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ö/gi, 'o')
    .replace(/ç/gi, 'c')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function exportPersonStatementExcel(params: {
  person: Person;
  periodLabel: string;
  includeOpeningRow: boolean;
  openingBalance: number;
  expenseRows: PersonStatementExcelExpenseRow[];
  collections: CollectionEntry[];
  personPayments?: PersonStatementExcelExpenseRow[];
  accounts: Account[];
  summary: {
    periodSpent: number;
    periodCollected: number;
    periodRemaining: number;
    totalRemaining: number;
  };
}): void {
  const {
    person,
    periodLabel,
    includeOpeningRow,
    openingBalance,
    expenseRows,
    collections,
    personPayments = [],
    accounts,
    summary,
  } = params;

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const wb = XLSX.utils.book_new();

  // Sheet 1: Cari_Ekstre (Chronological running balance ledger + summary header)
  const datedEntries: Array<{
    date: string;
    periodMonth: string;
    kind: 'debit' | 'credit';
    description: string;
    category: string;
    paymentLabel: string;
    installmentLabel: string;
    debit: number;
    credit: number;
  }> = [
    ...expenseRows.map((row) => ({
      date: row.date,
      periodMonth: row.dueMonth,
      kind: row.amount < 0 ? ('credit' as const) : ('debit' as const),
      description: row.description,
      category: row.category,
      paymentLabel: row.paymentLabel,
      installmentLabel: row.installmentLabel,
      debit: row.amount > 0 ? row.amount : 0,
      credit: row.amount < 0 ? Math.abs(row.amount) : 0,
    })),
    ...collections.map((col) => {
      const acc = col.accountId ? accountMap.get(col.accountId) : undefined;
      const isPayment = col.direction === 'payment';
      return {
        date: col.date,
        periodMonth: col.periodMonth || col.date.slice(0, 7),
        kind: isPayment ? ('debit' as const) : ('credit' as const),
        description: col.note || (isPayment ? 'Kişiye Ödeme' : 'Tahsilat'),
        category: isPayment ? 'Kişiye Ödeme' : 'Tahsilat',
        paymentLabel: acc ? acc.name : 'Hesap seçilmedi',
        installmentLabel: isPayment ? 'Ödeme (Giden)' : 'Tahsilat (Gelen)',
        debit: isPayment ? col.amount : 0,
        credit: isPayment ? 0 : col.amount,
      };
    }),
    ...personPayments.map((pp) => ({
      date: pp.date,
      periodMonth: pp.dueMonth,
      kind: pp.amount < 0 ? ('debit' as const) : ('credit' as const),
      description: `Kişi Ödemesi · ${pp.description}`,
      category: pp.category,
      paymentLabel: pp.paymentLabel,
      installmentLabel: pp.installmentLabel,
      debit: pp.amount < 0 ? Math.abs(pp.amount) : 0,
      credit: pp.amount > 0 ? pp.amount : 0,
    })),
  ];

  datedEntries.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    if (a.kind !== b.kind) return a.kind === 'debit' ? -1 : 1;
    const periodCmp = (a.periodMonth || '').localeCompare(b.periodMonth || '');
    if (periodCmp !== 0) return periodCmp;
    return a.description.localeCompare(b.description, 'tr-TR');
  });

  const ledgerRaw: Array<{
    dateLabel: string;
    periodLabel: string;
    description: string;
    category: string;
    paymentLabel: string;
    installmentLabel: string;
    debit: number;
    credit: number;
  }> = [];

  if (includeOpeningRow && Math.abs(openingBalance) > 0.001) {
    ledgerRaw.push({
      dateLabel: 'Devir',
      periodLabel: 'Açılış',
      description: 'Açılış Bakiyesi (Devir)',
      category: 'Açılış Bakiyesi',
      paymentLabel: '-',
      installmentLabel: 'Devir',
      debit: openingBalance > 0 ? openingBalance : 0,
      credit: openingBalance < 0 ? Math.abs(openingBalance) : 0,
    });
  }

  for (const entry of datedEntries) {
    ledgerRaw.push({
      dateLabel: formatDateTR(entry.date),
      periodLabel: formatMonthLabel(entry.periodMonth),
      description: entry.description,
      category: entry.category,
      paymentLabel: entry.paymentLabel,
      installmentLabel: entry.installmentLabel,
      debit: entry.debit,
      credit: entry.credit,
    });
  }

  let runningBalance = 0;
  const ledgerRows = ledgerRaw.map((row) => {
    runningBalance = Number((runningBalance + row.debit - row.credit).toFixed(2));
    return [
      row.dateLabel,
      row.periodLabel,
      row.description,
      row.category,
      row.paymentLabel,
      row.installmentLabel,
      row.debit,
      row.credit,
      runningBalance,
    ];
  });

  const totalDebit = Number(ledgerRaw.reduce((s, r) => s + r.debit, 0).toFixed(2));
  const totalCredit = Number(ledgerRaw.reduce((s, r) => s + r.credit, 0).toFixed(2));

  const ledgerHeaders = [
    'Tarih',
    'Dönem',
    'Açıklama',
    'Kategori',
    'Ödeme / Hesap',
    'Tür / Taksit',
    'Borç (TL)',
    'Alacak (TL)',
    'Bakiye (TL)',
  ];

  const ledgerAoa: unknown[][] = [
    ['Kişi', person.name, '', 'Dönem / Aralık', periodLabel],
    ['Yakınlık / Rol', person.relation || '-', '', 'Oluşturma Tarihi', formatDateTR(getTodayDateStr())],
    ['Dönem Harcama (TL)', summary.periodSpent, '', 'Dönem Tahsilat (TL)', summary.periodCollected],
    ['Dönem Bakiyesi (TL)', summary.periodRemaining, '', 'Genel Kalan Alacak (TL)', summary.totalRemaining],
    ...(Math.abs(openingBalance) > 0.001
      ? [['Açılış Bakiyesi (TL)', openingBalance]]
      : []),
    [],
    ledgerHeaders,
    ...ledgerRows,
    [],
    ['', '', 'DÖNEM TOPLAMI', '', '', '', totalDebit, totalCredit, runningBalance],
  ];

  const wsLedger = XLSX.utils.aoa_to_sheet(ledgerAoa);
  wsLedger['!cols'] = autoSizeColumns(ledgerAoa);
  XLSX.utils.book_append_sheet(wb, wsLedger, 'Cari_Ekstre');

  // Sheet 2: Harcamalar
  const expHeaders = [
    'Tarih',
    'Dönem',
    'Açıklama',
    'Kategori',
    'Ödeme Şekli',
    'Taksit / Tür',
    'Tutar (TL)',
  ];
  const expRows = [...expenseRows]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => [
      formatDateTR(r.date),
      formatMonthLabel(r.dueMonth),
      r.description,
      r.category,
      r.paymentLabel,
      r.installmentLabel,
      r.amount,
    ]);
  const expAoa: unknown[][] = [
    expHeaders,
    ...expRows,
    [],
    ['', '', `TOPLAM (${expRows.length} kayıt)`, '', '', '', summary.periodSpent],
  ];
  const wsExp = XLSX.utils.aoa_to_sheet(expAoa);
  wsExp['!cols'] = autoSizeColumns(expAoa);
  XLSX.utils.book_append_sheet(wb, wsExp, 'Harcamalar');

  // Sheet 3: Tahsilatlar ve Ödemeler
  const colHeaders = ['Tarih', 'İlgili Dönem', 'Tür', 'Açıklama', 'Kaynak / Hesap', 'Tutar (TL)'];
  const colItems = [
    ...collections.map((c) => {
      const acc = c.accountId ? accountMap.get(c.accountId) : undefined;
      const isPayment = c.direction === 'payment';
      const signedAmount = isPayment ? -c.amount : c.amount;
      return {
        sortDate: c.date,
        signedAmount,
        row: [
          formatDateTR(c.date),
          formatMonthLabel(c.periodMonth || c.date.slice(0, 7)),
          isPayment ? 'Kişiye Ödeme (Giden)' : 'Tahsilat (Gelen)',
          c.note || (isPayment ? 'Kişiye Ödeme' : 'Tahsilat'),
          acc ? acc.name : 'Hesap seçilmedi',
          signedAmount,
        ],
      };
    }),
    ...personPayments.map((pp) => ({
      sortDate: pp.date,
      signedAmount: pp.amount,
      row: [
        formatDateTR(pp.date),
        formatMonthLabel(pp.dueMonth),
        'Kişi Ödemesi',
        `Kişi Ödemesi · ${pp.description}`,
        pp.paymentLabel,
        pp.amount,
      ],
    })),
  ].sort((a, b) => b.sortDate.localeCompare(a.sortDate));
  const colRows = colItems.map((item) => item.row);
  const netColSheetTotal = Number(colItems.reduce((s, item) => s + item.signedAmount, 0).toFixed(2));
  const colAoa: unknown[][] = [
    colHeaders,
    ...colRows,
    [],
    ['', '', '', `NET TOPLAM (${colRows.length} kayıt)`, '', netColSheetTotal],
  ];
  const wsCol = XLSX.utils.aoa_to_sheet(colAoa);
  wsCol['!cols'] = autoSizeColumns(colAoa);
  XLSX.utils.book_append_sheet(wb, wsCol, 'Tahsilatlar');

  const personSlug = sanitizeExcelFileSlug(person.name) || 'Kisi';
  const periodSlug = sanitizeExcelFileSlug(periodLabel) || 'Ekstre';
  XLSX.writeFile(wb, `${personSlug}_Ekstre_${periodSlug}.xlsx`);
}

export interface CategoryExpenseExportItem {
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  isRefund: boolean;
}

export function exportCategoryExpensesToExcel(params: {
  categoryName: string;
  monthKey: string;
  scopeLabel: string;
  totalAmount: number;
  items: CategoryExpenseExportItem[];
}): void {
  const { categoryName, monthKey, scopeLabel, totalAmount, items } = params;
  const wb = XLSX.utils.book_new();
  const monthLabel = formatMonthLabel(monthKey);

  const headers = ['Tarih', 'Açıklama', 'Detay / Ödeme Şekli', 'Tür', 'Tutar (TL)'];
  const rows = items.map((item) => [
    formatDateTR(item.date),
    item.title,
    item.subtitle,
    item.isRefund ? 'İade' : 'Harcama',
    item.amount,
  ]);

  const aoa: unknown[][] = [
    ['Kategori', categoryName, '', 'Dönem', monthLabel],
    ['Kapsam', scopeLabel, '', 'İşlem Sayısı', items.length],
    ['Net Toplam (TL)', totalAmount, '', 'Oluşturma Tarihi', formatDateTR(getTodayDateStr())],
    [],
    headers,
    ...rows,
    [],
    ['', `NET TOPLAM (${items.length} işlem)`, '', '', totalAmount],
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = autoSizeColumns(aoa);
  XLSX.utils.book_append_sheet(wb, ws, 'Kategori_Harcamalari');

  const catSlug = sanitizeExcelFileSlug(categoryName) || 'Kategori';
  XLSX.writeFile(wb, `FinansTakip_${catSlug}_${monthKey}.xlsx`);
}

