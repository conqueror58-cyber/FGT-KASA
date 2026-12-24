import React, { useMemo, useRef, useState } from 'react';
import {
  CreditCard as CreditCardIcon,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Split,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { Expense, PaymentMethod } from '../types/finance';
import {
  addMonths,
  buildEqualInstallmentAmounts,
  formatDateTR,
  formatMonthLabel,
  formatMonthShort,
  formatTRY,
  getCurrentMonthKey,
  getMonthOptions,
  getSignedExpenseAmount,
  getTodayDateStr,
} from '../lib/format';
import {
  downloadExpensesTemplate,
  exportExpensesToExcel,
  parseExpensesExcel,
} from '../lib/excel';
import { exportExpensesPdf } from '../lib/pdf';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { RefundExpenseModal } from '../components/RefundExpenseModal';
import { MonthlyCategoryPieChart } from '../components/MonthlyCategoryPieChart';
import { MonthlyBudgetQuotaCard } from '../components/MonthlyBudgetQuotaCard';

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
    bulkDeleteExpenses,
    deleteExpense,
    pushToast,
  } = useFinans();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [searchText, setSearchText] = useState('');
  const [filterMethod, setFilterMethod] = useState<'all' | 'card' | 'cash' | 'person'>('all');
  const [filterPersonId, setFilterPersonId] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [entryType, setEntryType] = useState<'expense' | 'refund'>('expense');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [description, setDescription] = useState('');
  const [cardId, setCardId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [payerPersonId, setPayerPersonId] = useState('');
  const [personId, setPersonId] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Diğer');
  const [pointsUsed, setPointsUsed] = useState(false);
  const [statementAmount, setStatementAmount] = useState('');
  const [date, setDate] = useState(getTodayDateStr());
  const [installmentCount, setInstallmentCount] = useState('1');
  const [customInstallmentsEnabled, setCustomInstallmentsEnabled] = useState(false);
  const [customInstallments, setCustomInstallments] = useState<string[]>([]);
  const [personSinglePayment, setPersonSinglePayment] = useState(false);
  const [dueMonth, setDueMonth] = useState(getCurrentMonthKey());
  const [isPersonal, setIsPersonal] = useState(true);
  const [isSplit, setIsSplit] = useState(false);
  const [myShareAmount, setMyShareAmount] = useState('');
  const [splitShares, setSplitShares] = useState<Array<{ personId: string; amount: string }>>([
    { personId: '', amount: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [descFocused, setDescFocused] = useState(false);
  const [dueMonthTouched, setDueMonthTouched] = useState(false);
  const descriptionInputRef = useRef<HTMLInputElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [refundTarget, setRefundTarget] = useState<Expense | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [chartMonth, setChartMonth] = useState<string>(() => anchorMonth || getCurrentMonthKey());

  const refundedByExpenseId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) {
      if (e.entryType === 'refund' && e.refundOfExpenseId) {
        const amt = e.pointsUsed ? e.statementAmount : e.amount;
        map[e.refundOfExpenseId] = Number(((map[e.refundOfExpenseId] || 0) + amt).toFixed(2));
      }
    }
    return map;
  }, [expenses]);

  const expenseCategories = useMemo(() => {
    const names = categories
      .filter((c) => c.type === 'expense')
      .map((c) => c.name);
    if (!names.includes('Diğer')) names.push('Diğer');
    return names;
  }, [categories]);

  const monthOptions = useMemo(() => {
    const opts = getMonthOptions(anchorMonth);
    if (dueMonth && !opts.includes(dueMonth)) {
      return [...opts, dueMonth].sort();
    }
    return opts;
  }, [anchorMonth, dueMonth]);

  const filteredExpenses = useMemo(() => {
    const q = searchText.trim().toLocaleLowerCase('tr-TR');
    return expenses.filter((e) => {
      if (filterMethod !== 'all' && e.paymentMethod !== filterMethod) return false;
      if (filterPersonId === 'personal' && !e.isPersonal) return false;
      if (filterPersonId !== 'all' && filterPersonId !== 'personal' && e.personId !== filterPersonId) {
        return false;
      }
      if (q) {
        const cardName = creditCards.find((c) => c.id === e.cardId)?.cardLabel || '';
        const accountName = accounts.find((a) => a.id === e.accountId)?.name || '';
        const payerName = people.find((p) => p.id === e.payerPersonId)?.name || '';
        const personName = people.find((p) => p.id === e.personId)?.name || '';
        const hay = `${e.description} ${e.category} ${cardName} ${accountName} ${payerName} ${personName}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, searchText, filterMethod, filterPersonId, creditCards, accounts, people]);

  const defaultCardId = useMemo(() => {
    const k3614 = creditCards.find((c) => {
      const lbl = c.cardLabel.toLocaleLowerCase('tr-TR').replace(/\s+/g, '');
      const bank = c.bankName.toLocaleLowerCase('tr-TR').replace(/\s+/g, '');
      return (
        lbl.includes('k-3614') ||
        lbl.includes('k3614') ||
        bank.includes('k-3614') ||
        lbl.includes('3614')
      );
    });
    return k3614?.id || creditCards[0]?.id || '';
  }, [creditCards]);

  const uniquePastExpenses = useMemo(() => {
    const seen = new Set<string>();
    const list: Expense[] = [];
    const sorted = [...expenses]
      .filter((e) => e.entryType !== 'refund' && e.description.trim().length > 0)
      .sort((a, b) => b.date.localeCompare(a.date));
    for (const exp of sorted) {
      const cleanDesc = exp.description
        .replace(/\s*\((Benim Payım|Pay)\s*·[^)]*\)\s*$/i, '')
        .trim();
      const key = cleanDesc.toLocaleLowerCase('tr-TR');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({ ...exp, description: cleanDesc });
    }
    return list;
  }, [expenses]);

  const filteredDescriptionSuggestions = useMemo(() => {
    const q = description.trim().toLocaleLowerCase('tr-TR');
    if (!q) return uniquePastExpenses.slice(0, 6);
    return uniquePastExpenses
      .filter((e) => e.description.toLocaleLowerCase('tr-TR').includes(q))
      .slice(0, 8);
  }, [uniquePastExpenses, description]);

  const computeSuggestedDueMonth = (selectedCardId: string, txDate: string) => {
    const baseMonth = txDate.slice(0, 7) || getCurrentMonthKey();
    const card = creditCards.find((c) => c.id === selectedCardId);
    const cutoff = card?.cutoffDay || 23;
    const day = Number(txDate.slice(8, 10)) || 1;
    // 23'üne kadar bulunduğumuz ay, 23'ünden sonra bir sonraki ay
    return day > cutoff ? addMonths(baseMonth, 1) : baseMonth;
  };

  const openAddModal = (initialType: 'expense' | 'refund' = 'expense') => {
    setEditingExpense(null);
    setEntryType(initialType);
    setPaymentMethod('card');
    setDescription('');
    setDescFocused(false);
    setCardId(defaultCardId);
    setAccountId(accounts[0]?.id || '');
    setPayerPersonId(people[0]?.id || '');
    setPersonId('');
    setAmount('');
    setCategory(expenseCategories[0] || 'Diğer');
    setPointsUsed(false);
    setStatementAmount('');
    const today = getTodayDateStr();
    setDate(today);
    setInstallmentCount('1');
    setCustomInstallmentsEnabled(false);
    setCustomInstallments([]);
    setPersonSinglePayment(false);
    setDueMonth(computeSuggestedDueMonth(defaultCardId, today));
    setDueMonthTouched(false);
    setIsPersonal(true);
    setIsSplit(false);
    setMyShareAmount('');
    setSplitShares([{ personId: people[0]?.id || '', amount: '' }]);
    setModalOpen(true);
  };

  const resetFormForNextEntry = () => {
    setDescription('');
    setDescFocused(false);
    setAmount('');
    setPointsUsed(false);
    setStatementAmount('');
    setInstallmentCount('1');
    setCustomInstallmentsEnabled(false);
    setCustomInstallments([]);
    setPersonSinglePayment(false);
    setPersonId('');
    setIsPersonal(true);
    setIsSplit(false);
    setMyShareAmount('');
    setSplitShares([{ personId: people[0]?.id || '', amount: '' }]);
    setTimeout(() => {
      descriptionInputRef.current?.focus();
    }, 0);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setEntryType(exp.entryType === 'refund' ? 'refund' : 'expense');
    setPaymentMethod(exp.paymentMethod);
    setDescription(exp.description);
    setDescFocused(false);
    setCardId(exp.cardId);
    setAccountId(exp.accountId);
    setPayerPersonId(exp.payerPersonId || '');
    setPersonId(exp.personId);
    setAmount(String(exp.amount));
    setCategory(exp.category);
    setPointsUsed(exp.pointsUsed);
    setStatementAmount(String(exp.statementAmount));
    setDate(exp.date);
    setInstallmentCount(String(exp.installmentCount));
    const hasCustom =
      exp.installmentCount > 1 &&
      Array.isArray(exp.installmentAmounts) &&
      exp.installmentAmounts.length === exp.installmentCount;
    setCustomInstallmentsEnabled(hasCustom);
    setCustomInstallments(hasCustom ? exp.installmentAmounts!.map((n) => String(n)) : []);
    setPersonSinglePayment(Boolean(exp.personSinglePayment));
    setDueMonth(exp.dueMonth);
    setDueMonthTouched(true);
    setIsPersonal(exp.isPersonal);
    setIsSplit(false);
    setMyShareAmount('');
    setSplitShares([{ personId: '', amount: '' }]);
    setModalOpen(true);
  };

  const applySuggestion = (sug: Expense) => {
    setDescription(sug.description);
    setDescFocused(false);
    setPaymentMethod(sug.paymentMethod);
    if (sug.paymentMethod === 'card') {
      const nextCard =
        sug.cardId && creditCards.some((c) => c.id === sug.cardId)
          ? sug.cardId
          : defaultCardId;
      setCardId(nextCard);
      if (!editingExpense && !dueMonthTouched) {
        setDueMonth(computeSuggestedDueMonth(nextCard, date));
      }
    } else if (sug.paymentMethod === 'person') {
      const nextPayer =
        sug.payerPersonId && people.some((p) => p.id === sug.payerPersonId)
          ? sug.payerPersonId
          : people[0]?.id || '';
      setPayerPersonId(nextPayer);
    } else if (sug.accountId && accounts.some((a) => a.id === sug.accountId)) {
      setAccountId(sug.accountId);
    }
    if (sug.category && expenseCategories.includes(sug.category)) {
      setCategory(sug.category);
    }
    if (sug.personId && people.some((p) => p.id === sug.personId)) {
      setPersonId(sug.personId);
      setIsPersonal(sug.isPersonal);
    } else {
      setPersonId('');
      setIsPersonal(true);
    }
    const sugCount = Math.max(1, sug.installmentCount || 1);
    setInstallmentCount(String(sugCount));
    setCustomInstallmentsEnabled(false);
    setCustomInstallments([]);
    setTimeout(() => {
      amountInputRef.current?.focus();
    }, 0);
  };

  const handlePersonChange = (newPersonId: string) => {
    setPersonId(newPersonId);
    setIsPersonal(!newPersonId);
    if (!newPersonId) {
      setPersonSinglePayment(false);
    }
  };

  const handleCardChange = (newCardId: string) => {
    setCardId(newCardId);
    if (!editingExpense && !dueMonthTouched) {
      setDueMonth(computeSuggestedDueMonth(newCardId, date));
    }
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (!editingExpense && !dueMonthTouched && nextDate) {
      setDueMonth(
        computeSuggestedDueMonth(paymentMethod === 'card' ? cardId : defaultCardId, nextDate),
      );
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

  const parsedInstallmentCount = Math.min(
    60,
    Math.max(1, Math.round(Number(installmentCount) || 1)),
  );

  const targetInstallmentTotal = useMemo(() => {
    const raw = pointsUsed ? Number(statementAmount) : Number(amount);
    return Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : 0;
  }, [pointsUsed, statementAmount, amount]);

  const autoInstallmentPreview = useMemo(
    () => buildEqualInstallmentAmounts(targetInstallmentTotal, parsedInstallmentCount),
    [targetInstallmentTotal, parsedInstallmentCount],
  );

  const customInstallmentSum = useMemo(() => {
    const slice = customInstallments.slice(0, parsedInstallmentCount);
    return Number(
      slice.reduce((sum, val) => sum + Math.max(0, Number(val) || 0), 0).toFixed(2),
    );
  }, [customInstallments, parsedInstallmentCount]);

  const handleToggleCustomInstallments = (checked: boolean) => {
    setCustomInstallmentsEnabled(checked);
    if (checked) {
      const seed = buildEqualInstallmentAmounts(targetInstallmentTotal, parsedInstallmentCount);
      setCustomInstallments(seed.map((n) => (n > 0 ? String(n) : '0')));
    }
  };

  const handleInstallmentCountChange = (val: string) => {
    setInstallmentCount(val);
    const nextCount = Math.min(60, Math.max(1, Math.round(Number(val) || 1)));
    if (nextCount <= 1) {
      setCustomInstallmentsEnabled(false);
      setPersonSinglePayment(false);
      return;
    }
    if (customInstallmentsEnabled) {
      setCustomInstallments((prev) => {
        if (nextCount <= prev.length) {
          return prev.slice(0, nextCount);
        }
        const existingSum = prev.reduce((s, v) => s + Math.max(0, Number(v) || 0), 0);
        const remaining = Math.max(0, Number((targetInstallmentTotal - existingSum).toFixed(2)));
        const addedCount = nextCount - prev.length;
        const addedSlices = buildEqualInstallmentAmounts(remaining, addedCount);
        return [...prev, ...addedSlices.map((n) => String(n))];
      });
    }
  };

  const handleDistributeInstallmentsEqually = () => {
    const seed = buildEqualInstallmentAmounts(targetInstallmentTotal, parsedInstallmentCount);
    setCustomInstallments(seed.map((n) => String(n)));
  };

  const handleSyncTotalFromCustom = () => {
    if (customInstallmentSum <= 0) return;
    if (pointsUsed) {
      setStatementAmount(String(customInstallmentSum));
    } else {
      handleTotalAmountChange(String(customInstallmentSum));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawNumericAmount = Number(amount);
    const useCustom = customInstallmentsEnabled && parsedInstallmentCount > 1;
    const parsedCustom = useCustom
      ? Array.from({ length: parsedInstallmentCount }, (_, i) => {
          const n = Number(customInstallments[i]);
          return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : 0;
        })
      : [];
    const customSum = Number(parsedCustom.reduce((s, n) => s + n, 0).toFixed(2));

    if (useCustom && customSum <= 0) {
      pushToast('Lütfen en az bir taksit tutarı girin.', 'error');
      return;
    }

    const numericAmount =
      rawNumericAmount > 0
        ? useCustom && !pointsUsed
          ? customSum
          : rawNumericAmount
        : useCustom
        ? customSum
        : 0;

    if (!description.trim() || !numericAmount || numericAmount <= 0) return;
    if (paymentMethod === 'card' && creditCards.length > 0 && !cardId) {
      pushToast('Lütfen bir kredi kartı seçin.', 'error');
      return;
    }
    if (paymentMethod === 'person') {
      if (people.length === 0) {
        pushToast('Kişiler üzerinden ödeme için önce Kişiler sayfasından kişi ekleyin.', 'error');
        return;
      }
      if (!payerPersonId) {
        pushToast('Lütfen ödemeyi yapan kişiyi seçin.', 'error');
        return;
      }
    }

    const effectiveStatement = pointsUsed
      ? useCustom
        ? customSum
        : Math.max(0, Number(statementAmount) || 0)
      : numericAmount;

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
            payerPersonId: paymentMethod === 'person' ? payerPersonId : '',
            amount: numericAmount,
            pointsUsed,
            statementAmount: effectiveStatement,
            category: category.trim() || 'Diğer',
            date,
            installmentCount: parsedInstallmentCount,
            installmentAmounts: parsedCustom,
            personSinglePayment: parsedInstallmentCount > 1 ? personSinglePayment : false,
            dueMonth,
            isPaid: editingExpense?.isPaid ?? false,
          },
          myVal,
          validPersonShares,
          editingExpense?.id,
        );
        if (editingExpense) {
          setModalOpen(false);
        } else {
          resetFormForNextEntry();
        }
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
          payerPersonId: paymentMethod === 'person' ? payerPersonId : '',
          personId,
          amount: numericAmount,
          pointsUsed,
          statementAmount: effectiveStatement,
          category: category.trim() || 'Diğer',
          date,
          installmentCount: parsedInstallmentCount,
          installmentAmounts: parsedCustom,
          personSinglePayment:
            parsedInstallmentCount > 1 && Boolean(personId) ? personSinglePayment : false,
          dueMonth,
          isPersonal,
          isPaid: editingExpense?.isPaid ?? false,
          entryType: editingExpense ? (editingExpense.entryType ?? 'expense') : entryType,
          refundOfExpenseId: editingExpense?.refundOfExpenseId ?? '',
        },
        editingExpense?.id,
      );
      if (editingExpense) {
        setModalOpen(false);
      } else {
        resetFormForNextEntry();
      }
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

  const hasActiveFilter =
    Boolean(searchText.trim()) || filterMethod !== 'all' || filterPersonId !== 'all';

  const handleExportExcel = () => {
    if (filteredExpenses.length === 0) {
      pushToast('Dışa aktarılacak harcama bulunmuyor.', 'error');
      return;
    }
    exportExpensesToExcel({
      expenses: filteredExpenses,
      creditCards,
      accounts,
      people,
    });
  };

  const handleExportPdf = async () => {
    if (filteredExpenses.length === 0) {
      pushToast('Dışa aktarılacak harcama bulunmuyor.', 'error');
      return;
    }
    setExportingPdf(true);
    try {
      await exportExpensesPdf({
        expenses: filteredExpenses,
        creditCards,
        accounts,
        people,
        filterLabel: hasActiveFilter ? `Filtreli (${filteredExpenses.length} kayıt)` : undefined,
      });
    } catch {
      pushToast('PDF oluşturulurken bir hata oluştu.', 'error');
    } finally {
      setExportingPdf(false);
    }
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
            onClick={handleExportExcel}
            disabled={filteredExpenses.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap disabled:opacity-45"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
            Excel&apos;e Aktar
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filteredExpenses.length === 0 || exportingPdf}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap disabled:opacity-45"
          >
            <FileText className="h-4 w-4 text-rose-500" />
            {exportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
          </button>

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
            onClick={() => openAddModal('refund')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:border-sky-500/40 hover:text-sky-500 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4 text-sky-500" />
            İade Ekle
          </button>

          <button
            type="button"
            onClick={() => openAddModal('expense')}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Harcama Ekle
          </button>
        </div>
      </div>

      {/* Monthly Budget Target & Quota Progress */}
      <MonthlyBudgetQuotaCard monthKey={chartMonth} onMonthChange={setChartMonth} />

      {/* Monthly Category Expense Pie Chart */}
      <MonthlyCategoryPieChart
        monthKey={chartMonth}
        onMonthChange={setChartMonth}
        defaultScope="all"
        includeManualLedgerExpenses={false}
        title="Aylık Harcama Özeti (Kategorilere Göre)"
      />

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-3.5">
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
          onChange={(e) => setFilterMethod(e.target.value as 'all' | 'card' | 'cash' | 'person')}
          className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        >
          <option value="all">Tüm Ödeme Şekilleri</option>
          <option value="card">Kredi Kartı</option>
          <option value="cash">Nakit / Hesap</option>
          <option value="person">Kişiler</option>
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
              onClick={() => openAddModal('expense')}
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
                filteredExpenses.reduce((s, e) => s + getSignedExpenseAmount(e), 0),
              )}
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {filteredExpenses.map((exp) => {
              const card = creditCards.find((c) => c.id === exp.cardId);
              const account = accounts.find((a) => a.id === exp.accountId);
              const payerPerson = exp.payerPersonId
                ? people.find((p) => p.id === exp.payerPersonId)
                : undefined;
              const person = people.find((p) => p.id === exp.personId);
              const effectiveAmt = exp.pointsUsed ? exp.statementAmount : exp.amount;
              const isRefund = exp.entryType === 'refund';
              const refundedTotal = !isRefund ? refundedByExpenseId[exp.id] || 0 : 0;
              const remainingRefundable = Math.max(
                0,
                Number((effectiveAmt - refundedTotal).toFixed(2)),
              );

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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {exp.description}
                        </span>
                        {isRefund && (
                          <span className="text-[11px] text-sky-500 font-semibold whitespace-nowrap">
                            · İade
                          </span>
                        )}
                        {!isRefund && refundedTotal > 0 && (
                          <span className="text-[11px] text-amber-500 font-medium whitespace-nowrap">
                            · İade edildi: {formatTRY(refundedTotal)}
                          </span>
                        )}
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
                            : exp.paymentMethod === 'cash'
                            ? account?.name || 'Nakit'
                            : payerPerson
                            ? `Kişiler · ${payerPerson.name}`
                            : 'Kişiler'}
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
                              {exp.installmentCount} {isRefund ? 'dönem iade' : 'taksit'} ({formatMonthLabel(exp.dueMonth)})
                              {Array.isArray(exp.installmentAmounts) &&
                              exp.installmentAmounts.length === exp.installmentCount
                                ? ' · Özel taksit tutarı'
                                : ''}
                              {exp.personId && exp.personSinglePayment ? ' · Kişiye taksitsiz' : ''}
                            </span>
                          </>
                        )}
                        {exp.installmentCount === 1 && isRefund && (
                          <>
                            <span>·</span>
                            <span>Dönem: {formatMonthLabel(exp.dueMonth)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                    <div className="text-right">
                      <div
                        className={`text-sm font-bold font-mono-num ${
                          isRefund ? 'text-emerald-500' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {isRefund ? `-${formatTRY(effectiveAmt)}` : formatTRY(effectiveAmt)}
                      </div>
                      {exp.pointsUsed && (
                        <div className="text-[11px] font-mono-num text-slate-400">
                          Gerçek: {formatTRY(exp.amount)}
                        </div>
                      )}
                    </div>

                    {!isRefund && (
                      <button
                        type="button"
                        onClick={() => setRefundTarget(exp)}
                        disabled={remainingRefundable <= 0.01}
                        title={remainingRefundable <= 0.01 ? 'Tamamı iade edildi' : 'İade Et'}
                        aria-label="İade Et"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-500 disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>İade</span>
                      </button>
                    )}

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
                {editingExpense
                  ? editingExpense.entryType === 'refund'
                    ? 'İade Kaydını Düzenle'
                    : 'Harcamayı Düzenle'
                  : entryType === 'refund'
                  ? 'Yeni İade (Bağımsız)'
                  : 'Yeni Harcama'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Kapat"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {/* 0. Kayıt Türü (Bağımsız İade için) */}
              {!editingExpense && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kayıt Türü
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEntryType('expense')}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                        entryType === 'expense'
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                          : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      Harcama
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryType('refund');
                        setIsSplit(false);
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                        entryType === 'refund'
                          ? 'border-sky-500 bg-sky-500/10 text-sky-500'
                          : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <RotateCcw className="h-4 w-4 shrink-0" />
                      İade
                    </button>
                  </div>
                  {entryType === 'refund' && (
                    <p className="mt-1.5 text-[11px] text-sky-600 dark:text-sky-400">
                      Herhangi bir harcamayla ilişkilendirmeden doğrudan iade kaydı oluşturur; seçili dönem, kart/hesap ve kategori toplamından düşülür.
                    </p>
                  )}
                </div>
              )}

              {/* 1. Ödeme Şekli */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Ödeme Şekli
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('card');
                      if (!cardId && defaultCardId) setCardId(defaultCardId);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                      paymentMethod === 'card'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <CreditCardIcon className="h-4 w-4 shrink-0" />
                    Kredi Kartı
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                      paymentMethod === 'cash'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Wallet className="h-4 w-4 shrink-0" />
                    Nakit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('person');
                      if (!payerPersonId && people[0]?.id) {
                        setPayerPersonId(people[0].id);
                      }
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                      paymentMethod === 'person'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Users className="h-4 w-4 shrink-0" />
                    Kişiler
                  </button>
                </div>
              </div>

              {/* 2. Tarih */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  İşlem Tarihi
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* 3. Açıklama (Önceki harcamalardan otomatik filtreleme) */}
              <div className="relative">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Açıklama
                </label>
                <input
                  ref={descriptionInputRef}
                  type="text"
                  required
                  autoComplete="off"
                  value={description}
                  onFocus={() => setDescFocused(true)}
                  onBlur={() => setDescFocused(false)}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setDescFocused(true);
                  }}
                  placeholder="Yazmaya başlayın, önceki harcamalar listelenir..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />

                {descFocused && !editingExpense && filteredDescriptionSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f172a] shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredDescriptionSuggestions.map((sug) => {
                      const sugCard = sug.cardId
                        ? creditCards.find((c) => c.id === sug.cardId)
                        : undefined;
                      const sugPayer = sug.payerPersonId
                        ? people.find((p) => p.id === sug.payerPersonId)
                        : undefined;
                      const sugPerson = sug.personId
                        ? people.find((p) => p.id === sug.personId)
                        : undefined;
                      return (
                        <button
                          key={sug.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applySuggestion(sug);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-emerald-500/10 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {sug.description}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {sug.category}
                              {sugCard
                                ? ` · ${sugCard.cardLabel}`
                                : sug.paymentMethod === 'person'
                                ? ` · ${sugPayer ? sugPayer.name : 'Kişiler'}`
                                : ''}
                              {sugPerson ? ` · ${sugPerson.name}` : ''}
                              {sug.installmentCount > 1 ? ` · ${sug.installmentCount} taksit` : ''}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono-num font-medium text-slate-500 dark:text-slate-400 shrink-0">
                            {formatTRY(sug.pointsUsed ? sug.statementAmount : sug.amount)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Kart / Hesap / Ödeyen Kişi - Kategori */}
              <div className="grid grid-cols-2 gap-3">
                {paymentMethod === 'card' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Kart
                    </label>
                    <select
                      value={cardId}
                      onChange={(e) => handleCardChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Kart seçilmedi</option>
                      {creditCards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.bankName} · {c.cardLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : paymentMethod === 'cash' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Hesap
                    </label>
                    <select
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Hesap seçilmedi</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.type === 'cash' ? 'Kasa' : 'Banka'})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Ödeyen Kişi
                    </label>
                    <select
                      value={payerPersonId}
                      onChange={(e) => setPayerPersonId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {people.length === 0 ? (
                        <option value="">Henüz kişi eklenmedi</option>
                      ) : (
                        <>
                          <option value="">Kişi seçin...</option>
                          {people.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {expenseCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 5. Tutar - Taksit */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    {isSplit ? 'Toplam Tutar (TL)' : 'Tutar (TL)'}
                  </label>
                  <input
                    ref={amountInputRef}
                    type="number"
                    step="0.01"
                    min="0.01"
                    required={!(customInstallmentsEnabled && parsedInstallmentCount > 1)}
                    value={amount}
                    onChange={(e) => handleTotalAmountChange(e.target.value)}
                    placeholder="800"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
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
                    onChange={(e) => handleInstallmentCountChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* 5b. Özel Taksit Tutarları (Ekstreye göre manuel giriş) */}
              {parsedInstallmentCount > 1 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#11192b]/70 p-3 space-y-2.5">
                  <label className="flex items-center justify-between gap-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                    <span>Taksit tutarlarını ekstreye göre kendim gireyim</span>
                    <input
                      type="checkbox"
                      checked={customInstallmentsEnabled}
                      onChange={(e) => handleToggleCustomInstallments(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-500 shrink-0"
                    />
                  </label>

                  {!customInstallmentsEnabled ? (
                    targetInstallmentTotal > 0 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                        Otomatik bölünme: 1. taksit {formatTRY(autoInstallmentPreview[0] || 0)}
                        {parsedInstallmentCount > 1
                          ? `, diğer ${parsedInstallmentCount - 1} taksit ${formatTRY(autoInstallmentPreview[1] || 0)}`
                          : ''}
                      </p>
                    )
                  ) : (
                    <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Her ayın ekstre tutarını girin ({parsedInstallmentCount} taksit)
                        </span>
                        <button
                          type="button"
                          onClick={handleDistributeInstallmentsEqually}
                          className="text-[11px] font-semibold text-emerald-500 hover:text-emerald-400 whitespace-nowrap"
                        >
                          Eşit Dağıt
                        </button>
                      </div>

                      <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                        {Array.from({ length: parsedInstallmentCount }, (_, idx) => {
                          const sliceMonth = addMonths(dueMonth, idx);
                          const val = customInstallments[idx] ?? '';
                          return (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-3"
                            >
                              <span className="text-xs text-slate-600 dark:text-slate-300 font-mono-num whitespace-nowrap">
                                {idx + 1}. Taksit · {formatMonthShort(sliceMonth)}
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                required
                                value={val}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setCustomInstallments((prev) => {
                                    const copy = Array.from(
                                      { length: parsedInstallmentCount },
                                      (__, j) => prev[j] ?? '0',
                                    );
                                    copy[idx] = nextVal;
                                    return copy;
                                  });
                                }}
                                placeholder="0,00"
                                className="w-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-2.5 py-1.5 text-right text-xs sm:text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                              />
                            </div>
                          );
                        })}
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
                        <span className="text-slate-600 dark:text-slate-300">
                          Taksit Toplamı:{' '}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {formatTRY(customInstallmentSum)}
                          </strong>
                        </span>
                        {targetInstallmentTotal > 0 &&
                        Math.abs(customInstallmentSum - targetInstallmentTotal) <= 0.01 ? (
                          <span className="text-emerald-500 font-semibold">Tutarla eşleşiyor</span>
                        ) : customInstallmentSum > 0 ? (
                          <div className="flex items-center gap-2">
                            <span className="text-amber-500 font-semibold">
                              {targetInstallmentTotal > 0
                                ? `Fark: ${formatTRY(customInstallmentSum - targetInstallmentTotal, true)}`
                                : 'Toplam buradan alınır'}
                            </span>
                            {targetInstallmentTotal > 0 && (
                              <button
                                type="button"
                                onClick={handleSyncTotalFromCustom}
                                className="text-[11px] font-sans font-semibold text-emerald-500 hover:underline whitespace-nowrap"
                              >
                                Tutarı Eşitle
                              </button>
                            )}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 6. Vade - Kişi */}
              <div className={isSplit ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Vade / Dönem
                  </label>
                  <select
                    value={dueMonth}
                    onChange={(e) => {
                      setDueMonth(e.target.value);
                      setDueMonthTouched(true);
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {monthOptions.map((m) => (
                      <option key={m} value={m}>
                        {formatMonthLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>

                {!isSplit && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Kişi
                    </label>
                    <select
                      value={personId}
                      onChange={(e) => handlePersonChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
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

              {/* 6b. Başkasına ait taksitli harcamayı kişiye taksitli mi taksitsiz mi yansıt */}
              {parsedInstallmentCount > 1 && ((!isSplit && Boolean(personId)) || isSplit) && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {isSplit
                      ? 'Kişi payı kişiye taksitli mi yansısın?'
                      : 'Bu harcama kişiye taksitli mi yansısın?'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPersonSinglePayment(false)}
                      className={`rounded-xl border py-2 px-2.5 text-xs font-medium transition-colors ${
                        !personSinglePayment
                          ? 'border-emerald-500 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Evet, taksitli ({parsedInstallmentCount} ay)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPersonSinglePayment(true)}
                      className={`rounded-xl border py-2 px-2.5 text-xs font-medium transition-colors ${
                        personSinglePayment
                          ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Hayır, taksitsiz (tek)
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {personSinglePayment
                      ? `Kartınızda ${parsedInstallmentCount} taksit görünür; ${
                          isSplit
                            ? 'kişi payları'
                            : people.find((p) => p.id === personId)?.name || 'kişi'
                        } hesabına ${formatMonthLabel(dueMonth)} döneminde tek kalem (taksitsiz) olarak yansır.`
                      : `Hem kartınızda hem ${
                          isSplit
                            ? 'kişi paylarında'
                            : `${people.find((p) => p.id === personId)?.name || 'kişi'} hesabında`
                        } ${parsedInstallmentCount} taksit olarak bölünür.`}
                  </p>
                </div>
              )}

              {/* 7. Harcamayı bölüştür */}
              {editingExpense?.entryType !== 'refund' && entryType !== 'refund' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#11192b]/70 p-3 space-y-3">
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
              )}

              {/* 8. Puan kullanıldı */}
              <div className="space-y-2">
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
                      Ekstre Tutarı (TL) — Tutar alanına gerçek değeri, buraya ekstreye yansıyanı girin
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={statementAmount}
                      onChange={(e) => setStatementAmount(e.target.value)}
                      placeholder="Örn: 200"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {/* 9. Bana ait */}
              {(!isSplit || editingExpense) && (
                <div className="pt-1">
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
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full rounded-xl py-3 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                  !editingExpense && entryType === 'refund'
                    ? 'bg-sky-600 hover:bg-sky-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {submitting
                  ? 'Kaydediliyor...'
                  : editingExpense
                  ? 'Değişiklikleri Kaydet'
                  : entryType === 'refund'
                  ? 'İade Kaydı Ekle'
                  : 'Harcama Ekle'}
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

      <RefundExpenseModal
        expense={refundTarget}
        onClose={() => setRefundTarget(null)}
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
