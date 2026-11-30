import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard as CreditCardIcon,
  Layers,
  Minus,
  PieChart as PieChartIcon,
  Scale,
  Table2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinans } from '../context/FinansContext';
import {
  addMonths,
  formatCompactTRY,
  formatDateTR,
  formatMonthLabel,
  formatMonthShort,
  formatTRY,
  getCurrentMonthKey,
  getExpenseInstallmentSlices,
} from '../lib/format';
import { BudgetScope } from '../types/finance';

type AnalysisDatasetMode = 'combined_expense' | 'expenses_only' | 'ledger_expense_only' | 'income_only';

const EXPENSE_PALETTE = [
  '#10b981',
  '#3b82f6',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#ef4444',
  '#14b8a6',
  '#f97316',
  '#64748b',
];

const INCOME_PALETTE = [
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#14b8a6',
  '#8b5cf6',
  '#f59e0b',
  '#64748b',
];

interface PieSliceDatum {
  name: string;
  value: number;
  percent: number;
  count: number;
  expenseModuleTotal: number;
  ledgerTotal: number;
  color: string;
}

interface DetailEntry {
  id: string;
  source: 'Harcama' | 'Gelir/Gider';
  title: string;
  subtitle: string;
  date: string;
  amount: number;
  isIncome: boolean;
}

interface PieTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: PieSliceDatum }>;
}

function AnalysisPieTooltip({ active, payload }: PieTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11192b] px-3 py-2 shadow-xl text-xs">
      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
        <span
          className="h-2.5 w-2.5 rounded-xs shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span>{item.name}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-4 font-mono-num text-slate-800 dark:text-slate-100">
        <span className="font-bold">{formatTRY(item.value)}</span>
        <span className="text-slate-500 dark:text-slate-400">%{item.percent.toFixed(1)}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-400">{item.count} kayıt</div>
    </div>
  );
}

interface MonthlyBarDatum {
  monthKey: string;
  label: string;
  income: number;
  expensesModule: number;
  ledgerExpense: number;
  totalExpense: number;
}

interface BarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: MonthlyBarDatum }>;
}

function SixMonthBarTooltip({ active, payload }: BarTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  const net = item.income - item.totalExpense;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11192b] px-3.5 py-2.5 shadow-xl text-xs min-w-[190px]">
      <div className="font-semibold text-slate-900 dark:text-slate-100 pb-1.5 border-b border-slate-200/70 dark:border-slate-800">
        {formatMonthLabel(item.monthKey)}
      </div>
      <div className="mt-1.5 space-y-1 font-mono-num">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-xs bg-emerald-500" />
            Gelir
          </span>
          <span className="font-semibold text-emerald-500">{formatTRY(item.income)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-xs bg-blue-500" />
            Harcamalar
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {formatTRY(item.expensesModule)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-xs bg-rose-500" />
            Gelir/Gider
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {formatTRY(item.ledgerExpense)}
          </span>
        </div>
        <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Net Fark</span>
          <span className={`font-bold ${net >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
            {formatTRY(net, true)}
          </span>
        </div>
      </div>
    </div>
  );
}

type ComparisonViewMode = 'both' | 'chart' | 'table';
type ComparisonSortKey = 'category' | 'prevAmount' | 'currAmount' | 'diff' | 'pctChange';

interface CategoryComparisonRow {
  category: string;
  color: string;
  prevAmount: number;
  currAmount: number;
  diff: number;
  pctChange: number | null;
}

interface ComparisonTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: CategoryComparisonRow }>;
  prevMonthLabel: string;
  currMonthLabel: string;
  isIncomeMode: boolean;
}

function ComparisonBarTooltip({
  active,
  payload,
  prevMonthLabel,
  currMonthLabel,
  isIncomeMode,
}: ComparisonTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const isPositiveChange = row.diff > 0.01;
  const isNegativeChange = row.diff < -0.01;
  const diffColorClass = !isPositiveChange && !isNegativeChange
    ? 'text-slate-500 dark:text-slate-400'
    : isIncomeMode
    ? isPositiveChange
      ? 'text-emerald-500'
      : 'text-rose-500'
    : isPositiveChange
    ? 'text-rose-500'
    : 'text-emerald-500';

  const pctText =
    row.pctChange === null
      ? 'Yeni'
      : `${row.pctChange > 0 ? '+' : ''}%${row.pctChange.toFixed(1)}`;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11192b] px-3.5 py-2.5 shadow-xl text-xs min-w-[205px]">
      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 pb-1.5 border-b border-slate-200/70 dark:border-slate-800">
        <span
          className="h-2.5 w-2.5 rounded-xs shrink-0"
          style={{ backgroundColor: row.color }}
        />
        <span className="truncate">{row.category}</span>
      </div>
      <div className="mt-1.5 space-y-1 font-mono-num">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span className="h-2 w-2 rounded-xs bg-slate-400" />
            {prevMonthLabel}
          </span>
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {formatTRY(row.prevAmount)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span
              className="h-2 w-2 rounded-xs"
              style={{ backgroundColor: isIncomeMode ? '#10b981' : '#f43f5e' }}
            />
            {currMonthLabel}
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {formatTRY(row.currAmount)}
          </span>
        </div>
        <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Değişim</span>
          <span className={`font-bold ${diffColorClass}`}>
            {formatTRY(row.diff, true)} · {pctText}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ExpenseAnalysisPage() {
  const {
    expenses,
    transactions,
    categories,
    creditCards,
    accounts,
    people,
    anchorMonth,
  } = useFinans();

  const [monthKey, setMonthKey] = useState<string>(() => anchorMonth || getCurrentMonthKey());
  const [datasetMode, setDatasetMode] = useState<AnalysisDatasetMode>('combined_expense');
  const [scope, setScope] = useState<BudgetScope>('personal');
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [comparisonView, setComparisonView] = useState<ComparisonViewMode>('both');
  const [comparisonSortKey, setComparisonSortKey] = useState<ComparisonSortKey>('diff');
  const [comparisonSortDir, setComparisonSortDir] = useState<'asc' | 'desc'>('desc');

  const cardMap = useMemo(() => new Map(creditCards.map((c) => [c.id, c])), [creditCards]);
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const personMap = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const colorMap = useMemo(() => {
    const expenseColors = new Map<string, string>();
    const incomeColors = new Map<string, string>();
    for (const c of categories) {
      const key = c.name.trim().toLocaleLowerCase('tr-TR');
      if (!c.color) continue;
      if (c.type === 'income') {
        if (!incomeColors.has(key)) incomeColors.set(key, c.color);
      } else {
        if (!expenseColors.has(key)) expenseColors.set(key, c.color);
      }
    }
    return { expenseColors, incomeColors };
  }, [categories]);

  // Selected month aggregates across Harcamalar + Gelir/Gider
  const monthSummary = useMemo(() => {
    let expensesModuleNet = 0;
    let expensesModuleCount = 0;
    let refundDeducted = 0;

    let cardChannelTotal = 0;
    let cardChannelCount = 0;
    let cashChannelTotal = 0;
    let cashChannelCount = 0;
    let personChannelTotal = 0;
    let personChannelCount = 0;

    for (const exp of expenses) {
      if (scope === 'personal' && !exp.isPersonal) continue;
      const slices = getExpenseInstallmentSlices(exp);
      for (const sl of slices) {
        if (sl.dueMonth !== monthKey) continue;
        expensesModuleNet += sl.amount;
        expensesModuleCount += 1;
        if (sl.amount < 0) refundDeducted += Math.abs(sl.amount);

        if (exp.paymentMethod === 'card') {
          cardChannelTotal += sl.amount;
          cardChannelCount += 1;
        } else if (exp.paymentMethod === 'person') {
          personChannelTotal += sl.amount;
          personChannelCount += 1;
        } else {
          cashChannelTotal += sl.amount;
          cashChannelCount += 1;
        }
      }
    }

    let ledgerIncomeTotal = 0;
    let ledgerIncomeCount = 0;
    let ledgerExpenseTotal = 0;
    let ledgerExpenseCount = 0;

    for (const tx of transactions) {
      if (tx.category === 'Transfer' || !tx.date.startsWith(monthKey)) continue;
      if (tx.type === 'income') {
        ledgerIncomeTotal += tx.amount;
        ledgerIncomeCount += 1;
      } else {
        ledgerExpenseTotal += tx.amount;
        ledgerExpenseCount += 1;
      }
    }

    const totalExpense = Number((expensesModuleNet + ledgerExpenseTotal).toFixed(2));
    const totalIncome = Number(ledgerIncomeTotal.toFixed(2));
    const netBalance = Number((totalIncome - totalExpense).toFixed(2));

    return {
      totalIncome,
      ledgerIncomeCount,
      expensesModuleNet: Number(expensesModuleNet.toFixed(2)),
      expensesModuleCount,
      ledgerExpenseTotal: Number(ledgerExpenseTotal.toFixed(2)),
      ledgerExpenseCount,
      totalExpense,
      netBalance,
      refundDeducted: Number(refundDeducted.toFixed(2)),
      channels: [
        {
          id: 'card',
          label: 'Kredi Kartı (Harcamalar)',
          amount: Number(cardChannelTotal.toFixed(2)),
          count: cardChannelCount,
          color: '#3b82f6',
          icon: CreditCardIcon,
        },
        {
          id: 'cash',
          label: 'Nakit / Hesap (Harcamalar)',
          amount: Number(cashChannelTotal.toFixed(2)),
          count: cashChannelCount,
          color: '#10b981',
          icon: Wallet,
        },
        {
          id: 'person',
          label: 'Kişi Ödemesi (Harcamalar)',
          amount: Number(personChannelTotal.toFixed(2)),
          count: personChannelCount,
          color: '#f59e0b',
          icon: Users,
        },
        {
          id: 'ledger',
          label: 'Gelir / Gider Kayıtları',
          amount: Number(ledgerExpenseTotal.toFixed(2)),
          count: ledgerExpenseCount,
          color: '#ec4899',
          icon: Layers,
        },
      ],
    };
  }, [expenses, transactions, scope, monthKey]);

  // Pie Chart dataset + detail items per category for drill-down
  const { pieData, pieTotal, detailItemsByCategory } = useMemo(() => {
    const bucket: Record<
      string,
      {
        total: number;
        count: number;
        expenseModuleTotal: number;
        ledgerTotal: number;
      }
    > = {};
    const detailsMap: Record<string, DetailEntry[]> = {};

    const includeExpensesModule =
      datasetMode === 'combined_expense' || datasetMode === 'expenses_only';
    const includeLedgerExpense =
      datasetMode === 'combined_expense' || datasetMode === 'ledger_expense_only';
    const includeIncome = datasetMode === 'income_only';

    if (includeExpensesModule) {
      for (const exp of expenses) {
        if (scope === 'personal' && !exp.isPersonal) continue;
        const slices = getExpenseInstallmentSlices(exp);
        for (const sl of slices) {
          if (sl.dueMonth !== monthKey) continue;
          const cat = (exp.category || 'Diğer').trim() || 'Diğer';
          if (!bucket[cat]) {
            bucket[cat] = { total: 0, count: 0, expenseModuleTotal: 0, ledgerTotal: 0 };
          }
          bucket[cat].total = Number((bucket[cat].total + sl.amount).toFixed(2));
          bucket[cat].expenseModuleTotal = Number(
            (bucket[cat].expenseModuleTotal + sl.amount).toFixed(2),
          );
          bucket[cat].count += 1;

          const card = cardMap.get(exp.cardId);
          const acc = accountMap.get(exp.accountId);
          const payer = exp.payerPersonId ? personMap.get(exp.payerPersonId) : undefined;
          const channelDesc =
            exp.paymentMethod === 'card'
              ? card
                ? `${card.bankName} · ${card.cardLabel}`
                : 'Kredi Kartı'
              : exp.paymentMethod === 'person'
              ? payer
                ? `Kişi: ${payer.name}`
                : 'Kişi Ödemesi'
              : acc
              ? acc.name
              : 'Nakit / Hesap';
          const installmentTag =
            sl.totalSlices > 1 ? ` · Taksit ${sl.sliceIndex}/${sl.totalSlices}` : '';

          if (!detailsMap[cat]) detailsMap[cat] = [];
          detailsMap[cat].push({
            id: `exp-${exp.id}-${sl.sliceIndex}`,
            source: 'Harcama',
            title: exp.description || cat,
            subtitle: `${channelDesc}${installmentTag}`,
            date: exp.date,
            amount: sl.amount,
            isIncome: false,
          });
        }
      }
    }

    if (includeLedgerExpense || includeIncome) {
      const targetType = includeIncome ? 'income' : 'expense';
      for (const tx of transactions) {
        if (tx.type !== targetType || tx.category === 'Transfer' || !tx.date.startsWith(monthKey)) {
          continue;
        }
        const cat = (tx.category || 'Diğer').trim() || 'Diğer';
        if (!bucket[cat]) {
          bucket[cat] = { total: 0, count: 0, expenseModuleTotal: 0, ledgerTotal: 0 };
        }
        bucket[cat].total = Number((bucket[cat].total + tx.amount).toFixed(2));
        bucket[cat].ledgerTotal = Number((bucket[cat].ledgerTotal + tx.amount).toFixed(2));
        bucket[cat].count += 1;

        const acc = accountMap.get(tx.accountId);
        if (!detailsMap[cat]) detailsMap[cat] = [];
        detailsMap[cat].push({
          id: `tx-${tx.id}`,
          source: 'Gelir/Gider',
          title: tx.title || cat,
          subtitle: acc ? acc.name : 'Hesap İşlemi',
          date: tx.date,
          amount: tx.amount,
          isIncome: includeIncome,
        });
      }
    }

    const positiveEntries = Object.entries(bucket)
      .filter(([, v]) => v.total > 0.01)
      .sort((a, b) => b[1].total - a[1].total);

    const sum = Number(positiveEntries.reduce((s, [, v]) => s + v.total, 0).toFixed(2));
    const palette = includeIncome ? INCOME_PALETTE : EXPENSE_PALETTE;
    const lookup = includeIncome ? colorMap.incomeColors : colorMap.expenseColors;

    const slices: PieSliceDatum[] = positiveEntries.map(([name, info], idx) => {
      const customColor = lookup.get(name.toLocaleLowerCase('tr-TR'));
      return {
        name,
        value: info.total,
        percent: sum > 0 ? Number(((info.total / sum) * 100).toFixed(1)) : 0,
        count: info.count,
        expenseModuleTotal: info.expenseModuleTotal,
        ledgerTotal: info.ledgerTotal,
        color: customColor || palette[idx % palette.length],
      };
    });

    for (const key of Object.keys(detailsMap)) {
      detailsMap[key].sort((a, b) => b.date.localeCompare(a.date));
    }

    return {
      pieData: slices,
      pieTotal: sum,
      detailItemsByCategory: detailsMap,
    };
  }, [
    expenses,
    transactions,
    datasetMode,
    scope,
    monthKey,
    colorMap,
    cardMap,
    accountMap,
    personMap,
  ]);

  // 6-Month comparison series ending at monthKey
  const sixMonthSeries: MonthlyBarDatum[] = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, idx) => addMonths(monthKey, idx - 5));
    return months.map((mKey) => {
      const income = transactions
        .filter((t) => t.type === 'income' && t.category !== 'Transfer' && t.date.startsWith(mKey))
        .reduce((s, t) => s + t.amount, 0);

      const ledgerExpense = transactions
        .filter((t) => t.type === 'expense' && t.category !== 'Transfer' && t.date.startsWith(mKey))
        .reduce((s, t) => s + t.amount, 0);

      const expensesModule = expenses
        .filter((e) => (scope === 'personal' ? e.isPersonal : true))
        .flatMap((e) => getExpenseInstallmentSlices(e))
        .filter((sl) => sl.dueMonth === mKey)
        .reduce((s, sl) => s + sl.amount, 0);

      const roundedIncome = Number(income.toFixed(2));
      const roundedMod = Number(Math.max(0, expensesModule).toFixed(2));
      const roundedLedger = Number(ledgerExpense.toFixed(2));

      return {
        monthKey: mKey,
        label: formatMonthShort(mKey),
        income: roundedIncome,
        expensesModule: roundedMod,
        ledgerExpense: roundedLedger,
        totalExpense: Number((roundedMod + roundedLedger).toFixed(2)),
      };
    });
  }, [monthKey, transactions, expenses, scope]);

  const activeCategoryName = hoveredCategory ?? selectedCategory;
  const activeSlice = useMemo(
    () => pieData.find((d) => d.name === activeCategoryName) ?? null,
    [pieData, activeCategoryName],
  );

  const selectedCategoryDetails = useMemo(() => {
    if (!selectedCategory) return [];
    return detailItemsByCategory[selectedCategory] ?? [];
  }, [selectedCategory, detailItemsByCategory]);

  const topExpenseCategory = useMemo(() => {
    if (datasetMode === 'income_only') {
      return pieData[0] ?? null;
    }
    return pieData[0] ?? null;
  }, [pieData, datasetMode]);

  const prevMonthKey = useMemo(() => addMonths(monthKey, -1), [monthKey]);

  // Month-over-Month category comparison (prevMonthKey vs monthKey) for active datasetMode & scope
  const comparisonSummary = useMemo(() => {
    const includeExpensesModule =
      datasetMode === 'combined_expense' || datasetMode === 'expenses_only';
    const includeLedgerExpense =
      datasetMode === 'combined_expense' || datasetMode === 'ledger_expense_only';
    const includeIncome = datasetMode === 'income_only';

    const computeRawBucket = (targetMonth: string): Record<string, number> => {
      const bucket: Record<string, number> = {};

      if (includeExpensesModule) {
        for (const exp of expenses) {
          if (scope === 'personal' && !exp.isPersonal) continue;
          const slices = getExpenseInstallmentSlices(exp);
          for (const sl of slices) {
            if (sl.dueMonth !== targetMonth) continue;
            const cat = (exp.category || 'Diğer').trim() || 'Diğer';
            bucket[cat] = Number(((bucket[cat] || 0) + sl.amount).toFixed(2));
          }
        }
      }

      if (includeLedgerExpense || includeIncome) {
        const targetType = includeIncome ? 'income' : 'expense';
        for (const tx of transactions) {
          if (
            tx.type !== targetType ||
            tx.category === 'Transfer' ||
            !tx.date.startsWith(targetMonth)
          ) {
            continue;
          }
          const cat = (tx.category || 'Diğer').trim() || 'Diğer';
          bucket[cat] = Number(((bucket[cat] || 0) + tx.amount).toFixed(2));
        }
      }

      return bucket;
    };

    const prevRaw = computeRawBucket(prevMonthKey);
    const currRaw = computeRawBucket(monthKey);

    const allCategories = Array.from(
      new Set([...Object.keys(prevRaw), ...Object.keys(currRaw)]),
    );

    const palette = includeIncome ? INCOME_PALETTE : EXPENSE_PALETTE;
    const lookup = includeIncome ? colorMap.incomeColors : colorMap.expenseColors;

    const rows: CategoryComparisonRow[] = [];
    for (const cat of allCategories) {
      const prevVal = prevRaw[cat] && prevRaw[cat] > 0.01 ? prevRaw[cat] : 0;
      const currVal = currRaw[cat] && currRaw[cat] > 0.01 ? currRaw[cat] : 0;
      if (prevVal <= 0.01 && currVal <= 0.01) continue;

      const diff = Number((currVal - prevVal).toFixed(2));
      const pctChange =
        prevVal > 0.01 ? Number((((currVal - prevVal) / prevVal) * 100).toFixed(1)) : null;

      const customColor = lookup.get(cat.toLocaleLowerCase('tr-TR'));
      rows.push({
        category: cat,
        color: customColor || palette[rows.length % palette.length],
        prevAmount: prevVal,
        currAmount: currVal,
        diff,
        pctChange,
      });
    }

    const prevTotal = Number(rows.reduce((s, r) => s + r.prevAmount, 0).toFixed(2));
    const currTotal = Number(rows.reduce((s, r) => s + r.currAmount, 0).toFixed(2));
    const totalDiff = Number((currTotal - prevTotal).toFixed(2));
    const totalPctChange =
      prevTotal > 0.01
        ? Number((((currTotal - prevTotal) / prevTotal) * 100).toFixed(1))
        : null;

    const biggestIncrease =
      [...rows].filter((r) => r.diff > 0.01).sort((a, b) => b.diff - a.diff)[0] ?? null;
    const biggestDecrease =
      [...rows].filter((r) => r.diff < -0.01).sort((a, b) => a.diff - b.diff)[0] ?? null;

    // BarChart displays top 10 categories by max spend across the two months for legibility
    const chartRows = [...rows]
      .sort((a, b) => Math.max(b.currAmount, b.prevAmount) - Math.max(a.currAmount, a.prevAmount))
      .slice(0, 10);

    return {
      rows,
      chartRows,
      prevTotal,
      currTotal,
      totalDiff,
      totalPctChange,
      biggestIncrease,
      biggestDecrease,
    };
  }, [expenses, transactions, datasetMode, scope, monthKey, prevMonthKey, colorMap]);

  const sortedComparisonRows = useMemo(() => {
    const list = [...comparisonSummary.rows];
    const dir = comparisonSortDir === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      if (comparisonSortKey === 'category') {
        return a.category.localeCompare(b.category, 'tr-TR') * dir;
      }
      if (comparisonSortKey === 'prevAmount') {
        return (a.prevAmount - b.prevAmount) * dir;
      }
      if (comparisonSortKey === 'currAmount') {
        return (a.currAmount - b.currAmount) * dir;
      }
      if (comparisonSortKey === 'pctChange') {
        const av = a.pctChange ?? (a.currAmount > 0 ? Number.MAX_SAFE_INTEGER : 0);
        const bv = b.pctChange ?? (b.currAmount > 0 ? Number.MAX_SAFE_INTEGER : 0);
        return (av - bv) * dir;
      }
      // 'diff' sorts by absolute magnitude when desc, or signed when asc
      if (comparisonSortDir === 'desc') {
        return Math.abs(b.diff) - Math.abs(a.diff);
      }
      return a.diff - b.diff;
    });

    return list;
  }, [comparisonSummary.rows, comparisonSortKey, comparisonSortDir]);

  const handleToggleComparisonSort = (key: ComparisonSortKey) => {
    if (comparisonSortKey === key) {
      setComparisonSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setComparisonSortKey(key);
      setComparisonSortDir(key === 'category' ? 'asc' : 'desc');
    }
  };

  const handleChangeMonth = (next: string) => {
    setMonthKey(next);
    setHoveredCategory(null);
    setSelectedCategory(null);
  };

  const handleChangeDatasetMode = (nextMode: AnalysisDatasetMode) => {
    setDatasetMode(nextMode);
    setHoveredCategory(null);
    setSelectedCategory(null);
  };

  const datasetLabel =
    datasetMode === 'combined_expense'
      ? 'Harcamalar + Gelir/Gider (Gider)'
      : datasetMode === 'expenses_only'
      ? 'Sadece Harcamalar'
      : datasetMode === 'ledger_expense_only'
      ? 'Sadece Gelir/Gider Giderleri'
      : 'Gelir Kategorileri';

  const channelDenominator = Math.max(
    1,
    monthSummary.channels.reduce((sum, ch) => sum + Math.max(0, ch.amount), 0),
  );

  return (
    <div className="space-y-6">
      {/* Page Header & Month Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Harcama Analizi
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Harcamalar ve Gelir / Gider verilerinin aylık kategori dağılımı ve nakit akışı analizi
          </p>
        </div>

        <div className="flex items-center gap-2">
          {monthKey !== getCurrentMonthKey() && (
            <button
              type="button"
              onClick={() => handleChangeMonth(getCurrentMonthKey())}
              className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40 hover:text-emerald-500 transition-colors whitespace-nowrap shrink-0"
            >
              Bu Ay
            </button>
          )}
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-1">
            <button
              type="button"
              onClick={() => handleChangeMonth(addMonths(monthKey, -1))}
              aria-label="Önceki ay"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[116px] text-center text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap px-1">
              {formatMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => handleChangeMonth(addMonths(monthKey, 1))}
              aria-label="Sonraki ay"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Monthly KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Aylık Gelir</span>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-emerald-500">
            {formatTRY(monthSummary.totalIncome)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {monthSummary.ledgerIncomeCount} gelir kaydı · {formatMonthLabel(monthKey)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Toplam Gider ({scope === 'personal' ? 'Kişisel' : 'Tümü'})</span>
            <TrendingDown className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-rose-500">
            {formatTRY(monthSummary.totalExpense)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num truncate">
            Harcama {formatCompactTRY(monthSummary.expensesModuleNet)} · G/G {formatCompactTRY(monthSummary.ledgerExpenseTotal)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Aylık Net Fark</span>
            <Scale className="h-4 w-4 text-blue-500" />
          </div>
          <div
            className={`mt-2.5 text-2xl font-bold font-mono-num ${
              monthSummary.netBalance >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {formatTRY(monthSummary.netBalance, true)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {monthSummary.totalIncome > 0
              ? `Tasarruf oranı %${Math.round((monthSummary.netBalance / monthSummary.totalIncome) * 100)}`
              : 'Gelir - Toplam Gider dengesi'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{datasetMode === 'income_only' ? 'En Yüksek Gelir Kalemi' : 'En Baskın Kategori'}</span>
            <PieChartIcon className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2.5 text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
            {topExpenseCategory ? topExpenseCategory.name : '—'}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {topExpenseCategory
              ? `${formatTRY(topExpenseCategory.value)} · %${topExpenseCategory.percent.toFixed(1)}`
              : `${formatMonthLabel(monthKey)} için veri yok`}
          </p>
        </div>
      </div>

      {/* Primary Focal Card: Recharts Monthly Category Pie Chart */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <PieChartIcon className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                Aylık Kategori Dağılımı (Pasta Grafiği)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatMonthLabel(monthKey)} · {datasetLabel} · {pieData.length} kategori
                {datasetMode !== 'income_only' &&
                datasetMode !== 'ledger_expense_only' &&
                monthSummary.refundDeducted > 0
                  ? ` · ${formatTRY(monthSummary.refundDeducted)} iade düşüldü`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Dataset Mode Tabs */}
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-1">
              {(
                [
                  { id: 'combined_expense', label: 'Tüm Giderler' },
                  { id: 'expenses_only', label: 'Harcamalar' },
                  { id: 'ledger_expense_only', label: 'Gelir/Gider (Gider)' },
                  { id: 'income_only', label: 'Gelirler' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleChangeDatasetMode(tab.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    datasetMode === tab.id
                      ? 'bg-emerald-500 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Scope Toggle for Harcamalar */}
            {(datasetMode === 'combined_expense' || datasetMode === 'expenses_only') && (
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setScope('personal');
                    setSelectedCategory(null);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    scope === 'personal'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Bana Ait
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('all');
                    setSelectedCategory(null);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    scope === 'all'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Tüm Harcamalar
                </button>
              </div>
            )}
          </div>
        </div>

        {pieData.length === 0 ? (
          <div className="mt-6 flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
            <PieChartIcon className="h-8 w-8 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {formatMonthLabel(monthKey)} dönemi için bu görünümde kayıt bulunmuyor.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Üstten farklı bir ay veya veri kaynağı seçebilirsiniz.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Recharts Pie Chart */}
              <div className="lg:col-span-5 relative h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={68}
                      outerRadius={112}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                      onMouseEnter={(_, idx) => {
                        const target = pieData[idx];
                        if (target) setHoveredCategory(target.name);
                      }}
                      onMouseLeave={() => setHoveredCategory(null)}
                      onClick={(_, idx) => {
                        const target = pieData[idx];
                        if (!target) return;
                        setSelectedCategory((prev) =>
                          prev === target.name ? null : target.name,
                        );
                      }}
                    >
                      {pieData.map((entry) => {
                        const dimmed = Boolean(
                          activeCategoryName && activeCategoryName !== entry.name,
                        );
                        return (
                          <Cell
                            key={entry.name}
                            fill={entry.color}
                            fillOpacity={dimmed ? 0.3 : 1}
                            className="cursor-pointer transition-opacity duration-150 outline-none"
                          />
                        );
                      })}
                    </Pie>
                    <Tooltip content={<AnalysisPieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>

                {/* Center Readout */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[120px]">
                    {activeSlice
                      ? activeSlice.name
                      : datasetMode === 'income_only'
                      ? 'Toplam Gelir'
                      : 'Toplam Gider'}
                  </span>
                  <span className="mt-0.5 text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {formatTRY(activeSlice ? activeSlice.value : pieTotal)}
                  </span>
                  {activeSlice ? (
                    <span className="text-[11px] font-mono-num text-emerald-500 font-semibold">
                      %{activeSlice.percent.toFixed(1)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      {pieData.reduce((s, d) => s + d.count, 0)} kayıt
                    </span>
                  )}
                </div>
              </div>

              {/* Hairline Category Breakdown List */}
              <div className="lg:col-span-7 divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {pieData.map((cat) => {
                  const isActive = activeCategoryName === cat.name;
                  const isSelected = selectedCategory === cat.name;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onMouseEnter={() => setHoveredCategory(cat.name)}
                      onMouseLeave={() => setHoveredCategory(null)}
                      onClick={() =>
                        setSelectedCategory((prev) => (prev === cat.name ? null : cat.name))
                      }
                      className={`w-full flex items-center justify-between gap-3 py-2.5 px-2.5 text-left transition-colors rounded-lg ${
                        isSelected
                          ? 'bg-emerald-500/10 ring-1 ring-emerald-500/30'
                          : isActive
                          ? 'bg-slate-100/80 dark:bg-slate-800/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span
                          className="h-3 w-3 rounded-xs shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {cat.name}
                            </span>
                            <span className="text-xs text-slate-400 shrink-0">
                              {cat.count} kayıt
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-200"
                              style={{
                                width: `${Math.max(2, cat.percent)}%`,
                                backgroundColor: cat.color,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 pl-2">
                        <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                          {formatTRY(cat.value)}
                        </div>
                        <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                          %{cat.percent.toFixed(1)}
                        </div>
                      </div>
                    </button>
                  );
                })}

                <div className="flex items-center justify-between gap-3 pt-3 pb-1 px-2.5 border-t-2 border-slate-200 dark:border-slate-700/80">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Genel Toplam
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {pieData.reduce((s, c) => s + c.count, 0)} kayıt
                    </span>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <div
                      className={`text-sm font-bold font-mono-num ${
                        datasetMode === 'income_only' ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {formatTRY(pieTotal)}
                    </div>
                    <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      %100
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Category Drill-Down Table when user clicks a slice/row */}
            {selectedCategory && selectedCategoryDetails.length > 0 && (
              <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1729] p-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {selectedCategory} — {formatMonthLabel(monthKey)} İşlem Detayı
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedCategoryDetails.length} kayıt listeleniyor
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                    Kapat
                  </button>
                </div>

                <div className="mt-2 divide-y divide-slate-200/70 dark:divide-slate-800/70 max-h-64 overflow-y-auto">
                  {selectedCategoryDetails.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-7 w-7 items-center justify-center rounded-lg shrink-0 ${
                            item.isIncome
                              ? 'bg-emerald-500/12 text-emerald-500'
                              : 'bg-rose-500/12 text-rose-500'
                          }`}
                        >
                          {item.isIncome ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {formatDateTR(item.date)} · {item.source} · {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`font-mono-num font-semibold shrink-0 ${
                          item.isIncome
                            ? 'text-emerald-500'
                            : item.amount < 0
                            ? 'text-emerald-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.isIncome
                          ? formatTRY(item.amount, true)
                          : item.amount < 0
                          ? `+${formatTRY(Math.abs(item.amount))}`
                          : formatTRY(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Month-over-Month Category Trend Comparison (Previous Month vs Selected Month) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <BarChart3 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                Önceki Ayla Kategori Trend Karşılaştırması
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatMonthLabel(prevMonthKey)} → {formatMonthLabel(monthKey)} · {datasetLabel} ·{' '}
                {comparisonSummary.rows.length} kategori
              </p>
            </div>
          </div>

          {/* View Mode Segmented Control */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-1 self-start lg:self-auto">
            {(
              [
                { id: 'both', label: 'Grafik + Tablo' },
                { id: 'chart', label: 'Çubuk Grafik' },
                { id: 'table', label: 'Tablo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setComparisonView(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  comparisonView === opt.id
                    ? 'bg-emerald-500 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {comparisonSummary.rows.length === 0 ? (
          <div className="mt-6 flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
            <Table2 className="h-7 w-7 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {formatMonthLabel(prevMonthKey)} ve {formatMonthLabel(monthKey)} dönemleri için
              karşılaştırılacak veri bulunmuyor.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Farklı bir ay veya veri kaynağı seçerek trend değişimini inceleyebilirsiniz.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            {/* Delta Highlights Strip (Clean Hairline Grid, No Nested Card Shadows) */}
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0f1729]">
              <div className="p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Aylık Toplam Değişim
                </div>
                <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
                  <span
                    className={`text-lg font-bold font-mono-num ${
                      Math.abs(comparisonSummary.totalDiff) <= 0.01
                        ? 'text-slate-900 dark:text-slate-100'
                        : datasetMode === 'income_only'
                        ? comparisonSummary.totalDiff > 0
                          ? 'text-emerald-500'
                          : 'text-rose-500'
                        : comparisonSummary.totalDiff > 0
                        ? 'text-rose-500'
                        : 'text-emerald-500'
                    }`}
                  >
                    {formatTRY(comparisonSummary.totalDiff, true)}
                  </span>
                  <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                    {comparisonSummary.totalPctChange === null
                      ? comparisonSummary.currTotal > 0
                        ? 'Yeni dönem'
                        : '—'
                      : `${comparisonSummary.totalPctChange > 0 ? '+' : ''}%${comparisonSummary.totalPctChange.toFixed(1)}`}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                  <span>{formatCompactTRY(comparisonSummary.prevTotal)}</span>
                  <ArrowRight className="h-3 w-3 shrink-0" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {formatCompactTRY(comparisonSummary.currTotal)}
                  </span>
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {datasetMode === 'income_only' ? 'En Çok Artan Gelir' : 'En Çok Artan Kategori'}
                </div>
                {comparisonSummary.biggestIncrease ? (
                  <>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {comparisonSummary.biggestIncrease.category}
                      </span>
                      <span
                        className={`text-sm font-bold font-mono-num shrink-0 ${
                          datasetMode === 'income_only' ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatTRY(comparisonSummary.biggestIncrease.diff, true)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      {formatCompactTRY(comparisonSummary.biggestIncrease.prevAmount)} →{' '}
                      {formatCompactTRY(comparisonSummary.biggestIncrease.currAmount)} ·{' '}
                      {comparisonSummary.biggestIncrease.pctChange === null
                        ? 'Yeni'
                        : `+%${comparisonSummary.biggestIncrease.pctChange.toFixed(1)}`}
                    </div>
                  </>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-400">Bu ay artış gösteren kategori yok</p>
                )}
              </div>

              <div className="p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {datasetMode === 'income_only' ? 'En Çok Azalan Gelir' : 'En Çok Azalan Kategori'}
                </div>
                {comparisonSummary.biggestDecrease ? (
                  <>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {comparisonSummary.biggestDecrease.category}
                      </span>
                      <span
                        className={`text-sm font-bold font-mono-num shrink-0 ${
                          datasetMode === 'income_only' ? 'text-rose-500' : 'text-emerald-500'
                        }`}
                      >
                        {formatTRY(comparisonSummary.biggestDecrease.diff, true)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      {formatCompactTRY(comparisonSummary.biggestDecrease.prevAmount)} →{' '}
                      {formatCompactTRY(comparisonSummary.biggestDecrease.currAmount)} ·{' '}
                      {comparisonSummary.biggestDecrease.pctChange === null
                        ? '—'
                        : `%${comparisonSummary.biggestDecrease.pctChange.toFixed(1)}`}
                    </div>
                  </>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-400">Bu ay azalış gösteren kategori yok</p>
                )}
              </div>
            </div>

            {/* Grouped BarChart (Previous Month vs Selected Month) */}
            {(comparisonView === 'both' || comparisonView === 'chart') && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {comparisonSummary.rows.length > 10
                      ? 'En yüksek hacimli ilk 10 kategori gösteriliyor'
                      : 'Tüm kategoriler çubuk grafikte karşılaştırılıyor'}
                  </span>
                  <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-400" />
                      {formatMonthLabel(prevMonthKey)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{
                          backgroundColor:
                            datasetMode === 'income_only' ? '#10b981' : '#f43f5e',
                        }}
                      />
                      {formatMonthLabel(monthKey)}
                    </span>
                  </div>
                </div>

                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={comparisonSummary.chartRows}
                      margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="rgba(148, 163, 184, 0.2)"
                      />
                      <XAxis
                        dataKey="category"
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        tickFormatter={(val) => {
                          const s = String(val);
                          return s.length > 12 ? `${s.slice(0, 11)}…` : s;
                        }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={58}
                        tickFormatter={(v) => formatCompactTRY(Number(v))}
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                        content={
                          <ComparisonBarTooltip
                            prevMonthLabel={formatMonthLabel(prevMonthKey)}
                            currMonthLabel={formatMonthLabel(monthKey)}
                            isIncomeMode={datasetMode === 'income_only'}
                          />
                        }
                      />
                      <Bar
                        dataKey="prevAmount"
                        name={formatMonthLabel(prevMonthKey)}
                        fill="#94a3b8"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={26}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="currAmount"
                        name={formatMonthLabel(monthKey)}
                        fill={datasetMode === 'income_only' ? '#10b981' : '#f43f5e'}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={26}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* High-Density Comparison Table */}
            {(comparisonView === 'both' || comparisonView === 'table') && (
              <div
                className={
                  comparisonView === 'both'
                    ? 'pt-5 border-t border-slate-200/80 dark:border-slate-800/80'
                    : ''
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => handleToggleComparisonSort('category')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <span>Kategori</span>
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleComparisonSort('prevAmount')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <span>{formatMonthShort(prevMonthKey)}</span>
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleComparisonSort('currAmount')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <span>{formatMonthShort(monthKey)}</span>
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleComparisonSort('diff')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <span>Fark</span>
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="py-2.5 pl-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleComparisonSort('pctChange')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          >
                            <span>Değişim</span>
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
                      {sortedComparisonRows.map((row) => {
                        const isUp = row.diff > 0.01;
                        const isDown = row.diff < -0.01;
                        const isIncome = datasetMode === 'income_only';
                        const trendColor = !isUp && !isDown
                          ? 'text-slate-500 dark:text-slate-400'
                          : isIncome
                          ? isUp
                            ? 'text-emerald-500'
                            : 'text-rose-500'
                          : isUp
                          ? 'text-rose-500'
                          : 'text-emerald-500';

                        const isRowSelected = selectedCategory === row.category;

                        return (
                          <tr
                            key={row.category}
                            onClick={() =>
                              row.currAmount > 0
                                ? setSelectedCategory((prev) =>
                                    prev === row.category ? null : row.category,
                                  )
                                : undefined
                            }
                            className={`transition-colors ${
                              row.currAmount > 0 ? 'cursor-pointer' : ''
                            } ${
                              isRowSelected
                                ? 'bg-emerald-500/10'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/35'
                            }`}
                          >
                            <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="h-2.5 w-2.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: row.color }}
                                />
                                <span className="truncate">{row.category}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {formatTRY(row.prevAmount)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {formatTRY(row.currAmount)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap ${trendColor}`}
                            >
                              {formatTRY(row.diff, true)}
                            </td>
                            <td className={`py-2.5 pl-3 text-right font-mono-num whitespace-nowrap ${trendColor}`}>
                              <span className="inline-flex items-center justify-end gap-1 font-semibold">
                                {isUp ? (
                                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                                ) : isDown ? (
                                  <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                                ) : (
                                  <Minus className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span>
                                  {row.pctChange === null
                                    ? 'Yeni'
                                    : `${row.pctChange > 0 ? '+' : ''}%${row.pctChange.toFixed(1)}`}
                                </span>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 dark:border-slate-700/80 text-sm font-bold">
                        <td className="pt-3 pb-1 pr-3 text-slate-900 dark:text-slate-100">
                          Toplam
                        </td>
                        <td className="pt-3 pb-1 px-3 text-right font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatTRY(comparisonSummary.prevTotal)}
                        </td>
                        <td className="pt-3 pb-1 px-3 text-right font-mono-num text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatTRY(comparisonSummary.currTotal)}
                        </td>
                        <td
                          className={`pt-3 pb-1 px-3 text-right font-mono-num whitespace-nowrap ${
                            Math.abs(comparisonSummary.totalDiff) <= 0.01
                              ? 'text-slate-500 dark:text-slate-400'
                              : datasetMode === 'income_only'
                              ? comparisonSummary.totalDiff > 0
                                ? 'text-emerald-500'
                                : 'text-rose-500'
                              : comparisonSummary.totalDiff > 0
                              ? 'text-rose-500'
                              : 'text-emerald-500'
                          }`}
                        >
                          {formatTRY(comparisonSummary.totalDiff, true)}
                        </td>
                        <td
                          className={`pt-3 pb-1 pl-3 text-right font-mono-num whitespace-nowrap ${
                            Math.abs(comparisonSummary.totalDiff) <= 0.01
                              ? 'text-slate-500 dark:text-slate-400'
                              : datasetMode === 'income_only'
                              ? comparisonSummary.totalDiff > 0
                                ? 'text-emerald-500'
                                : 'text-rose-500'
                              : comparisonSummary.totalDiff > 0
                              ? 'text-rose-500'
                              : 'text-emerald-500'
                          }`}
                        >
                          {comparisonSummary.totalPctChange === null
                            ? comparisonSummary.currTotal > 0
                              ? 'Yeni'
                              : '%0,0'
                            : `${comparisonSummary.totalPctChange > 0 ? '+' : ''}%${comparisonSummary.totalPctChange.toFixed(1)}`}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Secondary Analytics Row: 6-Month BarChart + Payment Channel Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 6-Month Recharts BarChart */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="h-4 w-4 text-emerald-500 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Son 6 Ay Gelir ve Gider Trendi
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatMonthShort(sixMonthSeries[0].monthKey)} – {formatMonthShort(monthKey)} · Çubuklara tıklayarak ayı değiştirebilirsiniz
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                Gelir
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
                Harcamalar
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                Gelir/Gider
              </span>
            </div>
          </div>

          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sixMonthSeries}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                onClick={(state) => {
                  const clickedLabel = state?.activeLabel;
                  if (!clickedLabel) return;
                  const match = sixMonthSeries.find((m) => m.label === clickedLabel);
                  if (match) handleChangeMonth(match.monthKey);
                }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(148, 163, 184, 0.2)"
                />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: '#94a3b8' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={58}
                  tickFormatter={(v) => formatCompactTRY(Number(v))}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={<SixMonthBarTooltip />}
                />
                <Bar
                  dataKey="income"
                  name="Gelir"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="expensesModule"
                  name="Harcamalar"
                  fill="#3b82f6"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="ledgerExpense"
                  name="Gelir/Gider"
                  fill="#f43f5e"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Payment Method & Source Breakdown */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ödeme Şekli ve Kaynak Dağılımı
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {formatMonthLabel(monthKey)} giderlerinin kanal kırılımı
            </p>

            <div className="mt-5 divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {monthSummary.channels.map((ch) => {
                const Icon = ch.icon;
                const positiveAmount = Math.max(0, ch.amount);
                const pct =
                  monthSummary.totalExpense > 0
                    ? Math.round((positiveAmount / channelDenominator) * 100)
                    : 0;
                return (
                  <div key={ch.id} className="py-3 first:pt-1 last:pb-1">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="flex h-8 w-8 items-center justify-center rounded-lg shrink-0"
                          style={{ backgroundColor: `${ch.color}1a`, color: ch.color }}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {ch.label}
                          </div>
                          <div className="text-xs text-slate-400">
                            {ch.count} kayıt · %{pct}
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 shrink-0">
                        {formatTRY(ch.amount)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${positiveAmount > 0 ? Math.max(3, pct) : 0}%`,
                          backgroundColor: ch.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Toplam Aylık Gider</span>
            <span className="text-sm font-bold font-mono-num text-rose-500">
              {formatTRY(monthSummary.totalExpense)}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
