import React, { useMemo, useState } from 'react';
import { CalendarClock, Car, ChevronRight, Home, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { InstallmentPlan } from '../types/finance';
import { addMonths, formatDateTR, formatMonthLabel, formatTRY, getCurrentMonthKey, getTodayDateStr } from '../lib/format';
import { ConfirmDialog } from '../components/ConfirmDialog';

function buildDateForMonth(monthKey: string, preferredDay: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return getTodayDateStr();
  const maxDay = new Date(y, m, 0).getDate();
  const clampedDay = Math.min(Math.max(1, preferredDay), maxDay);
  return `${monthKey}-${String(clampedDay).padStart(2, '0')}`;
}

export function InstallmentsPage() {
  const {
    installments,
    accounts,
    anchorMonth,
    saveInstallment,
    payInstallmentMonth,
    deleteInstallment,
  } = useFinans();

  const [statusFilter, setStatusFilter] = useState<'active' | 'completed' | 'all'>('active');
  const [termFilter, setTermFilter] = useState<'all' | 'this_month'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InstallmentPlan | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState('Diğer');
  const [totalAmount, setTotalAmount] = useState('');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [totalMonths, setTotalMonths] = useState('12');
  const [paidMonths, setPaidMonths] = useState('0');
  const [nextDueDate, setNextDueDate] = useState(getTodayDateStr());
  const [accountId, setAccountId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [payModalPlan, setPayModalPlan] = useState<InstallmentPlan | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [payPeriodMonth, setPayPeriodMonth] = useState(getCurrentMonthKey());
  const [payDate, setPayDate] = useState(getTodayDateStr());
  const [payAmount, setPayAmount] = useState('');
  const [payRecordToLedger, setPayRecordToLedger] = useState(true);
  const [payingSubmitting, setPayingSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<InstallmentPlan | null>(null);

  const payMonthOptions = useMemo(() => {
    const set = new Set<string>();
    for (let i = -6; i <= 12; i++) {
      set.add(addMonths(anchorMonth, i));
    }
    const dueMonth = payModalPlan?.nextDueDate.slice(0, 7);
    if (dueMonth && /^\d{4}-\d{2}$/.test(dueMonth)) {
      set.add(dueMonth);
    }
    if (/^\d{4}-\d{2}$/.test(payPeriodMonth)) {
      set.add(payPeriodMonth);
    }
    return Array.from(set).sort();
  }, [anchorMonth, payModalPlan, payPeriodMonth]);

  const activeList = useMemo(
    () => installments.filter((i) => i.paidMonths < i.totalMonths),
    [installments],
  );
  const completedList = useMemo(
    () => installments.filter((i) => i.paidMonths >= i.totalMonths),
    [installments],
  );

  const monthlyBurden = useMemo(
    () => activeList.reduce((sum, i) => sum + i.monthlyAmount, 0),
    [activeList],
  );

  const filteredList = useMemo(() => {
    const currentM = getCurrentMonthKey();
    return installments.filter((ins) => {
      const isDone = ins.paidMonths >= ins.totalMonths;
      if (statusFilter === 'active' && isDone) return false;
      if (statusFilter === 'completed' && !isDone) return false;
      if (termFilter === 'this_month' && !ins.nextDueDate.startsWith(currentM)) return false;
      return true;
    });
  }, [installments, statusFilter, termFilter]);

  const openAddModal = () => {
    setEditingItem(null);
    setTitle('');
    setSubtitle('');
    setCategory('Diğer');
    setTotalAmount('');
    setMonthlyAmount('');
    setTotalMonths('12');
    setPaidMonths('0');
    setNextDueDate(getTodayDateStr());
    setAccountId('');
    setModalOpen(true);
  };

  const openEditModal = (ins: InstallmentPlan) => {
    setEditingItem(ins);
    setTitle(ins.title);
    setSubtitle(ins.subtitle);
    setCategory(ins.category);
    setTotalAmount(String(ins.totalAmount));
    setMonthlyAmount(String(ins.monthlyAmount));
    setTotalMonths(String(ins.totalMonths));
    setPaidMonths(String(ins.paidMonths));
    setNextDueDate(ins.nextDueDate);
    setAccountId(ins.accountId);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalVal = Number(totalAmount);
    const monthlyVal = Number(monthlyAmount);
    if (!title.trim() || !totalVal || !monthlyVal) return;

    setSubmitting(true);
    try {
      await saveInstallment(
        {
          title: title.trim().toLocaleUpperCase('tr-TR'),
          subtitle: subtitle.trim(),
          category,
          totalAmount: totalVal,
          monthlyAmount: monthlyVal,
          totalMonths: Math.max(1, Math.round(Number(totalMonths) || 1)),
          paidMonths: Math.max(0, Math.round(Number(paidMonths) || 0)),
          nextDueDate,
          accountId,
        },
        editingItem?.id,
      );
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const getPlanIcon = (cat: string) => {
    const lower = cat.toLocaleLowerCase('tr-TR');
    if (lower.includes('araç') || lower.includes('arac')) return Car;
    if (lower.includes('ev') || lower.includes('konut')) return Home;
    return CalendarClock;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Taksitler
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Araç, ev ve diğer taksit takibi
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Taksit Ekle
        </button>
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Aylık Taksit Yükü
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-amber-500">
            {formatTRY(monthlyBurden)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Devam Eden
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {activeList.length}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tamamlanan
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-emerald-500">
            {completedList.length}
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-1">
          {[
            { id: 'active', label: 'Devam Eden' },
            { id: 'completed', label: 'Tamamlanan' },
            { id: 'all', label: 'Tümü' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as 'active' | 'completed' | 'all')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white dark:bg-slate-800'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={termFilter}
          onChange={(e) => setTermFilter(e.target.value as 'all' | 'this_month')}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          <option value="all">Tüm Vadeler</option>
          <option value="this_month">Bu Ay Vadeliler</option>
        </select>
      </div>

      {/* List */}
      {filteredList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-500">
            <CalendarClock className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            {installments.length === 0 ? 'Henüz taksit planı eklenmedi' : 'Bu filtrede taksit bulunamadı'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Araç, konut finansmanı veya düzenli aylık taksitlerinizi buradan adım adım takip edin.
          </p>
          {installments.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              İlk Taksiti Ekle
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredList.map((plan) => {
            const Icon = getPlanIcon(plan.category);
            const remainingMonths = Math.max(0, plan.totalMonths - plan.paidMonths);
            const progressPct = Math.min(100, Math.round((plan.paidMonths / plan.totalMonths) * 100));
            const isCompleted = remainingMonths === 0;

            return (
              <div
                key={plan.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 space-y-4"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {plan.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {plan.category}
                      {plan.subtitle ? ` · ${plan.subtitle}` : ''}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Toplam</div>
                    <div className="mt-0.5 text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatTRY(plan.totalAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Aylık</div>
                    <div className="mt-0.5 text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatTRY(plan.monthlyAmount)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Kalan</div>
                    <div className="mt-0.5 text-sm font-bold font-mono-num text-amber-500">
                      {remainingMonths} ay
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                    <span>
                      {plan.paidMonths} / {plan.totalMonths} ödendi
                    </span>
                    <span>{formatDateTR(plan.nextDueDate)}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      style={{ width: `${progressPct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        isCompleted ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isCompleted}
                    onClick={() => {
                      const today = getTodayDateStr();
                      const dueMonth = plan.nextDueDate.slice(0, 7);
                      const defaultPeriod = /^\d{4}-\d{2}$/.test(dueMonth) ? dueMonth : anchorMonth;
                      const preferredDay = Number(plan.nextDueDate.slice(8, 10)) || 1;
                      const defaultDate =
                        defaultPeriod === today.slice(0, 7)
                          ? today
                          : buildDateForMonth(defaultPeriod, preferredDay);

                      setPayModalPlan(plan);
                      setPayAccountId(plan.accountId || '');
                      setPayPeriodMonth(defaultPeriod);
                      setPayDate(defaultDate);
                      setPayAmount(String(plan.monthlyAmount));
                      setPayRecordToLedger(true);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/25 px-3 py-2 text-xs font-semibold text-emerald-500 transition-colors disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                    {isCompleted ? 'Tamamlandı' : 'Ay Öde'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(plan)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Düzenle
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(plan)}
                    aria-label="Sil"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/8 text-rose-500 hover:bg-rose-500/15 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Installment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingItem ? 'Taksiti Düzenle' : 'Yeni Taksit Planı'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kurum / Başlık
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Örn: EMLAK KATILIM"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Tür / Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="Araç">Araç</option>
                    <option value="Ev">Ev</option>
                    <option value="Kredi">Kredi</option>
                    <option value="Diğer">Diğer</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Alt Açıklama / Plaka (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Örn: 34ABC123"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Toplam Tutar (TL)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Aylık Taksit (TL)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={monthlyAmount}
                    onChange={(e) => setMonthlyAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Toplam Ay
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="240"
                    required
                    value={totalMonths}
                    onChange={(e) => setTotalMonths(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Ödenen Ay
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={totalMonths}
                    required
                    value={paidMonths}
                    onChange={(e) => setPaidMonths(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Sonraki Vade
                  </label>
                  <input
                    type="date"
                    required
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Varsayılan Ödeme Hesabı (Opsiyonel)
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="">Seçilmedi</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white"
                >
                  {submitting ? 'Kaydediliyor...' : editingItem ? 'Güncelle' : 'Ekle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pay Month Modal */}
      {payModalPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Taksit Ödemesi — {payModalPlan.title}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {payModalPlan.paidMonths + 1} / {payModalPlan.totalMonths}. taksit ödemesi
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalPlan(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const parsedAmount = Number(payAmount);
                if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || payingSubmitting) return;
                setPayingSubmitting(true);
                try {
                  await payInstallmentMonth(payModalPlan, {
                    accountId: payAccountId || undefined,
                    periodMonth: payPeriodMonth,
                    date: payDate,
                    amount: parsedAmount,
                    recordToLedger: payRecordToLedger,
                  });
                  setPayModalPlan(null);
                } finally {
                  setPayingSubmitting(false);
                }
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Ödenecek Tutar (TL)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Hangi Dönem İçin?
                  </label>
                  <select
                    value={payPeriodMonth}
                    onChange={(e) => {
                      const nextPeriod = e.target.value;
                      const today = getTodayDateStr();
                      const preferredDay = Number(payModalPlan.nextDueDate.slice(8, 10)) || 1;
                      setPayPeriodMonth(nextPeriod);
                      setPayDate(
                        nextPeriod === today.slice(0, 7)
                          ? today
                          : buildDateForMonth(nextPeriod, preferredDay),
                      );
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {payMonthOptions.map((m) => (
                      <option key={m} value={m}>
                        {formatMonthLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Ödeme / Kayıt Tarihi
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPayDate(val);
                      if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                        setPayPeriodMonth(val.slice(0, 7));
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Hangi hesaptan ödensin? (Opsiyonel)
                </label>
                <select
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="">Hesap bakiyesini değiştirme</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type === 'cash' ? 'Kasa' : 'Banka'})
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={payRecordToLedger}
                  onChange={(e) => setPayRecordToLedger(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                    Gelir / Gider bölümüne gider olarak yansıt
                  </span>
                  Seçilen dönem ({formatMonthLabel(payPeriodMonth)}) giderlerine ve analizlere otomatik eklenir.
                </span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPayModalPlan(null)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={payingSubmitting || !Number(payAmount) || Number(payAmount) <= 0}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 px-5 py-2 text-sm font-semibold text-white"
                >
                  {payingSubmitting ? 'Kaydediliyor...' : 'Ödemeyi Onayla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Taksit Planını Sil"
        description={`${deleteTarget?.title} taksit planını silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteInstallment(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
