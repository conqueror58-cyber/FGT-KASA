import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  RotateCcw,
  Target,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { BudgetScope } from '../types/finance';
import {
  addMonths,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getExpenseInstallmentSlices,
} from '../lib/format';

interface MonthlyBudgetQuotaCardProps {
  monthKey: string;
  onMonthChange?: (nextMonth: string) => void;
}

const ALERT_PRESETS = [70, 80, 85, 90];

export function MonthlyBudgetQuotaCard({
  monthKey,
  onMonthChange,
}: MonthlyBudgetQuotaCardProps) {
  const { expenses, transactions, budgetSettings, saveBudgetSettings } = useFinans();

  const [editing, setEditing] = useState(false);
  const [targetInput, setTargetInput] = useState('');
  const [alertInput, setAlertInput] = useState('80');
  const [scopeInput, setScopeInput] = useState<BudgetScope>('personal');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) {
      setTargetInput(
        budgetSettings.monthlyBudgetTarget > 0 ? String(budgetSettings.monthlyBudgetTarget) : '',
      );
      setAlertInput(String(budgetSettings.budgetAlertPercent || 80));
      setScopeInput(budgetSettings.budgetScope || 'personal');
    }
  }, [budgetSettings, editing]);

  const { spent, transactionCount } = useMemo(() => {
    const scope = budgetSettings.budgetScope || 'personal';
    let sum = 0;
    let count = 0;

    for (const exp of expenses) {
      if (scope === 'personal' && !exp.isPersonal) continue;
      const slices = getExpenseInstallmentSlices(exp);
      for (const sl of slices) {
        if (sl.dueMonth !== monthKey) continue;
        sum += sl.amount;
        count += 1;
      }
    }

    for (const tx of transactions) {
      if (tx.type !== 'expense' || tx.category === 'Transfer') continue;
      if (!tx.date.startsWith(monthKey)) continue;
      sum += tx.amount;
      count += 1;
    }

    return {
      spent: Number(sum.toFixed(2)),
      transactionCount: count,
    };
  }, [expenses, transactions, budgetSettings.budgetScope, monthKey]);

  const target = Number(budgetSettings.monthlyBudgetTarget) || 0;
  const alertPct = Math.min(99, Math.max(1, Math.round(budgetSettings.budgetAlertPercent || 80)));
  const effectiveSpent = Math.max(0, spent);
  const percentUsed = target > 0 ? (effectiveSpent / target) * 100 : 0;
  const clampedBarPercent = Math.min(100, Math.max(0, percentUsed));
  const remaining = Number((target - spent).toFixed(2));
  const warningAmount = Number(((target * alertPct) / 100).toFixed(2));

  const isExceeded = target > 0 && spent >= target;
  const isApproaching = target > 0 && !isExceeded && percentUsed >= alertPct;

  const openEditor = () => {
    setTargetInput(target > 0 ? String(target) : '');
    setAlertInput(String(alertPct));
    setScopeInput(budgetSettings.budgetScope || 'personal');
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericTarget = Number(targetInput.replace(',', '.'));
    if (!Number.isFinite(numericTarget) || numericTarget <= 0) return;
    const numericAlert = Math.min(99, Math.max(1, Math.round(Number(alertInput) || 80)));

    setSaving(true);
    try {
      await saveBudgetSettings({
        monthlyBudgetTarget: Number(numericTarget.toFixed(2)),
        budgetAlertPercent: numericAlert,
        budgetScope: scopeInput,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await saveBudgetSettings({
        monthlyBudgetTarget: 0,
        budgetAlertPercent: alertPct,
        budgetScope: scopeInput,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const previewTarget = Number(targetInput.replace(',', '.')) || 0;
  const previewAlert = Math.min(99, Math.max(1, Math.round(Number(alertInput) || 80)));
  const previewWarningAmount = previewTarget > 0 ? (previewTarget * previewAlert) / 100 : 0;

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Target
            className={`h-4 w-4 shrink-0 ${
              isExceeded
                ? 'text-rose-500'
                : isApproaching
                  ? 'text-amber-500'
                  : 'text-emerald-500'
            }`}
          />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Aylık Bütçe Hedefi ve Harcama Kotası
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatMonthLabel(monthKey)} ·{' '}
              {budgetSettings.budgetScope === 'all' ? 'Tüm Harcamalar' : 'Bana Ait Giderler'} ·{' '}
              {transactionCount} kalem
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {onMonthChange && (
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
              <span className="min-w-[100px] text-center text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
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
          )}

          {!editing && (
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
            >
              <Pencil className="h-3.5 w-3.5 text-emerald-500" />
              {target > 0 ? 'Hedef / Kota Düzenle' : 'Bütçe Hedefi Belirle'}
            </button>
          )}
        </div>
      </div>

      {/* Inline Editor */}
      {editing && (
        <form
          onSubmit={handleSave}
          className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Aylık Bütçe Hedefi / Kota (TL)
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="Örn: 25000"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Yaklaşma Uyarı Eşiği (%)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="99"
                  required
                  value={alertInput}
                  onChange={(e) => setAlertInput(e.target.value)}
                  className="w-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
                <div className="flex flex-wrap items-center gap-1">
                  {ALERT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAlertInput(String(preset))}
                      className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                        Number(alertInput) === preset
                          ? 'bg-emerald-500 text-white'
                          : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:border-emerald-500/40'
                      }`}
                    >
                      %{preset}
                    </button>
                  ))}
                </div>
              </div>
              {previewTarget > 0 && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                  Uyarı sınırı: {formatTRY(previewWarningAmount)}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Kotaya Dahil Edilecek Harcamalar
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] p-1">
                <button
                  type="button"
                  onClick={() => setScopeInput('personal')}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    scopeInput === 'personal'
                      ? 'bg-emerald-500 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Bana Ait Giderler
                </button>
                <button
                  type="button"
                  onClick={() => setScopeInput('all')}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    scopeInput === 'all'
                      ? 'bg-emerald-500 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Tüm Harcamalar
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {target > 0 ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Hedefi Sıfırla
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                İptal
              </button>
              <button
                type="submit"
                disabled={saving || previewTarget <= 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-50"
              >
                {saving ? 'Kaydediliyor...' : 'Kaydet'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Empty State */}
      {target <= 0 && !editing && (
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Henüz aylık bütçe hedefi ve harcama kotası belirlenmedi.
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {formatMonthLabel(monthKey)} mevcut harcama toplamınız{' '}
              <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                {formatTRY(spent)}
              </span>
              . Hedef belirleyerek kota yaklaşımında otomatik uyarı alabilirsiniz.
            </p>
          </div>
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
          >
            <Target className="h-3.5 w-3.5" />
            Bütçe Hedefi Belirle
          </button>
        </div>
      )}

      {/* Active Budget Progress & Alerts */}
      {target > 0 && (
        <div className="mt-4 space-y-4">
          {/* Quota Alert Banner */}
          {isExceeded && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2 font-semibold text-rose-600 dark:text-rose-400">
                <AlertOctagon className="h-4 w-4 shrink-0" />
                <span>
                  Aylık harcama kotanız aşıldı! Hedefinizi{' '}
                  <span className="font-mono-num">{formatTRY(spent - target)}</span> aştınız.
                </span>
              </div>
              <span className="font-mono-num font-semibold text-rose-600 dark:text-rose-400">
                %{percentUsed.toFixed(1)} kullanım
              </span>
            </div>
          )}

          {isApproaching && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Harcama kotanıza yaklaşıyorsunuz (%{alertPct} uyarı eşiği geçildi). Hedefe kalan:{' '}
                  <span className="font-mono-num">{formatTRY(remaining)}</span>
                </span>
              </div>
              <span className="font-mono-num font-semibold text-amber-700 dark:text-amber-300">
                %{percentUsed.toFixed(1)} kullanım
              </span>
            </div>
          )}

          {!isExceeded && !isApproaching && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Harcamalarınız aylık bütçe hedefinizin içinde.</span>
              </div>
              <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                Uyarı eşiği: %{alertPct} ({formatTRY(warningAmount)})
              </span>
            </div>
          )}

          {/* Progress Bar with Threshold Marker */}
          <div>
            <div
              className="relative h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800/90"
              role="progressbar"
              aria-valuenow={Math.round(percentUsed)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Aylık bütçe kullanımı"
            >
              <div className="h-full w-full overflow-hidden rounded-full">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isExceeded
                      ? 'bg-rose-500'
                      : isApproaching
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${clampedBarPercent}%` }}
                />
              </div>
              {/* Alert Threshold Marker */}
              <div
                title={`Uyarı eşiği: %${alertPct} (${formatTRY(warningAmount)})`}
                className="pointer-events-none absolute top-[-3px] bottom-[-3px] w-0.5 bg-slate-800/75 dark:bg-slate-100/80"
                style={{ left: `${alertPct}%` }}
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
              <span>%0</span>
              <span>
                Uyarı: %{alertPct} ({formatTRY(warningAmount)})
              </span>
              <span>%100 ({formatTRY(target)})</span>
            </div>
          </div>

          {/* 4-Column Tabular Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800/80">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Bu Ay Harcanan</div>
              <div
                className={`mt-1 text-base sm:text-lg font-bold font-mono-num ${
                  isExceeded
                    ? 'text-rose-500'
                    : isApproaching
                      ? 'text-amber-500'
                      : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {formatTRY(spent)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Bütçe Hedefi</div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatTRY(target)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {remaining < 0 ? 'Kota Aşımı' : 'Kalan Bütçe'}
              </div>
              <div
                className={`mt-1 text-base sm:text-lg font-bold font-mono-num ${
                  remaining < 0 ? 'text-rose-500' : 'text-emerald-500'
                }`}
              >
                {formatTRY(Math.abs(remaining))}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Kullanım Oranı</div>
              <div
                className={`mt-1 text-base sm:text-lg font-bold font-mono-num ${
                  isExceeded
                    ? 'text-rose-500'
                    : isApproaching
                      ? 'text-amber-500'
                      : 'text-emerald-500'
                }`}
              >
                %{percentUsed.toFixed(1)}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
