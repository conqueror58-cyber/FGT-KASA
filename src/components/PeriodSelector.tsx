import React from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { PeriodPreset } from '../types/finance';
import { addMonths, getPeriodSubtitle } from '../lib/format';

interface PeriodSelectorProps {
  preset: PeriodPreset;
  onPresetChange: (preset: PeriodPreset) => void;
  anchorMonth: string;
  onAnchorMonthChange: (month: string) => void;
}

const PRESET_OPTIONS: { value: PeriodPreset; label: string }[] = [
  { value: 'this_month', label: 'Bu ay' },
  { value: 'last_month', label: 'Geçen ay' },
  { value: 'last_3_months', label: 'Son 3 ay' },
  { value: 'this_year', label: 'Bu yıl' },
  { value: 'all_time', label: 'Tüm zamanlar' },
];

export function PeriodSelector({
  preset,
  onPresetChange,
  anchorMonth,
  onAnchorMonthChange,
}: PeriodSelectorProps) {
  const stepMonth = (delta: number) => {
    if (preset === 'this_year') {
      onAnchorMonthChange(addMonths(anchorMonth, delta * 12));
    } else {
      onAnchorMonthChange(addMonths(anchorMonth, delta));
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] px-4 py-3">
      <div className="flex items-center gap-2.5">
        <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
        <select
          value={preset}
          onChange={(e) => onPresetChange(e.target.value as PeriodPreset)}
          aria-label="Dönem filtresi"
          className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        >
          {PRESET_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => stepMonth(-1)}
          disabled={preset === 'all_time'}
          aria-label="Önceki dönem"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <span className="min-w-[120px] text-center text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
          {getPeriodSubtitle(preset, anchorMonth)}
        </span>

        <button
          type="button"
          onClick={() => stepMonth(1)}
          disabled={preset === 'all_time'}
          aria-label="Sonraki dönem"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
