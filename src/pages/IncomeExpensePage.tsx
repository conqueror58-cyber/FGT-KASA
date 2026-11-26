import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Download,
  Pencil,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { PeriodSelector } from '../components/PeriodSelector';
import { Transaction, TransactionType } from '../types/finance';
import {
  formatDateTR,
  formatTRY,
  getPeriodSubtitle,
  getTodayDateStr,
  isDateInPeriod,
} from '../lib/format';
import { downloadTransactionsTemplate, parseTransactionsExcel } from '../lib/excel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MonthlyBudgetQuotaCard } from '../components/MonthlyBudgetQuotaCard';

const FALLBACK_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444'];

export function IncomeExpensePage() {
  const {
    mergedLedgerItems,
    transactions,
    accounts,
    categories,
    periodPreset,
    setPeriodPreset,
    anchorMonth,
    setAnchorMonth,
    saveTransaction,
    bulkImportTransactions,
    deleteTransaction,
    setActivePage,
    pushToast,
  } = useFinans();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [listFilter, setListFilter] = useState<'all' | 'income' | 'expense'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<TransactionType>('income');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayDateStr());
  const [accountId, setAccountId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);

  const periodItems = useMemo(
    () => mergedLedgerItems.filter((item) => isDateInPeriod(item.date, periodPreset, anchorMonth)),
    [mergedLedgerItems, periodPreset, anchorMonth],
  );

  const totalIncome = useMemo(
    () => periodItems.filter((i) => i.type === 'income').reduce((s, i) => s + i.amount, 0),
    [periodItems],
  );

  const totalExpense = useMemo(
    () => periodItems.filter((i) => i.type === 'expense').reduce((s, i) => s + i.amount, 0),
    [periodItems],
  );

  const balance = totalIncome - totalExpense;

  const getCategoryColor = (catName: string, idx: number) => {
    const match = categories.find(
      (c) => c.name.toLocaleLowerCase('tr-TR') === catName.toLocaleLowerCase('tr-TR'),
    );
    return match?.color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
  };

  const expenseBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of periodItems) {
      if (item.type !== 'expense') continue;
      map[item.category] = (map[item.category] || 0) + item.amount;
    }
    const entries = Object.entries(map)
      .filter(([, total]) => total > 0.005)
      .map(([name, total], idx) => ({
        name,
        total: Number(total.toFixed(2)),
        percent: totalExpense > 0 ? Math.round((total / totalExpense) * 100) : 0,
        color: getCategoryColor(name, idx),
      }))
      .sort((a, b) => b.total - a.total);
    return entries;
  }, [periodItems, totalExpense, categories]);

  const incomeBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of periodItems) {
      if (item.type !== 'income') continue;
      map[item.category] = (map[item.category] || 0) + item.amount;
    }
    return Object.entries(map)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
  }, [periodItems]);

  const displayedItems = useMemo(() => {
    if (listFilter === 'all') return periodItems;
    return periodItems.filter((i) => i.type === listFilter);
  }, [periodItems, listFilter]);

  const incomeCategories = useMemo(() => {
    const list = categories.filter((c) => c.type === 'income').map((c) => c.name);
    if (list.length === 0) return ['Maaş', 'Ek Gelir', 'Diğer'];
    return list;
  }, [categories]);

  const ledgerExpenseCategories = useMemo(() => {
    const list = categories
      .filter((c) => c.type === 'ledger_expense' || c.type === 'expense')
      .map((c) => c.name);
    const unique = Array.from(new Set(list));
    if (unique.length === 0) return ['Market', 'Fatura', 'Sağlık', 'Diğer'];
    return unique;
  }, [categories]);

  const openNewModal = (type: TransactionType) => {
    setEditingTx(null);
    setTxType(type);
    setTitle('');
    setCategory(type === 'income' ? incomeCategories[0] : ledgerExpenseCategories[0]);
    setAmount('');
    setDate(getTodayDateStr());
    setAccountId(accounts[0]?.id || '');
    setModalOpen(true);
  };

  const openEditModal = (txId: string) => {
    const found = transactions.find((t) => t.id === txId);
    if (!found) return;
    setEditingTx(found);
    setTxType(found.type);
    setTitle(found.title);
    setCategory(found.category);
    setAmount(String(found.amount));
    setDate(found.date);
    setAccountId(found.accountId);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!title.trim() || !numericAmount || numericAmount <= 0) return;
    setSubmitting(true);
    try {
      await saveTransaction(
        {
          type: txType,
          title: title.trim(),
          category: category.trim() || 'Diğer',
          amount: numericAmount,
          date,
          accountId,
        },
        editingTx?.id,
      );
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseTransactionsExcel(file, accounts);
      if (parsed.length === 0) {
        pushToast('Excel dosyasında geçerli gelir/gider satırı bulunamadı.', 'error');
        return;
      }
      await bulkImportTransactions(parsed);
    } catch {
      pushToast('Excel dosyası okunamadı.', 'error');
    }
  };

  const maxBar = expenseBreakdown.reduce((m, item) => Math.max(m, item.total), 0) || 1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Gelir / Gider
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Maaş, gelir ve gider takibi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={downloadTransactionsTemplate}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Örnek Şablon
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Excel&apos;den Yükle
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleExcelUpload}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => openNewModal('income')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Gelir
          </button>

          <button
            type="button"
            onClick={() => openNewModal('expense')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Gider
          </button>
        </div>
      </div>

      <PeriodSelector
        preset={periodPreset}
        onPresetChange={setPeriodPreset}
        anchorMonth={anchorMonth}
        onAnchorMonthChange={setAnchorMonth}
      />

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <TrendingUp className="h-4 w-4 text-emerald-500" />
            Toplam Gelir
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-emerald-500">
            {formatTRY(totalIncome)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <TrendingDown className="h-4 w-4 text-rose-500" />
            Toplam Gider
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-rose-500">
            {formatTRY(totalExpense)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Bana ait harcamalar dahil
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Bakiye</div>
          <div
            className={`mt-2.5 text-2xl font-bold font-mono-num ${
              balance < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatTRY(balance)}
          </div>
        </div>
      </div>

      {/* Monthly Budget Target & Quota Progress */}
      <MonthlyBudgetQuotaCard monthKey={anchorMonth} onMonthChange={setAnchorMonth} />

      {/* Expense Category Distribution (Image 5) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-4 w-4 text-emerald-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Gider Kategori Dağılımı
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {getPeriodSubtitle(periodPreset, anchorMonth)}
          </span>
        </div>

        {expenseBreakdown.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            Seçili dönemde gider kaydı bulunmuyor.
          </p>
        ) : (
          <>
            <div className="h-48 flex items-end justify-around gap-4 pt-6 border-b border-slate-200 dark:border-slate-800 pb-3 px-4">
              {expenseBreakdown.slice(0, 6).map((cat) => {
                const barPct = Math.max(6, (cat.total / maxBar) * 100);
                return (
                  <div key={cat.name} className="flex flex-col items-center gap-2 h-full justify-end min-w-[56px]">
                    <span className="text-[11px] font-semibold font-mono-num text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatTRY(cat.total)}
                    </span>
                    <div
                      style={{
                        height: `${barPct}%`,
                        backgroundColor: cat.color,
                      }}
                      className="w-8 sm:w-10 rounded-t-lg transition-all duration-300"
                    />
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[90px]">
                      {cat.name}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              {expenseBreakdown.map((cat) => (
                <div
                  key={cat.name}
                  className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#11192b] px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div
                    style={{
                      width: `${cat.percent}%`,
                      backgroundColor: cat.color,
                    }}
                    className="absolute inset-y-0 left-0 opacity-12 pointer-events-none"
                  />
                  <div className="relative flex items-center gap-3">
                    <span className="text-xs font-mono-num font-semibold text-slate-500 dark:text-slate-400 w-9">
                      %{cat.percent}
                    </span>
                    <span
                      style={{ backgroundColor: cat.color }}
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                    />
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {cat.name}
                    </span>
                  </div>
                  <span className="relative text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {formatTRY(cat.total)}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Category Report (Image 6) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Kategori Raporu
        </h2>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-500 mb-3">
              GELİRLER
            </div>
            {incomeBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Gelir kaydı yok.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {incomeBreakdown.map((item) => (
                  <div key={item.name} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="text-slate-700 dark:text-slate-200">{item.name}</span>
                    <span className="font-semibold font-mono-num text-emerald-500">
                      {formatTRY(item.total, true)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-500 mb-3">
              GİDERLER
            </div>
            {expenseBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Gider kaydı yok.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {expenseBreakdown.map((item) => (
                  <div key={item.name} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="text-slate-700 dark:text-slate-200">{item.name}</span>
                    <span className="font-semibold font-mono-num text-rose-500">
                      -{formatTRY(item.total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filter Tabs + Ledger List */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-1">
          {[
            { id: 'all', label: 'Tümü' },
            { id: 'income', label: 'Gelirler' },
            { id: 'expense', label: 'Giderler' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setListFilter(tab.id as 'all' | 'income' | 'expense')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                listFilter === tab.id
                  ? 'bg-slate-900 text-white dark:bg-slate-800'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {displayedItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Seçili dönem ve filtre için kayıt bulunmuyor.
          </div>
        ) : (
          <div className="space-y-2">
            {displayedItems.map((item) => {
              const isIncome = item.type === 'income';
              const isRefundSlice = !isIncome && item.amount < 0;
              const isPositiveEffect = isIncome || isRefundSlice;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] px-4 py-3.5"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isPositiveEffect
                          ? 'bg-emerald-500/12 text-emerald-500'
                          : 'bg-rose-500/12 text-rose-500'
                      }`}
                    >
                      {isPositiveEffect ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatDateTR(item.date)}</span>
                        <span>·</span>
                        <span className="truncate max-w-[260px]">{item.subtitle}</span>
                        {item.source === 'expense_slice' && (
                          <>
                            <span>·</span>
                            <span
                              className={`font-medium ${
                                isRefundSlice
                                  ? 'text-emerald-500'
                                  : 'text-slate-400 dark:text-slate-300'
                              }`}
                            >
                              {isRefundSlice ? 'İade · Bana ait harcama' : 'Bana ait harcama'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 ml-auto">
                    <span
                      className={`text-sm font-bold font-mono-num ${
                        isPositiveEffect ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {isPositiveEffect
                        ? formatTRY(Math.abs(item.amount), true)
                        : `-${formatTRY(item.amount)}`}
                    </span>

                    {item.source === 'expense_slice' ? (
                      <button
                        type="button"
                        onClick={() => setActivePage('expenses')}
                        className="text-xs text-slate-400 hover:text-emerald-500 transition-colors whitespace-nowrap"
                      >
                        Harcamalar sayfasından düzenlenir
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item.id)}
                          aria-label="Düzenle"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const found = transactions.find((t) => t.id === item.id);
                            if (found) setDeleteTarget(found);
                          }}
                          aria-label="Sil"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Transaction Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingTx
                  ? 'Kaydı Düzenle'
                  : txType === 'income'
                  ? 'Yeni Gelir Ekle'
                  : 'Yeni Gider Ekle'}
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
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Açıklama / Başlık
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={txType === 'income' ? 'Örn: Kasım Maaşı' : 'Örn: Elektrik Faturası'}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {(txType === 'income' ? incomeCategories : ledgerExpenseCategories).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Tutar (TL)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Tarih
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Hesap (Opsiyonel)
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Hesap seçilmedi</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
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
                  className={`rounded-xl px-5 py-2 text-sm font-semibold text-white transition-colors ${
                    txType === 'income'
                      ? 'bg-emerald-500 hover:bg-emerald-600'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {submitting ? 'Kaydediliyor...' : editingTx ? 'Güncelle' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Kaydı Sil"
        description={`"${deleteTarget?.title}" kaydını silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteTransaction(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
