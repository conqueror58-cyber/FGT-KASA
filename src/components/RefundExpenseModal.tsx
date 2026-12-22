import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { Expense } from '../types/finance';
import {
  addMonths,
  formatDateTR,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getTodayDateStr,
} from '../lib/format';

interface RefundExpenseModalProps {
  expense: Expense | null;
  onClose: () => void;
}

function monthDiffInclusive(startMonth: string, endMonth: string): number {
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return 1;
  return (ey - sy) * 12 + (em - sm) + 1;
}

export function RefundExpenseModal({ expense, onClose }: RefundExpenseModalProps) {
  const { expenses, creditCards, people, anchorMonth, saveRefundExpense, pushToast } = useFinans();

  const [refundType, setRefundType] = useState<'full' | 'partial'>('full');
  const [distributionMode, setDistributionMode] = useState<'installments' | 'single'>('installments');
  const [amount, setAmount] = useState('');
  const [refundDate, setRefundDate] = useState(getTodayDateStr());
  const [dueMonth, setDueMonth] = useState(getCurrentMonthKey());
  const [installmentCount, setInstallmentCount] = useState('1');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const refundStats = useMemo(() => {
    if (!expense) {
      return {
        originalEffective: 0,
        alreadyRefunded: 0,
        remainingRefundable: 0,
        origCount: 1,
        origLastMonth: getCurrentMonthKey(),
      };
    }
    const originalEffective = expense.pointsUsed ? expense.statementAmount : expense.amount;
    const linkedRefunds = expenses.filter(
      (e) => e.entryType === 'refund' && e.refundOfExpenseId === expense.id,
    );
    const alreadyRefunded = Number(
      linkedRefunds
        .reduce((sum, r) => sum + (r.pointsUsed ? r.statementAmount : r.amount), 0)
        .toFixed(2),
    );
    const remainingRefundable = Math.max(
      0,
      Number((originalEffective - alreadyRefunded).toFixed(2)),
    );
    const origCount = Math.max(1, expense.installmentCount || 1);
    const origLastMonth = addMonths(expense.dueMonth, origCount - 1);
    return {
      originalEffective,
      alreadyRefunded,
      remainingRefundable,
      origCount,
      origLastMonth,
    };
  }, [expense, expenses]);

  const card = useMemo(
    () => (expense?.cardId ? creditCards.find((c) => c.id === expense.cardId) : undefined),
    [expense, creditCards],
  );

  const payerPerson = useMemo(
    () =>
      expense?.payerPersonId ? people.find((p) => p.id === expense.payerPersonId) : undefined,
    [expense, people],
  );

  const person = useMemo(
    () => (expense?.personId ? people.find((p) => p.id === expense.personId) : undefined),
    [expense, people],
  );

  const computeSuggestedRefundMonth = (txDate: string) => {
    const baseMonth = txDate.slice(0, 7) || getCurrentMonthKey();
    if (expense?.paymentMethod !== 'card') return baseMonth;
    const cutoff = card?.cutoffDay || 23;
    const day = Number(txDate.slice(8, 10)) || 1;
    return day > cutoff ? addMonths(baseMonth, 1) : baseMonth;
  };

  useEffect(() => {
    if (!expense) return;
    const today = getTodayDateStr();
    const suggested = computeSuggestedRefundMonth(today);
    const { remainingRefundable, origCount, origLastMonth } = refundStats;

    setRefundType('full');
    setAmount(remainingRefundable > 0 ? String(remainingRefundable) : '');
    setRefundDate(today);
    setDescription(`İade: ${expense.description}`);

    if (origCount > 1) {
      let defaultStart = expense.dueMonth;
      if (suggested >= expense.dueMonth && suggested <= origLastMonth) {
        defaultStart = suggested;
      } else if (suggested > origLastMonth) {
        defaultStart = suggested;
      }

      if (defaultStart <= origLastMonth) {
        const remainingPeriods = Math.min(
          60,
          Math.max(1, monthDiffInclusive(defaultStart, origLastMonth)),
        );
        setDistributionMode('installments');
        setDueMonth(defaultStart);
        setInstallmentCount(String(remainingPeriods));
      } else {
        setDistributionMode('single');
        setDueMonth(defaultStart);
        setInstallmentCount('1');
      }
    } else {
      setDistributionMode('single');
      setDueMonth(suggested >= expense.dueMonth ? suggested : expense.dueMonth);
      setInstallmentCount('1');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expense?.id]);

  const monthOptions = useMemo(() => {
    if (!expense) return [];
    const startBase = expense.dueMonth < anchorMonth ? expense.dueMonth : anchorMonth;
    const endBase =
      refundStats.origLastMonth > anchorMonth ? refundStats.origLastMonth : anchorMonth;
    const minMonth = addMonths(startBase, -3);
    const maxMonth = addMonths(endBase, 12);
    const total = Math.max(1, Math.min(120, monthDiffInclusive(minMonth, maxMonth)));
    const list: string[] = [];
    for (let i = 0; i < total; i++) {
      list.push(addMonths(minMonth, i));
    }
    if (!list.includes(dueMonth)) {
      list.push(dueMonth);
      list.sort();
    }
    return list;
  }, [expense, anchorMonth, refundStats.origLastMonth, dueMonth]);

  const previewSlices = useMemo(() => {
    const numAmt = Number(amount) || 0;
    const count =
      distributionMode === 'single'
        ? 1
        : Math.min(60, Math.max(1, Math.round(Number(installmentCount) || 1)));
    if (numAmt <= 0) return [];
    const perSliceRaw = Math.floor((numAmt / count) * 100) / 100;
    const remainder = Number((numAmt - perSliceRaw * count).toFixed(2));
    return Array.from({ length: count }, (_, idx) => ({
      index: idx + 1,
      dueMonth: addMonths(dueMonth, idx),
      amount: idx === 0 ? Number((perSliceRaw + remainder).toFixed(2)) : perSliceRaw,
    }));
  }, [amount, distributionMode, installmentCount, dueMonth]);

  if (!expense) return null;

  const handleSelectRefundType = (nextType: 'full' | 'partial') => {
    setRefundType(nextType);
    if (nextType === 'full') {
      setAmount(
        refundStats.remainingRefundable > 0 ? String(refundStats.remainingRefundable) : '',
      );
    } else {
      setAmount('');
    }
  };

  const handleSelectDistributionMode = (mode: 'installments' | 'single') => {
    setDistributionMode(mode);
    if (mode === 'single') {
      setInstallmentCount('1');
    } else {
      const remaining =
        dueMonth <= refundStats.origLastMonth
          ? Math.min(60, Math.max(1, monthDiffInclusive(dueMonth, refundStats.origLastMonth)))
          : refundStats.origCount;
      setInstallmentCount(String(remaining));
    }
  };

  const handleDueMonthChange = (nextMonth: string) => {
    setDueMonth(nextMonth);
    if (distributionMode === 'installments' && refundStats.origCount > 1) {
      if (nextMonth <= refundStats.origLastMonth) {
        const remaining = Math.min(
          60,
          Math.max(1, monthDiffInclusive(nextMonth, refundStats.origLastMonth)),
        );
        setInstallmentCount(String(remaining));
      } else {
        setInstallmentCount('1');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      pushToast('Lütfen geçerli bir iade tutarı girin.', 'error');
      return;
    }
    if (numericAmount > refundStats.remainingRefundable + 0.01) {
      pushToast(
        `İade tutarı kalan tutarı (${formatTRY(refundStats.remainingRefundable)}) aşamaz.`,
        'error',
      );
      return;
    }
    if (!description.trim()) {
      pushToast('Lütfen iade açıklaması girin.', 'error');
      return;
    }

    const finalCount =
      distributionMode === 'single'
        ? 1
        : Math.min(60, Math.max(1, Math.round(Number(installmentCount) || 1)));

    setSubmitting(true);
    try {
      await saveRefundExpense(expense, {
        amount: Number(numericAmount.toFixed(2)),
        date: refundDate,
        dueMonth,
        installmentCount: finalCount,
        description: description.trim(),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
              <RotateCcw className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Harcama İadesi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tam veya kısmi iade · Dönem bazlı kayıt
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Original Expense Summary */}
        <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-3.5 space-y-2 text-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {expense.description}
              </div>
              <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                {formatDateTR(expense.date)} ·{' '}
                {expense.paymentMethod === 'person'
                  ? payerPerson
                    ? `Kişiler · ${payerPerson.name}`
                    : 'Kişiler'
                  : expense.paymentMethod === 'cash'
                  ? 'Nakit'
                  : card?.cardLabel || 'Kredi Kartı'}
                {person ? ` · ${person.name}` : expense.isPersonal ? ' · Bana ait' : ''}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatTRY(refundStats.originalEffective)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {refundStats.origCount > 1
                  ? `${refundStats.origCount} taksit (${formatMonthLabel(expense.dueMonth)} – ${formatMonthLabel(refundStats.origLastMonth)})`
                  : `Tek çekim (${formatMonthLabel(expense.dueMonth)})`}
              </div>
            </div>
          </div>

          {refundStats.alreadyRefunded > 0 && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 font-mono-num">
              <span className="text-slate-500 dark:text-slate-400">
                Önceki İadeler: {formatTRY(refundStats.alreadyRefunded)}
              </span>
              <span className="font-semibold text-emerald-500">
                İade Edilebilir: {formatTRY(refundStats.remainingRefundable)}
              </span>
            </div>
          )}
        </div>

        {refundStats.remainingRefundable <= 0.01 ? (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-600 dark:text-emerald-300">
            Bu harcamanın tamamı zaten iade edilmiş görünüyor.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {/* Refund Scope Toggle */}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                İade Kapsamı
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectRefundType('full')}
                  className={`rounded-xl border py-2 px-3 text-xs font-semibold transition-colors ${
                    refundType === 'full'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Tam İade ({formatTRY(refundStats.remainingRefundable)})
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectRefundType('partial')}
                  className={`rounded-xl border py-2 px-3 text-xs font-semibold transition-colors ${
                    refundType === 'partial'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Kısmi İade (Tutar Yaz)
                </button>
              </div>
            </div>

            {/* Amount & Date */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  İade Tutarı (TL)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={refundStats.remainingRefundable}
                  required
                  value={amount}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAmount(val);
                    const n = Number(val) || 0;
                    setRefundType(
                      Math.abs(n - refundStats.remainingRefundable) <= 0.01 ? 'full' : 'partial',
                    );
                  }}
                  placeholder={`En fazla ${refundStats.remainingRefundable}`}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  İade Tarihi
                </label>
                <input
                  type="date"
                  required
                  value={refundDate}
                  onChange={(e) => setRefundDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                İade Açıklaması
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Örn: İade: Ürün iadesi"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            {/* Distribution Mode for Installment Purchases */}
            {refundStats.origCount > 1 && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Taksitli İade Dağıtımı
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectDistributionMode('installments')}
                    className={`rounded-xl border py-2 px-3 text-xs font-semibold transition-colors ${
                      distributionMode === 'installments'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Dönemlerine Göre Dağıt
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectDistributionMode('single')}
                    className={`rounded-xl border py-2 px-3 text-xs font-semibold transition-colors ${
                      distributionMode === 'single'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Tek Döneme Yaz (Peşin)
                  </button>
                </div>
              </div>
            )}

            {/* Start Period & Period Count */}
            <div
              className={
                distributionMode === 'installments' && refundStats.origCount > 1
                  ? 'grid grid-cols-2 gap-3'
                  : 'grid grid-cols-1'
              }
            >
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  {distributionMode === 'installments' && refundStats.origCount > 1
                    ? 'İlk İade Dönemi'
                    : 'İade Dönemi'}
                </label>
                <select
                  value={dueMonth}
                  onChange={(e) => handleDueMonthChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  {monthOptions.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>

              {distributionMode === 'installments' && refundStats.origCount > 1 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    İade Dönem Sayısı
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    required
                    value={installmentCount}
                    onChange={(e) => setInstallmentCount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            {/* Live Period-by-Period Preview */}
            {previewSlices.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#11192b]/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Dönemlere Göre İade Özeti ({previewSlices.length} dönem)</span>
                  <span className="font-mono-num text-emerald-500">
                    -{formatTRY(Number(amount) || 0)}
                  </span>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {previewSlices.map((sl) => (
                    <div
                      key={sl.dueMonth}
                      className="flex items-center justify-between text-xs py-1 border-b border-slate-200/60 dark:border-slate-800/60 last:border-b-0"
                    >
                      <span className="text-slate-600 dark:text-slate-400">
                        {previewSlices.length > 1 ? `${sl.index}/${previewSlices.length} · ` : ''}
                        {formatMonthLabel(sl.dueMonth)}
                      </span>
                      <span className="font-semibold font-mono-num text-emerald-500">
                        -{formatTRY(sl.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300"
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50"
              >
                {submitting ? 'Kaydediliyor...' : 'İade Kaydını Oluştur'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
