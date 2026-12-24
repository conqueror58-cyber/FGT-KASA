import { Expense, PeriodPreset } from '../types/finance';

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const TR_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

export function formatTRY(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));

  if (safe < 0) return `-${absFormatted} ₺`;
  if (showSign && safe > 0) return `+${absFormatted} ₺`;
  return `${absFormatted} ₺`;
}

export function formatCompactTRY(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')} Mn ₺`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)} B ₺`;
  }
  return `${sign}${Math.round(abs)} ₺`;
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function addMonths(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonthsToDate(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1 + delta, d);
  const ty = target.getFullYear();
  const tm = String(target.getMonth() + 1).padStart(2, '0');
  const td = String(target.getDate()).padStart(2, '0');
  return `${ty}-${tm}-${td}`;
}

export function advanceRecurringDate(dateStr: string, dayOfMonth: number): string {
  const [y, m] = dateStr.split('-').map(Number);
  const targetYearMonth = new Date(y, m, 1);
  const ty = targetYearMonth.getFullYear();
  const tmIndex = targetYearMonth.getMonth();
  const maxDay = new Date(ty, tmIndex + 1, 0).getDate();
  const clampedDay = Math.min(Math.max(1, dayOfMonth), maxDay);
  return `${ty}-${String(tmIndex + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const idx = Number(mStr) - 1;
  if (idx < 0 || idx > 11) return monthKey;
  return `${TR_MONTHS[idx]} ${yStr}`;
}

export function formatMonthShort(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const idx = Number(mStr) - 1;
  if (idx < 0 || idx > 11) return monthKey;
  return `${TR_MONTHS_SHORT[idx]} ${yStr.slice(2)}`;
}

export function formatDateTR(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return dateStr;
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
}

export function getActiveMonthKeysForPeriod(preset: PeriodPreset, anchorMonth: string): string[] | null {
  if (preset === 'all_time') return null;
  if (preset === 'this_month') return [anchorMonth];
  if (preset === 'last_month') return [addMonths(anchorMonth, -1)];
  if (preset === 'last_3_months') {
    return [addMonths(anchorMonth, -2), addMonths(anchorMonth, -1), anchorMonth];
  }
  const year = anchorMonth.slice(0, 4);
  return Array.from({ length: 12 }, (_, idx) => `${year}-${String(idx + 1).padStart(2, '0')}`);
}

export function getPeriodSubtitle(preset: PeriodPreset, anchorMonth: string): string {
  if (preset === 'this_month') return formatMonthLabel(anchorMonth);
  if (preset === 'last_month') return formatMonthLabel(addMonths(anchorMonth, -1));
  if (preset === 'last_3_months') {
    return `${formatMonthShort(addMonths(anchorMonth, -2))} – ${formatMonthShort(anchorMonth)}`;
  }
  if (preset === 'this_year') return `${anchorMonth.slice(0, 4)} Yılı`;
  return 'Tüm Zamanlar';
}

export function isMonthInPeriod(monthKey: string, preset: PeriodPreset, anchorMonth: string): boolean {
  const allowed = getActiveMonthKeysForPeriod(preset, anchorMonth);
  if (!allowed) return true;
  return allowed.includes(monthKey);
}

export function isDateInPeriod(dateStr: string, preset: PeriodPreset, anchorMonth: string): boolean {
  return isMonthInPeriod(dateStr.slice(0, 7), preset, anchorMonth);
}

export interface ExpenseInstallmentSlice {
  expenseId: string;
  sliceIndex: number;
  totalSlices: number;
  dueMonth: string;
  sliceDate: string;
  amount: number;
}

export function getSignedExpenseAmount(
  expense: Pick<Expense, 'amount' | 'pointsUsed' | 'statementAmount' | 'entryType'>,
): number {
  const raw = expense.pointsUsed ? expense.statementAmount : expense.amount;
  return expense.entryType === 'refund' ? -raw : raw;
}

export function buildEqualInstallmentAmounts(total: number, count: number): number[] {
  const safeCount = Math.min(60, Math.max(1, Math.round(count) || 1));
  const safeTotal = Math.max(0, Number(total) || 0);
  const perSliceRaw = Math.floor((safeTotal / safeCount) * 100) / 100;
  const remainder = Number((safeTotal - perSliceRaw * safeCount).toFixed(2));
  return Array.from({ length: safeCount }, (_, i) =>
    i === 0 ? Number((perSliceRaw + remainder).toFixed(2)) : perSliceRaw,
  );
}

export function getExpenseInstallmentSlices(expense: Expense): ExpenseInstallmentSlice[] {
  const count = Math.max(1, expense.installmentCount || 1);
  const sign = expense.entryType === 'refund' ? -1 : 1;
  const baseTotal = expense.pointsUsed ? expense.statementAmount : expense.amount;
  const hasCustomAmounts =
    count > 1 &&
    Array.isArray(expense.installmentAmounts) &&
    expense.installmentAmounts.length === count;
  const amounts = hasCustomAmounts
    ? expense.installmentAmounts!.map((v) => Math.max(0, Number((Number(v) || 0).toFixed(2))))
    : buildEqualInstallmentAmounts(baseTotal, count);

  const slices: ExpenseInstallmentSlice[] = [];
  for (let i = 0; i < count; i++) {
    const dueMonth = addMonths(expense.dueMonth, i);
    const absSliceAmount = amounts[i] ?? 0;
    const sliceAmount = Number((absSliceAmount * sign).toFixed(2));
    const day = expense.date.slice(8, 10) || '01';
    slices.push({
      expenseId: expense.id,
      sliceIndex: i + 1,
      totalSlices: count,
      dueMonth,
      sliceDate: `${dueMonth}-${day}`,
      amount: sliceAmount,
    });
  }
  return slices;
}

export function getPersonExpenseSlices(expense: Expense): ExpenseInstallmentSlice[] {
  const count = Math.max(1, expense.installmentCount || 1);
  if (count > 1 && expense.personSinglePayment) {
    const sign = expense.entryType === 'refund' ? -1 : 1;
    const baseTotal = expense.pointsUsed ? expense.statementAmount : expense.amount;
    const day = expense.date.slice(8, 10) || '01';
    return [
      {
        expenseId: expense.id,
        sliceIndex: 1,
        totalSlices: 1,
        dueMonth: expense.dueMonth,
        sliceDate: `${expense.dueMonth}-${day}`,
        amount: Number((baseTotal * sign).toFixed(2)),
      },
    ];
  }
  return getExpenseInstallmentSlices(expense);
}

export function getNextDayOccurrence(dayOfMonth: number): { dateStr: string; daysLeft: number } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const clampedThisMonth = Math.min(dayOfMonth, new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate());
  let candidate = new Date(today.getFullYear(), today.getMonth(), clampedThisMonth);
  if (candidate < today) {
    const nextMonthDays = new Date(today.getFullYear(), today.getMonth() + 2, 0).getDate();
    candidate = new Date(today.getFullYear(), today.getMonth() + 1, Math.min(dayOfMonth, nextMonthDays));
  }
  const diffMs = candidate.getTime() - today.getTime();
  const daysLeft = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const y = candidate.getFullYear();
  const m = String(candidate.getMonth() + 1).padStart(2, '0');
  const d = String(candidate.getDate()).padStart(2, '0');
  return { dateStr: `${y}-${m}-${d}`, daysLeft };
}

export function daysBetweenToday(dateStr: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function generateDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getMonthOptions(anchorMonth: string): string[] {
  const list: string[] = [];
  for (let i = -3; i <= 12; i++) {
    list.push(addMonths(anchorMonth, i));
  }
  return list;
}
