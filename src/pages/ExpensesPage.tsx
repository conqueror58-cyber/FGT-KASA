import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CreditCard as CreditCardIcon,
  Download,
  Info,
  Pencil,
  Plus,
  Receipt,
  Search,
  Split,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { Expense, PaymentMethod } from '../types/finance';
import {
  addMonths,
  formatDateTR,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getMonthOptions,
  getTodayDateStr,
} from '../lib/format';
import { downloadExpensesTemplate, parseExpensesExcel } from '../lib/excel';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function ExpensesPage() {
  const {
    expenses,
    creditCards,
    accounts,
    people,
    categories,
    anchorMonth,
    saveExpense,
    saveSplitExpense,
    bulkImportExpenses,
    toggleExpensePaid,
    bulkSetExpensesPaid,
    bulkDeleteExpenses,
    deleteExpense,
    pushToast,
  } = useFinans();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [searchText, setSearchText] = useState('');
  const [filterMethod, setFilterMethod] = useState<'all' | 'card' | 'cash'>('all');
  const [filterPersonId, setFilterPersonId] = useState<string>('all');
  const [filterPaid, setFilterPaid] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [description, setDescription] = useState('');
  const [cardId, setCardId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [personId, setPersonId] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Diğer');
  const [pointsUsed, setPointsUsed] = useState(false);
  const [statementAmount, setStatementAmount] = useState('');
  const [date, setDate] = useState(getTodayDateStr());
  const [installmentCount, setInstallmentCount] = useState('1');
  const [dueMonth, setDueMonth] = useState(getCurrentMonthKey());
  const [isPersonal, setIsPersonal] = useState(true);
  const [isPaid, setIsPaid] = useState(false);
  const [isSplit, setIsSplit] = useState(false);
  const [myShareAmount, setMyShareAmount] = useState('');
  const [splitShares, setSplitShares] = useState<Array<{ personId: string; amount: string }>>([
    { personId: '', amount: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

  const expenseCategories = useMemo(() => {
    const names = categories
      .filter((c) => c.type === 'expense')
      .map((c) => c.name);
    if (!names.includes('Diğer')) names.push('Diğer');
    return names;
  }, [categories]);

  const monthOptions = useMemo(() => getMonthOptions(anchorMonth), [anchorMonth]);

  const filteredExpenses = useMemo(() => {
    const q = searchText.trim().toLocaleLowerCase('tr-TR');
    return expenses.filter((e) => {
      if (filterMethod !== 'all' && e.paymentMethod !== filterMethod) return false;
      if (filterPersonId === 'personal' && !e.isPersonal) return false;
      if (filterPersonId !== 'all' && filterPersonId !== 'personal' && e.personId !== filterPersonId) {
        return false;
      }
      if (filterPaid === 'paid' && !e.isPaid) return false;
      if (filterPaid === 'unpaid' && e.isPaid) return false;
      if (q) {
        const cardName = creditCards.find((c) => c.id === e.cardId)?.cardLabel || '';
        const personName = people.find((p) => p.id === e.personId)?.name || '';
        const hay = `${e.description} ${e.category} ${cardName} ${personName}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, searchText, filterMethod, filterPersonId, filterPaid, creditCards, people]);

  const computeSuggestedDueMonth = (selectedCardId: string, txDate: string) => {
    const baseMonth = txDate.slice(0, 7) || getCurrentMonthKey();
    const card = creditCards.find((c) => c.id === selectedCardId);
    if (!card) return baseMonth;
    const day = Number(txDate.slice(8, 10)) || 1;
    // If expense date is after cutoff day, statement falls into next month's due cycle
    return day > card.cutoffDay ? addMonths(baseMonth, 2) : addMonths(baseMonth, 1);
  };

  const openAddModal = () => {
    setEditingExpense(null);
    setPaymentMethod('card');
    setDescription('');
    setCardId(creditCards[0]?.id || '');
    setAccountId(accounts[0]?.id || '');
    setPersonId('');
    setAmount('');
    setCategory(expenseCategories[0] || 'Diğer');
    setPointsUsed(false);
    setStatementAmount('');
    const today = getTodayDateStr();
    setDate(today);
    setInstallmentCount('1');
    setDueMonth(creditCards[0] ? computeSuggestedDueMonth(creditCards[0].id, today) : today.slice(0, 7));
    setIsPersonal(true);
    setIsPaid(false);
    setIsSplit(false);
    setMyShareAmount('');
    setSplitShares([{ personId: people[0]?.id || '', amount: '' }]);
    setModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setPaymentMethod(exp.paymentMethod);
    setDescription(exp.description);
    setCardId(exp.cardId);
    setAccountId(exp.accountId);
    setPersonId(exp.personId);
    setAmount(String(exp.amount));
    setCategory(exp.category);
    setPointsUsed(exp.pointsUsed);
    setStatementAmount(String(exp.statementAmount));
    setDate(exp.date);
    setInstallmentCount(String(exp.installmentCount));
    setDueMonth(exp.dueMonth);
    setIsPersonal(exp.isPersonal);
    setIsPaid(exp.isPaid);
    setIsSplit(false);
    setMyShareAmount('');
    setSplitShares([{ personId: '', amount: '' }]);
    setModalOpen(true);
  };

  const handlePersonChange = (newPersonId: string) => {
    setPersonId(newPersonId);
    setIsPersonal(!newPersonId);
  };

  const handleCardChange = (newCardId: string) => {
    setCardId(newCardId);
    if (newCardId && !editingExpense) {
      setDueMonth(computeSuggestedDueMonth(newCardId, date));
    }
  };

  const handleToggleSplit = (checked: boolean) => {
    setIsSplit(checked);
    if (checked) {
      const total = Number(amount) || 0;
      const defaultMy = total > 0 ? Number((total / 2).toFixed(2)) : 0;
      const defaultOther = total > 0 ? Number((total - defaultMy).toFixed(2)) : 0;
      setMyShareAmount(total > 0 ? String(defaultMy) : '');
      setSplitShares([
        {
          personId: personId || people[0]?.id || '',
          amount: total > 0 ? String(defaultOther) : '',
        },
      ]);
    }
  };

  const handleTotalAmountChange = (val: string) => {
    setAmount(val);
    if (isSplit) {
      const total = Number(val) || 0;
      const myVal = Number(myShareAmount) || 0;
      if (splitShares.length === 1 && total >= myVal) {
        setSplitShares([
          { ...splitShares[0], amount: String(Number((total - myVal).toFixed(2))) },
        ]);
      }
    }
  };

  const handleMyShareChange = (val: string) => {
    setMyShareAmount(val);
    const total = Number(amount) || 0;
    const myVal = Number(val) || 0;
    if (splitShares.length === 1 && total > 0) {
      const rem = Math.max(0, Number((total - myVal).toFixed(2)));
      setSplitShares([{ ...splitShares[0], amount: String(rem) }]);
    }
  };

  const splitAllocationSummary = useMemo(() => {
    const total = Number(amount) || 0;
    const myVal = Number(myShareAmount) || 0;
    const othersVal = splitShares.reduce((s, row) => s + (Number(row.amount) || 0), 0);
    const allocated = Number((myVal + othersVal).toFixed(2));
    const diff = Number((total - allocated).toFixed(2));
    return { total, myVal, othersVal, allocated, diff };
  }, [amount, myShareAmount, splitShares]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!description.trim() || !numericAmount || numericAmount <= 0) return;
    if (paymentMethod === 'card' && creditCards.length > 0 && !cardId) {
      pushToast('Lütfen bir kredi kartı seçin.', 'error');
      return;
    }

    const effectiveStatement = pointsUsed ? Math.max(0, Number(statementAmount) || 0) : numericAmount;

    if (isSplit) {
      const myVal = Math.max(0, Number(myShareAmount) || 0);
      const validPersonShares = splitShares
        .map((s) => ({ personId: s.personId, amount: Number(s.amount) || 0 }))
        .filter((s) => s.amount > 0);

      if (validPersonShares.length === 0) {
        pushToast('Bölüştürme için en az bir kişi ve tutar girmelisiniz.', 'error');
        return;
      }
      if (validPersonShares.some((s) => !s.personId)) {
        pushToast('Lütfen tutar yazdığınız tüm paylar için kişi seçin.', 'error');
        return;
      }
      const sum = myVal + validPersonShares.reduce((s, r) => s + r.amount, 0);
      if (Math.abs(sum - numericAmount) > 0.02) {
        pushToast(
          `Payların toplamı (${formatTRY(sum)}) harcama tutarına (${formatTRY(numericAmount)}) eşit olmalıdır.`,
          'error',
        );
        return;
      }

      setSubmitting(true);
      try {
        await saveSplitExpense(
          {
            description: description.trim(),
            paymentMethod,
            cardId: paymentMethod === 'card' ? cardId : '',
            accountId: paymentMethod === 'cash' ? accountId : '',
            amount: numericAmount,
            pointsUsed,
            statementAmount: effectiveStatement,
            category: category.trim() || 'Diğer',
            date,
            installmentCount: Math.min(60, Math.max(1, Math.round(Number(installmentCount) || 1))),
            dueMonth,
            isPaid,
          },
          myVal,
          validPersonShares,
          editingExpense?.id,
        );
        setModalOpen(false);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      await saveExpense(
        {
          description: description.trim(),
          paymentMethod,
          cardId: paymentMethod === 'card' ? cardId : '',
          accountId: paymentMethod === 'cash' ? accountId : '',
          personId,
          amount: numericAmount,
          pointsUsed,
          statementAmount: effectiveStatement,
          category: category.trim() || 'Diğer',
          date,
          installmentCount: Math.min(60, Math.max(1, Math.round(Number(installmentCount) || 1))),
          dueMonth,
          isPersonal,
          isPaid,
        },
        editingExpense?.id,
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
      const parsed = await parseExpensesExcel(file, creditCards, accounts, people);
      if (parsed.length === 0) {
        pushToast('Excel dosyasında geçerli harcama satırı bulunamadı.', 'error');
        return;
      }
      await bulkImportExpenses(parsed);
    } catch {
      pushToast('Excel dosyası okunamadı. Lütfen şablona uygun bir .xlsx dosyası seçin.', 'error');
    }
  };

  const allFilteredSelected =
    filteredExpenses.length > 0 && filteredExpenses.every((e) => selectedIds.includes(e.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredExpenses.map((e) => e.id));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Harcamalar
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {expenses.length} kayıt
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={downloadExpensesTemplate}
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
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Harcama Ekle
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-3.5">
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Ara..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        <select
          value={filterMethod}
          onChange={(e) => setFilterMethod(e.target.value as 'all' | 'card' | 'cash')}
          className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        >
          <option value="all">Tüm Ödeme Şekilleri</option>
          <option value="card">Kredi Kartı</option>
          <option value="cash">Nakit / Hesap</option>
        </select>

        <select
          value={filterPersonId}
          onChange={(e) => setFilterPersonId(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        >
          <option value="all">Tüm Kişiler</option>
          <option value="personal">Yalnızca Bana Ait</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={filterPaid}
          onChange={(e) => setFilterPaid(e.target.value as 'all' | 'unpaid' | 'paid')}
          className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        >
          <option value="all">Tüm Durumlar</option>
          <option value="unpaid">Ödenmedi</option>
          <option value="paid">Ödendi</option>
        </select>
      </div>

      {/* Bulk Toolbar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm">
          <span className="font-medium text-emerald-600 dark:text-emerald-300">
            {selectedIds.length} harcama seçildi
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await bulkSetExpensesPaid(selectedIds, true);
                setSelectedIds([]);
              }}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
            >
              Ödendi İşaretle
            </button>
            <button
              type="button"
              onClick={async () => {
                await bulkSetExpensesPaid(selectedIds, false);
                setSelectedIds([]);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Ödenmedi Yap
            </button>
            <button
              type="button"
              onClick={() => setBulkDeleteConfirm(true)}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Seçilenleri Sil
            </button>
          </div>
        </div>
      )}

      {/* List */}
      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-500">
            <Receipt className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            {expenses.length === 0 ? 'Henüz harcama eklenmedi' : 'Filtreye uygun kayıt bulunamadı'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {expenses.length === 0
              ? 'İlk harcamanızı tek tek ekleyin veya Excel şablonunu indirip toplu olarak yükleyin.'
              : 'Arama kriterlerinizi değiştirerek tüm harcamaları tekrar görüntüleyebilirsiniz.'}
          </p>
          {expenses.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              İlk Harcamayı Ekle
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0f172a]/60">
            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500"
              />
              Tümünü seç ({filteredExpenses.length})
            </label>
            <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
              Toplam:{' '}
              {formatTRY(
                filteredExpenses.reduce(
                  (s, e) => s + (e.pointsUsed ? e.statementAmount : e.amount),
                  0,
                ),
              )}
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {filteredExpenses.map((exp) => {
              const card = creditCards.find((c) => c.id === exp.cardId);
              const account = accounts.find((a) => a.id === exp.accountId);
              const person = people.find((p) => p.id === exp.personId);
              const effectiveAmt = exp.pointsUsed ? exp.statementAmount : exp.amount;

              return (
                <div
                  key={exp.id}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(exp.id)}
                      onChange={() => toggleSelectRow(exp.id)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {exp.description}
                        </span>
                        {exp.isPersonal && (
                          <span className="text-[11px] text-emerald-500 font-medium whitespace-nowrap">
                            · Bana ait
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatDateTR(exp.date)}</span>
                        <span>·</span>
                        <span>
                          {exp.paymentMethod === 'card'
                            ? card?.cardLabel || 'Kredi Kartı'
                            : account?.name || 'Nakit'}
                        </span>
                        <span>·</span>
                        <span>{exp.category}</span>
                        {person && (
                          <>
                            <span>·</span>
                            <span className="text-slate-700 dark:text-slate-300 font-medium">
                              {person.name}
                            </span>
                          </>
                        )}
                        {exp.installmentCount > 1 && (
                          <>
                            <span>·</span>
                            <span>
                              {exp.installmentCount} taksit ({formatMonthLabel(exp.dueMonth)})
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 ml-auto">
                    <div className="text-right">
                      <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                        {formatTRY(effectiveAmt)}
                      </div>
                      {exp.pointsUsed && (
                        <div className="text-[11px] font-mono-num text-slate-400">
                          Gerçek: {formatTRY(exp.amount)}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpensePaid(exp.id, !exp.isPaid)}
                      title={exp.isPaid ? 'Ödendi' : 'Ödenmedi'}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        exp.isPaid
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-500/40'
                      }`}
                    >
                      {exp.isPaid && <Check className="h-3 w-3" />}
                      {exp.isPaid ? 'Ödendi' : 'Bekliyor'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(exp)}
                      aria-label="Düzenle"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(exp)}
                      aria-label="Sil"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Yeni Harcama / Düzenle Modal (Image 4 layout) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingExpense ? 'Harcamayı Düzenle' : 'Yeni Harcama'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Ödeme Şekli
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium transition-colors ${
                      paymentMethod === 'card'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <CreditCardIcon className="h-4 w-4" />
                    Kredi Kartı
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium transition-colors ${
                      paymentMethod === 'cash'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                    Nakit
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Açıklama
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Örn: Market alışverişi"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className={isSplit ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
                {paymentMethod === 'card' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Kart
                    </label>
                    <select
                      value={cardId}
                      onChange={(e) => handleCardChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Kart seçilmedi</option>
                      {creditCards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.bankName} · {c.cardLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Hesap
                    </label>
                    <select
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Hesap seçilmedi</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.type === 'cash' ? 'Kasa' : 'Banka'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {!isSplit && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Kişi
                    </label>
                    <select
                      value={personId}
                      onChange={(e) => handlePersonChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Kişi seçilmedi</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    {isSplit ? 'Toplam Tutar (TL)' : 'Tutar (TL)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => handleTotalAmountChange(e.target.value)}
                    placeholder="800"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {expenseCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#11192b]/70 p-3.5 space-y-3">
                <label className="flex items-center justify-between gap-2 text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <Split className="h-4 w-4 text-emerald-500" />
                    Harcamayı bölüştür (Benim payım + Kişi)
                  </span>
                  <input
                    type="checkbox"
                    checked={isSplit}
                    onChange={(e) => handleToggleSplit(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500"
                  />
                </label>

                {isSplit && (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Benim Payım (TL) — Gelir/Gider&apos;e yansır
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={myShareAmount}
                        onChange={(e) => handleMyShareChange(e.target.value)}
                        placeholder="Örn: 540"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          Kalan Tutarı Kişiye Yaz
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const rem = Math.max(0, splitAllocationSummary.diff);
                            setSplitShares((prev) => [
                              ...prev,
                              { personId: '', amount: rem > 0 ? String(rem) : '' },
                            ]);
                          }}
                          className="text-xs font-semibold text-emerald-500 hover:text-emerald-400"
                        >
                          + Kişi Payı Ekle
                        </button>
                      </div>

                      {people.length === 0 ? (
                        <p className="text-xs text-amber-500">
                          Henüz kişi eklenmemiş. Önce Kişiler sayfasından kişi ekleyin.
                        </p>
                      ) : (
                        splitShares.map((row, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <select
                              value={row.personId}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSplitShares((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, personId: val } : item)),
                                );
                              }}
                              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                            >
                              <option value="">Kişi seçin...</option>
                              {people.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>

                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={row.amount}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSplitShares((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, amount: val } : item)),
                                );
                              }}
                              placeholder="Tutar"
                              className="w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                            />

                            {splitShares.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSplitShares((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Payı kaldır"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1 font-mono-num">
                      <span className="text-slate-500 dark:text-slate-400">
                        Dağıtılan: {formatTRY(splitAllocationSummary.allocated)} /{' '}
                        {formatTRY(splitAllocationSummary.total)}
                      </span>
                      {Math.abs(splitAllocationSummary.diff) <= 0.02 &&
                      splitAllocationSummary.total > 0 ? (
                        <span className="text-emerald-500 font-semibold">Tamamlandı</span>
                      ) : (
                        <span className="text-amber-500 font-semibold">
                          {splitAllocationSummary.diff > 0
                            ? `Kalan: ${formatTRY(splitAllocationSummary.diff)}`
                            : `Fazla: ${formatTRY(Math.abs(splitAllocationSummary.diff))}`}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-teal-500/35 bg-teal-500/8 p-3 flex items-start gap-2.5 text-xs text-teal-600 dark:text-teal-300">
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Puan kullanımı hakkında</div>
                  <div className="mt-0.5 opacity-90">
                    Tutar alanına harcamanın gerçek değerini girin (örn: 300 TL). Eğer puan kullandıysanız ve ekstre tutarı farklıysa aşağıdaki kutuyu işaretleyin.
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pointsUsed}
                  onChange={(e) => {
                    setPointsUsed(e.target.checked);
                    if (e.target.checked && !statementAmount) setStatementAmount(amount);
                  }}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500"
                />
                Puan kullanıldı, ekstre tutarı farklı
              </label>

              {pointsUsed && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Ekstre Tutarı (TL)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={statementAmount}
                    onChange={(e) => setStatementAmount(e.target.value)}
                    placeholder="Örn: 200"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    İşlem tarihi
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
                    Taksit Sayısı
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
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Vade / Son ödeme dönemi
                </label>
                <select
                  value={dueMonth}
                  onChange={(e) => setDueMonth(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  {monthOptions.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 pt-1">
                {(!isSplit || editingExpense) && (
                  <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPersonal}
                      onChange={(e) => setIsPersonal(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500"
                    />
                    <span>
                      Bana ait — gelir/gider sayfasına gider olarak yansıt{' '}
                      {!personId && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          (kişi seçilmediği için otomatik)
                        </span>
                      )}
                    </span>
                  </label>
                )}

                <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPaid}
                    onChange={(e) => setIsPaid(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500"
                  />
                  Ödendi olarak işaretle
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-50"
              >
                {submitting ? 'Kaydediliyor...' : editingExpense ? 'Değişiklikleri Kaydet' : 'Harcama Ekle'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Harcamayı Sil"
        description={`"${deleteTarget?.description}" harcamasını silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteExpense(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={bulkDeleteConfirm}
        title="Seçili Harcamaları Sil"
        description={`${selectedIds.length} harcama kalıcı olarak silinecek. Onaylıyor musunuz?`}
        confirmLabel="Tümünü Sil"
        onCancel={() => setBulkDeleteConfirm(false)}
        onConfirm={async () => {
          await bulkDeleteExpenses(selectedIds);
          setSelectedIds([]);
          setBulkDeleteConfirm(false);
        }}
      />
    </div>
  );
}
