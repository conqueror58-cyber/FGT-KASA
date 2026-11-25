import * as XLSX from 'xlsx';
import {
  Account,
  CardPayment,
  Category,
  CollectionEntry,
  CreditCard,
  Expense,
  InstallmentPlan,
  Person,
  Transaction,
} from '../types/finance';
import { getCurrentMonthKey, getTodayDateStr } from './format';

export function downloadExpensesTemplate(): void {
  const headers = [
    'Tarih (YYYY-AA-GG)',
    'Açıklama',
    'Ödeme Şekli (Kart/Nakit)',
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

    const methodRaw = String(row['Ödeme Şekli (Kart/Nakit)'] ?? row['Ödeme Şekli'] ?? row['paymentMethod'] ?? 'Kart')
      .trim()
      .toLocaleLowerCase('tr-TR');
    const paymentMethod = methodRaw.includes('nakit') || methodRaw === 'cash' ? 'cash' : 'card';

    const targetLabel = String(row['Kart veya Hesap'] ?? row['Kart'] ?? '').trim().toLocaleLowerCase('tr-TR');
    const matchedCard = cards.find(
      (c) =>
        c.cardLabel.toLocaleLowerCase('tr-TR') === targetLabel ||
        `${c.bankName} ${c.cardLabel}`.toLocaleLowerCase('tr-TR') === targetLabel,
    );
    const matchedAccount = accounts.find((a) => a.name.toLocaleLowerCase('tr-TR') === targetLabel);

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
    })),
    expenses: readSheet<Expense>('Harcamalar').map((e) => ({
      id: String(e.id),
      description: String(e.description || 'Harcama').slice(0, 160),
      paymentMethod: e.paymentMethod === 'cash' ? 'cash' : 'card',
      cardId: String(e.cardId || ''),
      accountId: String(e.accountId || ''),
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
