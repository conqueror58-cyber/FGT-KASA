import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  CreditCard,
  Repeat,
  Scale,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { PeriodSelector } from '../components/PeriodSelector';
import { MonthlyCategoryPieChart } from '../components/MonthlyCategoryPieChart';
import {
  addMonths,
  formatCompactTRY,
  formatDateTR,
  formatMonthShort,
  formatTRY,
  getExpenseInstallmentSlices,
  getPeriodSubtitle,
  isDateInPeriod,
  isMonthInPeriod,
} from '../lib/format';

export function OverviewPage() {
  const {
    accounts,
    accountBalances,
    transactions,
    expenses,
    collections,
    installments,
    cardMetricsMap,
    personMetricsMap,
    upcomingPayments,
    periodPreset,
    setPeriodPreset,
    anchorMonth,
    setAnchorMonth,
    setActivePage,
  } = useFinans();

  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const cashTotal = useMemo(
    () =>
      accounts
        .filter((a) => a.type === 'cash')
        .reduce((sum, a) => sum + (accountBalances[a.id] ?? a.openingBalance), 0),
    [accounts, accountBalances],
  );

  const bankTotal = useMemo(
    () =>
      accounts
        .filter((a) => a.type === 'bank')
        .reduce((sum, a) => sum + (accountBalances[a.id] ?? a.openingBalance), 0),
    [accounts, accountBalances],
  );

  const netWorth = cashTotal + bankTotal;

  const periodIncome = useMemo(
    () =>
      transactions
        .filter(
          (t) =>
            t.type === 'income' &&
            t.category !== 'Transfer' &&
            isDateInPeriod(t.date, periodPreset, anchorMonth),
        )
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions, periodPreset, anchorMonth],
  );

  const periodPersonalExpense = useMemo(() => {
    const manualExpenses = transactions
      .filter(
        (t) =>
          t.type === 'expense' &&
          t.category !== 'Transfer' &&
          isDateInPeriod(t.date, periodPreset, anchorMonth),
      )
      .reduce((sum, t) => sum + t.amount, 0);

    const personalSlices = expenses
      .filter((e) => e.isPersonal)
      .flatMap((e) => getExpenseInstallmentSlices(e))
      .filter((s) => isMonthInPeriod(s.dueMonth, periodPreset, anchorMonth))
      .reduce((sum, s) => sum + s.amount, 0);

    return manualExpenses + personalSlices;
  }, [transactions, expenses, periodPreset, anchorMonth]);

  const activeInstallments = useMemo(
    () => installments.filter((ins) => ins.paidMonths < ins.totalMonths),
    [installments],
  );

  const monthlyInstallmentBurden = useMemo(
    () => activeInstallments.reduce((sum, ins) => sum + ins.monthlyAmount, 0),
    [activeInstallments],
  );

  const totalPeriodExpense = periodPersonalExpense + monthlyInstallmentBurden;

  const personReceivableStats = useMemo(() => {
    const metrics = Object.values(personMetricsMap);
    const remaining = metrics.reduce((sum, m) => sum + m.remainingReceivable, 0);
    const periodCollected = metrics.reduce(
      (sum, m) => sum + m.periodCollected + m.periodPaidByPerson,
      0,
    );
    return { remaining, periodCollected };
  }, [personMetricsMap]);

  const cardDebtStats = useMemo(() => {
    const metrics = Object.values(cardMetricsMap);
    const currentDue = metrics.reduce((sum, m) => sum + m.currentPeriodDue, 0);
    const futureDue = metrics.reduce((sum, m) => sum + m.futurePeriodsDue, 0);
    return {
      total: currentDue + futureDue,
      currentDue,
      futureDue,
    };
  }, [cardMetricsMap]);

  const realNetPosition = useMemo(
    () =>
      Number(
        (netWorth + personReceivableStats.remaining - cardDebtStats.total).toFixed(2),
      ),
    [netWorth, personReceivableStats.remaining, cardDebtStats.total],
  );

  // Last 6 months chart data
  const sixMonthData = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => addMonths(anchorMonth, i - 5));
    return months.map((mKey) => {
      const income = transactions
        .filter((t) => t.type === 'income' && t.category !== 'Transfer' && t.date.startsWith(mKey))
        .reduce((s, t) => s + t.amount, 0);

      const manualExp = transactions
        .filter((t) => t.type === 'expense' && t.category !== 'Transfer' && t.date.startsWith(mKey))
        .reduce((s, t) => s + t.amount, 0);

      const sliceExp = expenses
        .filter((e) => e.isPersonal)
        .flatMap((e) => getExpenseInstallmentSlices(e))
        .filter((sl) => sl.dueMonth === mKey)
        .reduce((s, sl) => s + sl.amount, 0);

      const collected = collections
        .filter(
          (c) =>
            (c.direction ?? 'collection') === 'collection' &&
            (c.periodMonth || c.date.slice(0, 7)) === mKey,
        )
        .reduce((s, c) => s + c.amount, 0);

      return {
        monthKey: mKey,
        label: formatMonthShort(mKey),
        income,
        expense: manualExp + sliceExp,
        collected,
      };
    });
  }, [anchorMonth, transactions, expenses, collections]);

  const chartMax = useMemo(() => {
    const maxVal = sixMonthData.reduce(
      (max, d) => Math.max(max, d.income, d.expense, d.collected),
      0,
    );
    if (maxVal <= 0) return 100000;
    const step = Math.pow(10, Math.floor(Math.log10(maxVal)));
    return Math.ceil(maxVal / step) * step;
  }, [sixMonthData]);

  const yTicks = [1, 0.75, 0.5, 0.25, 0].map((ratio) => chartMax * ratio);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Genel Bakış
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Seçilen döneme göre finans özeti
        </p>
      </div>

      <PeriodSelector
        preset={periodPreset}
        onPresetChange={setPeriodPreset}
        anchorMonth={anchorMonth}
        onAnchorMonthChange={setAnchorMonth}
      />

      {/* Gerçek Net Durum Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                realNetPosition >= 0
                  ? 'bg-emerald-500/12 text-emerald-500'
                  : 'bg-rose-500/12 text-rose-500'
              }`}
            >
              <Scale className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Gerçek Net Durum
                </h2>
                <span
                  className={`text-xs font-semibold ${
                    realNetPosition >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  · {realNetPosition >= 0 ? 'Artı Bakiye' : 'Eksi Bakiye'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Kasa ve banka bakiyeniz ile alacaklarınız toplamından güncel kart borçları düşülmüş net durumunuz
              </p>
            </div>
          </div>

          <div
            className={`text-2xl sm:text-3xl font-bold font-mono-num ${
              realNetPosition >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {formatTRY(realNetPosition, true)}
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Kasa + Banka (+)</div>
            <div className="mt-1 text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatTRY(netWorth)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Kişilerden Alacak (+)</div>
            <div className="mt-1 text-sm sm:text-base font-bold font-mono-num text-teal-500">
              {formatTRY(personReceivableStats.remaining)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Toplam Kart Borcu (−)</div>
            <div className="mt-1 text-sm sm:text-base font-bold font-mono-num text-rose-500">
              {formatTRY(cardDebtStats.total)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Net Finansal Fark</div>
            <div
              className={`mt-1 text-sm sm:text-base font-bold font-mono-num ${
                realNetPosition >= 0 ? 'text-emerald-500' : 'text-rose-500'
              }`}
            >
              {formatTRY(realNetPosition, true)}
            </div>
          </div>
        </div>
      </section>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Net Varlık */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
              <Wallet className="h-4 w-4" />
            </div>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Net Varlık
            </span>
          </div>
          <div className="mt-4 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatTRY(netWorth)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Kasa {formatTRY(cashTotal)} · Banka {formatTRY(bankTotal)}
          </div>
        </div>

        {/* Bu Dönem Gelir */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Bu Dönem Gelir
            </span>
          </div>
          <div className="mt-4 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatTRY(periodIncome)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {getPeriodSubtitle(periodPreset, anchorMonth)}
          </div>
        </div>

        {/* Bu Dönem Gider */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/12 text-rose-500">
              <TrendingDown className="h-4 w-4" />
            </div>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Bu Dönem Gider
            </span>
          </div>
          <div className="mt-4 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatTRY(totalPeriodExpense)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Harcama {formatTRY(periodPersonalExpense)} · Taksit {formatTRY(monthlyInstallmentBurden)}
          </div>
        </div>

        {/* Kişilerden Kalan Alacak */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/12 text-teal-500">
              <Users className="h-4 w-4" />
            </div>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Kişilerden Kalan Alacak
            </span>
          </div>
          <div className="mt-4 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatTRY(personReceivableStats.remaining)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Bu dönem tahsil edilen {formatTRY(personReceivableStats.periodCollected)}
          </div>
        </div>

        {/* Toplam Kart Borcu */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-500/15 text-slate-500 dark:text-slate-300">
              <CreditCard className="h-4 w-4" />
            </div>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Toplam Kart Borcu
            </span>
          </div>
          <div className="mt-4 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatTRY(cardDebtStats.total)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Bu dönem ödenecek {formatTRY(cardDebtStats.currentDue)} · Gelecek dönemler{' '}
            {formatTRY(cardDebtStats.futureDue)}
          </div>
        </div>

        {/* Aylık Taksit Yükü */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
              <CalendarClock className="h-4 w-4" />
            </div>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Aylık Taksit Yükü
            </span>
          </div>
          <div className="mt-4 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatTRY(monthlyInstallmentBurden)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {activeInstallments.length} aktif taksit
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* 6-Month Bar Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="h-4 w-4 text-emerald-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Son 6 Ay: Gelir, Gider, Tahsilat
              </h2>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                Gelir
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                Gider
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
                Tahsilat
              </span>
            </div>
          </div>

          <div className="mt-6 relative h-64 flex">
            {/* Y-Axis Labels */}
            <div className="flex flex-col justify-between pr-3 pb-7 text-[11px] font-mono-num text-slate-400 text-right w-16 shrink-0">
              {yTicks.map((val, idx) => (
                <span key={idx}>{formatCompactTRY(val)}</span>
              ))}
            </div>

            {/* Plot Area */}
            <div className="flex-1 relative flex flex-col">
              <div className="flex-1 relative border-b border-slate-200 dark:border-slate-800">
                {/* Horizontal gridlines */}
                {[0, 25, 50, 75].map((pct) => (
                  <div
                    key={pct}
                    style={{ top: `${pct}%` }}
                    className="absolute inset-x-0 border-t border-dashed border-slate-200/70 dark:border-slate-800/70 pointer-events-none"
                  />
                ))}

                {/* Month Bar Groups */}
                <div className="relative z-10 h-full grid grid-cols-6 gap-2 px-2 items-end">
                  {sixMonthData.map((d) => {
                    const incH = Math.min(100, Math.max(0, (d.income / chartMax) * 100));
                    const expH = Math.min(100, Math.max(0, (d.expense / chartMax) * 100));
                    const colH = Math.min(100, Math.max(0, (d.collected / chartMax) * 100));
                    const isHovered = hoveredMonth === d.monthKey;

                    return (
                      <div
                        key={d.monthKey}
                        onMouseEnter={() => setHoveredMonth(d.monthKey)}
                        onMouseLeave={() => setHoveredMonth(null)}
                        className="relative h-full flex items-end justify-center gap-1.5 group cursor-default"
                      >
                        {isHovered && (
                          <div className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11192b] p-2.5 shadow-xl text-xs pointer-events-none">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                              {d.label}
                            </div>
                            <div className="flex justify-between text-emerald-500 font-mono-num">
                              <span>Gelir:</span>
                              <span>{formatTRY(d.income)}</span>
                            </div>
                            <div className="flex justify-between text-rose-500 font-mono-num">
                              <span>Gider:</span>
                              <span>{formatTRY(d.expense)}</span>
                            </div>
                            <div className="flex justify-between text-blue-500 font-mono-num">
                              <span>Tahsilat:</span>
                              <span>{formatTRY(d.collected)}</span>
                            </div>
                          </div>
                        )}

                        <div
                          style={{ height: `${Math.max(incH, d.income > 0 ? 3 : 0)}%` }}
                          className="w-3 sm:w-4 rounded-t-md bg-emerald-500 transition-all duration-200 group-hover:brightness-110"
                        />
                        <div
                          style={{ height: `${Math.max(expH, d.expense > 0 ? 3 : 0)}%` }}
                          className="w-3 sm:w-4 rounded-t-md bg-rose-500 transition-all duration-200 group-hover:brightness-110"
                        />
                        <div
                          style={{ height: `${Math.max(colH, d.collected > 0 ? 3 : 0)}%` }}
                          className="w-3 sm:w-4 rounded-t-md bg-blue-500 transition-all duration-200 group-hover:brightness-110"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* X-Axis Labels */}
              <div className="h-7 grid grid-cols-6 gap-2 px-2 pt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                {sixMonthData.map((d) => (
                  <span key={d.monthKey} className="truncate">
                    {d.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Upcoming Payments */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 flex flex-col">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Yaklaşan Ödemeler
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Kart son ödeme günleri, taksit ve sabit ödeme vadeleri
            </p>
          </div>

          <div className="mt-4 flex-1 space-y-2.5">
            {upcomingPayments.length === 0 ? (
              <div className="h-full min-h-[160px] flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Henüz yaklaşan kart veya taksit ödemesi yok.
                </p>
              </div>
            ) : (
              upcomingPayments.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.targetPage)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 p-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
                      {item.kind === 'card' ? (
                        <CreditCard className="h-4 w-4" />
                      ) : item.kind === 'recurring' ? (
                        <Repeat className="h-4 w-4" />
                      ) : (
                        <CalendarClock className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle} · {formatDateTR(item.dueDate)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {item.kind === 'recurring' && item.amount <= 0 ? (
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Değişken
                        </span>
                      ) : (
                        formatTRY(item.amount)
                      )}
                    </div>
                    <div
                      className={`text-xs font-medium ${
                        item.daysLeft <= 3 ? 'text-rose-500' : 'text-amber-500'
                      }`}
                    >
                      {item.daysLeft < 0
                        ? `${Math.abs(item.daysLeft)} gün gecikti`
                        : item.daysLeft === 0
                        ? 'Bugün'
                        : `${item.daysLeft} gün kaldı`}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Monthly Category Pie Chart */}
      <MonthlyCategoryPieChart
        monthKey={anchorMonth}
        onMonthChange={setAnchorMonth}
        defaultScope="personal"
        includeManualLedgerExpenses
      />
    </div>
  );
}
