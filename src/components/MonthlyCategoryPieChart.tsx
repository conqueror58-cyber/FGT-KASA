import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  PieChart as PieChartIcon,
  RotateCcw,
  X,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useFinans } from '../context/FinansContext';
import {
  addMonths,
  formatDateTR,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getExpenseInstallmentSlices,
} from '../lib/format';
import { exportCategoryExpensesToExcel } from '../lib/excel';
import { exportCategoryExpensesPdf } from '../lib/pdf';

const FALLBACK_PALETTE = [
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

export interface CategoryPieDatum {
  name: string;
  value: number;
  percent: number;
  count: number;
  color: string;
}

interface CategoryDetailItem {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  isRefund: boolean;
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: CategoryPieDatum }>;
}

function CategoryPieTooltip({ active, payload }: TooltipProps) {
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
      <div className="mt-1 flex items-center justify-between gap-4 font-mono-num text-slate-700 dark:text-slate-200">
        <span>{formatTRY(item.value)}</span>
        <span className="text-slate-500 dark:text-slate-400">%{item.percent.toFixed(1)}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-400">{item.count} işlem</div>
    </div>
  );
}

interface MonthlyCategoryPieChartProps {
  monthKey: string;
  onMonthChange: (nextMonth: string) => void;
  defaultScope?: 'personal' | 'all';
  includeManualLedgerExpenses?: boolean;
  title?: string;
}

export function MonthlyCategoryPieChart({
  monthKey,
  onMonthChange,
  defaultScope = 'personal',
  includeManualLedgerExpenses = true,
  title = 'Kategorilere Göre Aylık Harcama Dağılımı',
}: MonthlyCategoryPieChartProps) {
  const { expenses, transactions, categories, creditCards, accounts, people, pushToast } = useFinans();
  const [scope, setScope] = useState<'personal' | 'all'>(defaultScope);
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const cardMap = useMemo(() => new Map(creditCards.map((c) => [c.id, c])), [creditCards]);
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const personMap = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const colorByCategory = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      if (c.type === 'expense' || c.type === 'ledger_expense') {
        const key = c.name.trim().toLocaleLowerCase('tr-TR');
        if (!map.has(key) && c.color) {
          map.set(key, c.color);
        }
      }
    }
    return map;
  }, [categories]);

  const { chartData, totalAmount, refundOffsetTotal, detailsByCategory } = useMemo(() => {
    const bucket: Record<string, { total: number; count: number }> = {};
    const details: Record<string, CategoryDetailItem[]> = {};
    let refundTotal = 0;

    for (const exp of expenses) {
      if (scope === 'personal' && !exp.isPersonal) continue;
      const slices = getExpenseInstallmentSlices(exp);
      for (const sl of slices) {
        if (sl.dueMonth !== monthKey) continue;
        const cat = (exp.category || 'Diğer').trim() || 'Diğer';
        if (!bucket[cat]) bucket[cat] = { total: 0, count: 0 };
        bucket[cat].total = Number((bucket[cat].total + sl.amount).toFixed(2));
        bucket[cat].count += 1;
        if (sl.amount < 0) {
          refundTotal = Number((refundTotal + Math.abs(sl.amount)).toFixed(2));
        }

        const card = exp.cardId ? cardMap.get(exp.cardId) : undefined;
        const acc = exp.accountId ? accountMap.get(exp.accountId) : undefined;
        const payer = exp.payerPersonId ? personMap.get(exp.payerPersonId) : undefined;
        const person = exp.personId ? personMap.get(exp.personId) : undefined;
        const channelLabel =
          exp.paymentMethod === 'card'
            ? card
              ? `${card.bankName} · ${card.cardLabel}`
              : 'Kredi Kartı'
            : exp.paymentMethod === 'person'
            ? payer
              ? `Kişiler · ${payer.name}`
              : 'Kişiler'
            : acc
            ? acc.name
            : 'Nakit / Hesap';
        const isRefund = sl.amount < 0 || exp.entryType === 'refund';
        const installmentTag =
          sl.totalSlices > 1
            ? `${sl.sliceIndex}/${sl.totalSlices} ${isRefund ? 'iade' : 'taksit'}`
            : isRefund
            ? 'İade'
            : '';
        const subtitleParts = [
          channelLabel,
          person ? person.name : exp.isPersonal ? 'Bana ait' : '',
          installmentTag,
        ].filter(Boolean);

        if (!details[cat]) details[cat] = [];
        details[cat].push({
          id: `exp-${exp.id}-${sl.sliceIndex}`,
          date: exp.date,
          title: exp.description || cat,
          subtitle: subtitleParts.join(' · '),
          amount: sl.amount,
          isRefund,
        });
      }
    }

    if (includeManualLedgerExpenses) {
      for (const tx of transactions) {
        if (tx.type !== 'expense' || tx.category === 'Transfer' || !tx.date.startsWith(monthKey)) continue;
        const cat = (tx.category || 'Diğer').trim() || 'Diğer';
        if (!bucket[cat]) bucket[cat] = { total: 0, count: 0 };
        bucket[cat].total = Number((bucket[cat].total + tx.amount).toFixed(2));
        bucket[cat].count += 1;

        const acc = tx.accountId ? accountMap.get(tx.accountId) : undefined;
        if (!details[cat]) details[cat] = [];
        details[cat].push({
          id: `tx-${tx.id}`,
          date: tx.date,
          title: tx.title || cat,
          subtitle: `Gelir/Gider · ${acc ? acc.name : 'Hesap İşlemi'}`,
          amount: tx.amount,
          isRefund: false,
        });
      }
    }

    for (const key of Object.keys(details)) {
      details[key].sort((a, b) => b.date.localeCompare(a.date));
    }

    const positiveEntries = Object.entries(bucket)
      .filter(([, v]) => v.total > 0.01)
      .sort((a, b) => b[1].total - a[1].total);

    const sum = Number(positiveEntries.reduce((s, [, v]) => s + v.total, 0).toFixed(2));

    const data: CategoryPieDatum[] = positiveEntries.map(([name, info], idx) => {
      const mappedColor = colorByCategory.get(name.toLocaleLowerCase('tr-TR'));
      return {
        name,
        value: info.total,
        percent: sum > 0 ? Number(((info.total / sum) * 100).toFixed(1)) : 0,
        count: info.count,
        color: mappedColor || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
      };
    });

    return {
      chartData: data,
      totalAmount: sum,
      refundOffsetTotal: refundTotal,
      detailsByCategory: details,
    };
  }, [
    expenses,
    transactions,
    scope,
    monthKey,
    includeManualLedgerExpenses,
    colorByCategory,
    cardMap,
    accountMap,
    personMap,
  ]);

  const activeCategoryName = hoveredName ?? selectedName;
  const activeDatum = useMemo(
    () => chartData.find((d) => d.name === activeCategoryName) ?? null,
    [chartData, activeCategoryName],
  );
  const selectedDatum = useMemo(
    () => (selectedName ? chartData.find((d) => d.name === selectedName) ?? null : null),
    [chartData, selectedName],
  );
  const selectedDetails = useMemo(
    () => (selectedName ? detailsByCategory[selectedName] ?? [] : []),
    [detailsByCategory, selectedName],
  );

  const scopeLabel = scope === 'personal' ? 'Bana Ait' : 'Tüm Harcamalar';

  const handleExportCategoryExcel = () => {
    if (!selectedDatum || selectedDetails.length === 0) return;
    try {
      exportCategoryExpensesToExcel({
        categoryName: selectedDatum.name,
        monthKey,
        scopeLabel,
        totalAmount: selectedDatum.value,
        items: selectedDetails,
      });
      pushToast(`${selectedDatum.name} harcamaları Excel olarak indirildi.`);
    } catch {
      pushToast('Excel oluşturulurken bir hata oluştu.', 'error');
    }
  };

  const handleExportCategoryPdf = async () => {
    if (!selectedDatum || selectedDetails.length === 0) return;
    setExportingPdf(true);
    try {
      await exportCategoryExpensesPdf({
        categoryName: selectedDatum.name,
        monthKey,
        scopeLabel,
        totalAmount: selectedDatum.value,
        items: selectedDetails,
      });
      pushToast(`${selectedDatum.name} harcamaları PDF olarak indirildi.`);
    } catch {
      pushToast('PDF oluşturulurken bir hata oluştu.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <PieChartIcon className="h-4 w-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatMonthLabel(monthKey)} · {chartData.length} kategori
              {refundOffsetTotal > 0 ? ` · ${formatTRY(refundOffsetTotal)} iade düşüldü` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 ml-auto">
          {/* Scope Toggle */}
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-0.5">
            <button
              type="button"
              onClick={() => {
                setScope('personal');
                setSelectedName(null);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'personal'
                  ? 'bg-emerald-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Bana Ait
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('all');
                setSelectedName(null);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'all'
                  ? 'bg-emerald-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Tüm Harcamalar
            </button>
          </div>

          {/* Month Switcher */}
          <div className="flex items-center gap-1.5">
            {monthKey !== getCurrentMonthKey() && (
              <button
                type="button"
                onClick={() => onMonthChange(getCurrentMonthKey())}
                className="rounded-lg border border-slate-200 dark:border-slate-700/80 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 hover:text-emerald-500 whitespace-nowrap"
              >
                Bu Ay
              </button>
            )}
            <button
              type="button"
              onClick={() => onMonthChange(addMonths(monthKey, -1))}
              aria-label="Önceki ay"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[104px] text-center text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {formatMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => onMonthChange(addMonths(monthKey, 1))}
              aria-label="Sonraki ay"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {chartData.length === 0 ? (
        <div className="mt-5 flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            {formatMonthLabel(monthKey)} dönemi için kategorize harcama bulunmuyor.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Farklı bir ay seçebilir veya harcama kapsamını değiştirebilirsiniz.
          </p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Recharts Pie / Donut Chart */}
          <div className="lg:col-span-5 relative h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={98}
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                  onMouseEnter={(_, idx) => {
                    const target = chartData[idx];
                    if (target) setHoveredName(target.name);
                  }}
                  onMouseLeave={() => setHoveredName(null)}
                  onClick={(_, idx) => {
                    const target = chartData[idx];
                    if (!target) return;
                    setSelectedName((prev) => (prev === target.name ? null : target.name));
                  }}
                >
                  {chartData.map((entry) => {
                    const dimmed = Boolean(activeCategoryName && activeCategoryName !== entry.name);
                    return (
                      <Cell
                        key={entry.name}
                        fill={entry.color}
                        fillOpacity={dimmed ? 0.32 : 1}
                        className="cursor-pointer transition-opacity duration-150 outline-none"
                      />
                    );
                  })}
                </Pie>
                <Tooltip content={<CategoryPieTooltip />} />
              </PieChart>
            </ResponsiveContainer>

            {/* Center Readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
                {activeDatum ? activeDatum.name : 'Aylık Toplam'}
              </span>
              <span className="mt-0.5 text-xs sm:text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatTRY(activeDatum ? activeDatum.value : totalAmount)}
              </span>
              {activeDatum && (
                <span className="text-[11px] font-mono-num text-emerald-500 font-semibold">
                  %{activeDatum.percent.toFixed(1)}
                </span>
              )}
            </div>
          </div>

          {/* Clean Hairline Category Breakdown List */}
          <div className="lg:col-span-7 divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {chartData.map((cat) => {
              const isActive = activeCategoryName === cat.name;
              const isSelected = selectedName === cat.name;
              return (
                <button
                  key={cat.name}
                  type="button"
                  onMouseEnter={() => setHoveredName(cat.name)}
                  onMouseLeave={() => setHoveredName(null)}
                  onClick={() =>
                    setSelectedName((prev) => (prev === cat.name ? null : cat.name))
                  }
                  className={`w-full flex items-center justify-between gap-3 py-2.5 px-2 text-left transition-colors rounded-lg cursor-pointer ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-slate-800/70 ring-1 ring-emerald-500/40'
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
                          {cat.count} işlem
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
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

            {/* Total Summary Row */}
            <div className="flex items-center justify-between gap-3 pt-3 pb-1 px-2 border-t-2 border-slate-200 dark:border-slate-700/80">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Toplam
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {chartData.reduce((s, c) => s + c.count, 0)} işlem
                </span>
              </div>
              <div className="text-right shrink-0 pl-2">
                <div className="text-sm font-bold font-mono-num text-emerald-500">
                  {formatTRY(totalAmount)}
                </div>
                <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                  %100
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Selected Category Expense Drill-Down List */}
      {selectedDatum && selectedDetails.length > 0 && (
        <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1729] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="h-3 w-3 rounded-xs shrink-0"
                style={{ backgroundColor: selectedDatum.color }}
              />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {selectedDatum.name} — {formatMonthLabel(monthKey)} Harcamaları
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {selectedDetails.length} işlem · Net Toplam {formatTRY(selectedDatum.value)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportCategoryExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                Excel İndir
              </button>
              <button
                type="button"
                onClick={handleExportCategoryPdf}
                disabled={exportingPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5 text-rose-500" />
                {exportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedName(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Kapat
              </button>
            </div>
          </div>

          <div className="mt-2 divide-y divide-slate-200/70 dark:divide-slate-800/70 max-h-72 overflow-y-auto pr-1">
            {selectedDetails.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 py-2.5 text-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-lg shrink-0 ${
                      item.isRefund
                        ? 'bg-emerald-500/12 text-emerald-500'
                        : 'bg-rose-500/12 text-rose-500'
                    }`}
                  >
                    {item.isRefund ? (
                      <RotateCcw className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {formatDateTR(item.date)} · {item.subtitle}
                    </div>
                  </div>
                </div>
                <span
                  className={`font-mono-num font-semibold shrink-0 ${
                    item.isRefund
                      ? 'text-emerald-500'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {item.isRefund
                    ? `-${formatTRY(Math.abs(item.amount))}`
                    : formatTRY(item.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
