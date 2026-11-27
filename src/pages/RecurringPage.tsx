import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CreditCard as CreditCardIcon,
  FilePlus2,
  Landmark,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import {
  RecurringItem,
  RecurringPaymentMethod,
  RecurringProcessChannel,
  TransactionType,
} from '../types/finance';
import {
  daysBetweenToday,
  formatDateTR,
  formatTRY,
  getNextDayOccurrence,
  getTodayDateStr,
} from '../lib/format';
import { ConfirmDialog } from '../components/ConfirmDialog';

type RecurringFilter = 'all' | 'expense' | 'income' | 'paused';

interface RowDraft {
  amount: string;
  channel: RecurringProcessChannel;
  cardId: string;
  accountId: string;
}

export function RecurringPage() {
  const {
    recurringItems,
    accounts,
    creditCards,
    categories,
    saveRecurringItem,
    toggleRecurringActive,
    processRecurringItem,
    addVariableBillTemplates,
    deleteRecurringItem,
    pushToast,
  } = useFinans();

  const [filter, setFilter] = useState<RecurringFilter>('all');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [seedingTemplates, setSeedingTemplates] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RecurringItem | null>(null);
  const [rowDrafts, setRowDrafts] = useState<Record<string, Partial<RowDraft>>>({});
  const amountInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RecurringItem | null>(null);
  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Fatura');
  const [amount, setAmount] = useState('');
  const [modalChannel, setModalChannel] = useState<RecurringProcessChannel>('card');
  const [accountId, setAccountId] = useState('');
  const [cardId, setCardId] = useState('');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [nextDueDate, setNextDueDate] = useState(getTodayDateStr());
  const [isActive, setIsActive] = useState(true);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const cashAccounts = useMemo(() => accounts.filter((a) => a.type === 'cash'), [accounts]);
  const bankAccounts = useMemo(() => accounts.filter((a) => a.type === 'bank'), [accounts]);

  const expenseCategoryOptions = useMemo(() => {
    const names = categories
      .filter((c) => c.type === 'expense' || c.type === 'ledger_expense')
      .map((c) => c.name);
    return Array.from(new Set(['Fatura', 'Kira', 'Abonelik', ...names, 'Diğer']));
  }, [categories]);

  const incomeCategoryOptions = useMemo(() => {
    const names = categories.filter((c) => c.type === 'income').map((c) => c.name);
    return Array.from(new Set(['Maaş', 'Kira Geliri', 'Ek Gelir', ...names, 'Diğer']));
  }, [categories]);

  const deriveDefaultChannel = (item: RecurringItem): RecurringProcessChannel => {
    if (item.type === 'income') return 'bank';
    if (item.paymentMethod === 'card') return 'card';
    const acc = accounts.find((a) => a.id === item.accountId);
    if (acc?.type === 'bank') return 'bank';
    if (acc?.type === 'cash') return 'cash';
    if (creditCards.length > 0 && !item.accountId) return 'cash';
    return bankAccounts.length > 0 && item.accountId ? 'bank' : 'cash';
  };

  const getRowDraft = (item: RecurringItem): RowDraft => {
    const override = rowDrafts[item.id] || {};
    const channel: RecurringProcessChannel = override.channel ?? deriveDefaultChannel(item);
    const defaultCardId = item.cardId || creditCards[0]?.id || '';
    const itemAccount = accounts.find((a) => a.id === item.accountId);

    let defaultAccountId = '';
    if (item.type === 'income') {
      defaultAccountId = item.accountId || accounts[0]?.id || '';
    } else if (channel === 'bank') {
      defaultAccountId =
        itemAccount?.type === 'bank' ? item.accountId : bankAccounts[0]?.id || '';
    } else if (channel === 'cash') {
      defaultAccountId =
        itemAccount?.type === 'cash' ? item.accountId : cashAccounts[0]?.id || '';
    }

    return {
      amount:
        override.amount !== undefined
          ? override.amount
          : item.amount > 0
            ? String(item.amount)
            : '',
      channel,
      cardId: override.cardId !== undefined ? override.cardId : defaultCardId,
      accountId: override.accountId !== undefined ? override.accountId : defaultAccountId,
    };
  };

  const updateRowDraft = (item: RecurringItem, patch: Partial<RowDraft>) => {
    setRowDrafts((prev) => {
      const current = prev[item.id] || {};
      const next: Partial<RowDraft> = { ...current, ...patch };
      if (patch.channel && patch.channel !== current.channel) {
        if (patch.channel === 'card') {
          next.cardId = current.cardId || item.cardId || creditCards[0]?.id || '';
        } else if (patch.channel === 'bank') {
          const itemAcc = accounts.find((a) => a.id === item.accountId);
          next.accountId =
            itemAcc?.type === 'bank' ? item.accountId : bankAccounts[0]?.id || '';
        } else if (patch.channel === 'cash') {
          const itemAcc = accounts.find((a) => a.id === item.accountId);
          next.accountId =
            itemAcc?.type === 'cash' ? item.accountId : cashAccounts[0]?.id || '';
        }
      }
      return { ...prev, [item.id]: next };
    });
  };

  const stats = useMemo(() => {
    let monthlyExpense = 0;
    let monthlyIncome = 0;
    let dueSoonCount = 0;
    let dueSoonTotal = 0;
    let fixedExpenseCount = 0;
    let variableExpenseCount = 0;

    for (const item of recurringItems) {
      if (!item.isActive) continue;
      if (item.type === 'expense') {
        if (item.amount > 0) {
          fixedExpenseCount += 1;
          monthlyExpense += item.amount;
        } else {
          variableExpenseCount += 1;
        }
        if (daysBetweenToday(item.nextDueDate) <= 7) {
          dueSoonCount += 1;
          dueSoonTotal += item.amount;
        }
      } else {
        monthlyIncome += item.amount;
      }
    }

    return {
      monthlyExpense: Number(monthlyExpense.toFixed(2)),
      monthlyIncome: Number(monthlyIncome.toFixed(2)),
      dueSoonCount,
      dueSoonTotal: Number(dueSoonTotal.toFixed(2)),
      fixedExpenseCount,
      variableExpenseCount,
    };
  }, [recurringItems]);

  const filteredItems = useMemo(() => {
    return recurringItems
      .filter((item) => {
        if (filter === 'paused') return !item.isActive;
        if (!item.isActive) return false;
        if (filter === 'expense') return item.type === 'expense';
        if (filter === 'income') return item.type === 'income';
        return true;
      })
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  }, [recurringItems, filter]);

  const openAddModal = () => {
    const todayDay = new Date().getDate();
    const nextOcc = getNextDayOccurrence(todayDay);
    setEditingItem(null);
    setType('expense');
    setTitle('');
    setCategory(expenseCategoryOptions[0] || 'Fatura');
    setAmount('');
    if (creditCards.length > 0) {
      setModalChannel('card');
      setCardId(creditCards[0].id);
      setAccountId('');
    } else if (bankAccounts.length > 0) {
      setModalChannel('bank');
      setAccountId(bankAccounts[0].id);
      setCardId('');
    } else {
      setModalChannel('cash');
      setAccountId(cashAccounts[0]?.id || '');
      setCardId('');
    }
    setDayOfMonth(String(todayDay));
    setNextDueDate(nextOcc.dateStr);
    setIsActive(true);
    setNote('');
    setModalOpen(true);
  };

  const openEditModal = (item: RecurringItem) => {
    setEditingItem(item);
    setType(item.type);
    setTitle(item.title);
    setCategory(item.category);
    setAmount(item.amount > 0 ? String(item.amount) : '');
    const channel = deriveDefaultChannel(item);
    setModalChannel(channel);
    setAccountId(item.accountId || '');
    setCardId(item.cardId || creditCards[0]?.id || '');
    setDayOfMonth(String(item.dayOfMonth));
    setNextDueDate(item.nextDueDate);
    setIsActive(item.isActive);
    setNote(item.note);
    setModalOpen(true);
  };

  const handleDayChange = (rawDay: string) => {
    setDayOfMonth(rawDay);
    const num = Math.min(31, Math.max(1, Math.round(Number(rawDay) || 1)));
    if (!editingItem && Number(rawDay) >= 1 && Number(rawDay) <= 31) {
      setNextDueDate(getNextDayOccurrence(num).dateStr);
    }
  };

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'income') {
      setModalChannel('bank');
      setAccountId(accounts[0]?.id || '');
      setCategory(incomeCategoryOptions[0] || 'Maaş');
    } else {
      setCategory(expenseCategoryOptions[0] || 'Fatura');
    }
  };

  const handleModalChannelChange = (nextChannel: RecurringProcessChannel) => {
    setModalChannel(nextChannel);
    if (nextChannel === 'card') {
      setCardId((prev) => prev || creditCards[0]?.id || '');
    } else if (nextChannel === 'bank') {
      setAccountId((prev) => {
        const acc = accounts.find((a) => a.id === prev);
        return acc?.type === 'bank' ? prev : bankAccounts[0]?.id || '';
      });
    } else {
      setAccountId((prev) => {
        const acc = accounts.find((a) => a.id === prev);
        return acc?.type === 'cash' ? prev : cashAccounts[0]?.id || '';
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const trimmedAmount = amount.trim();
    const numericAmount = trimmedAmount === '' ? 0 : Number(trimmedAmount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      pushToast('Lütfen geçerli bir tutar girin veya boş bırakın.', 'error');
      return;
    }

    const safeMethod: RecurringPaymentMethod =
      type === 'expense' && modalChannel === 'card' ? 'card' : 'account';

    setSubmitting(true);
    try {
      await saveRecurringItem(
        {
          title: title.trim(),
          type,
          category: category.trim() || 'Diğer',
          amount: numericAmount,
          paymentMethod: safeMethod,
          accountId: safeMethod === 'account' ? accountId : '',
          cardId: safeMethod === 'card' ? cardId : '',
          dayOfMonth: Math.min(31, Math.max(1, Math.round(Number(dayOfMonth) || 1))),
          nextDueDate,
          isActive,
          note: note.trim(),
        },
        editingItem?.id,
      );
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcess = async (item: RecurringItem) => {
    if (processingId) return;
    const draft = getRowDraft(item);
    const numericAmount = Number(draft.amount);

    if (!draft.amount.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      pushToast(
        item.type === 'expense'
          ? 'Lütfen giderleştirilecek tutarı kutuya yazın.'
          : 'Lütfen işlenecek tutarı kutuya yazın.',
        'error',
      );
      amountInputRefs.current[item.id]?.focus();
      return;
    }

    setProcessingId(item.id);
    try {
      const ok = await processRecurringItem(item, {
        amount: numericAmount,
        channel: item.type === 'income' ? 'cash' : draft.channel,
        cardId: draft.cardId,
        accountId: draft.accountId,
      });

      if (ok && item.amount <= 0) {
        setRowDrafts((prev) => ({
          ...prev,
          [item.id]: {
            ...(prev[item.id] || {}),
            amount: '',
          },
        }));
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleSeedVariableBills = async () => {
    if (seedingTemplates) return;
    setSeedingTemplates(true);
    try {
      await addVariableBillTemplates();
    } finally {
      setSeedingTemplates(false);
    }
  };

  const activeCategories = type === 'income' ? incomeCategoryOptions : expenseCategoryOptions;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sabit Ödemeler ve Faturalar
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Tutarı sabit veya değişken faturalarınızı listeleyin; tutarını yazıp Kredi Kartı, Nakit veya Banka ile giderleştirin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={seedingTemplates}
            onClick={handleSeedVariableBills}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4 text-emerald-500" />
            {seedingTemplates ? 'Ekleniyor...' : 'Hazır Fatura Listesi'}
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Sabit Kalem Ekle
          </button>
        </div>
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <ArrowUpRight className="h-4 w-4 text-rose-500" />
            Aylık Sabit Gider
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-rose-500">
            {formatTRY(stats.monthlyExpense)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {stats.fixedExpenseCount} sabit tutarlı · {stats.variableExpenseCount} değişken fatura
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <ArrowDownLeft className="h-4 w-4 text-emerald-500" />
            Aylık Sabit Gelir
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-emerald-500">
            {formatTRY(stats.monthlyIncome)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Aktif maaş ve düzenli gelirler
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <CalendarClock className="h-4 w-4 text-amber-500" />
            Yaklaşan / Vadesi Gelen (7 Gün)
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-amber-500">
            {formatTRY(stats.dueSoonTotal)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {stats.dueSoonCount} ödeme bekliyor
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-1">
        {(
          [
            { id: 'all', label: 'Aktif Tümü' },
            { id: 'expense', label: 'Gider / Fatura' },
            { id: 'income', label: 'Sabit Gelirler' },
            { id: 'paused', label: 'Duraklatılanlar' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              filter === tab.id
                ? 'bg-emerald-500 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-10 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
            <Repeat className="h-5 w-5" />
          </div>
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {filter === 'paused'
              ? 'Duraklatılmış sabit ödeme bulunmuyor.'
              : 'Henüz kayıtlı sabit ödeme veya fatura yok.'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Elektrik, doğalgaz, su, internet gibi faturaları tutarı boş olarak ekleyebilir; faturanız geldiğinde tutarını yazıp tek tıkla giderleştirebilirsiniz.
          </p>
          {filter !== 'paused' && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={seedingTemplates}
                onClick={handleSeedVariableBills}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] hover:bg-slate-100 dark:hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-emerald-500" />
                Hazır Fatura Listesi Ekle (Tutarsız)
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Manuel Kalem Ekle
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] divide-y divide-slate-100 dark:divide-slate-800/80">
          {filteredItems.map((item) => {
            const daysLeft = daysBetweenToday(item.nextDueDate);
            const isIncome = item.type === 'income';
            const isProcessing = processingId === item.id;
            const draft = getRowDraft(item);

            return (
              <div
                key={item.id}
                className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/20 transition-colors"
              >
                {/* Left: Title & Schedule Info */}
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      isIncome
                        ? 'bg-emerald-500/12 text-emerald-500'
                        : 'bg-rose-500/12 text-rose-500'
                    }`}
                  >
                    {isIncome ? (
                      <ArrowDownLeft className="h-4 w-4" />
                    ) : draft.channel === 'card' ? (
                      <CreditCardIcon className="h-4 w-4" />
                    ) : draft.channel === 'cash' ? (
                      <Wallet className="h-4 w-4" />
                    ) : (
                      <Landmark className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </span>
                      {item.amount <= 0 && (
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          · Değişken tutar
                        </span>
                      )}
                      {!item.isActive && (
                        <span className="text-xs font-medium text-slate-400">· Duraklatıldı</span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{isIncome ? 'Gelir' : 'Gider'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Her ayın {item.dayOfMonth}. günü</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium font-mono-num ${
                          !item.isActive
                            ? 'text-slate-400'
                            : daysLeft < 0
                              ? 'text-rose-500'
                              : daysLeft <= 3
                                ? 'text-amber-500'
                                : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {formatDateTR(item.nextDueDate)} (
                        {daysLeft < 0
                          ? `${Math.abs(daysLeft)} gün gecikti`
                          : daysLeft === 0
                            ? 'Bugün'
                            : `${daysLeft} gün kaldı`}
                        )
                      </span>
                      {item.lastProcessedDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Son işlenen: {formatDateTR(item.lastProcessedDate)}</span>
                        </>
                      )}
                    </div>

                    {item.note && (
                      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500 truncate">
                        {item.note}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: Inline Amount + Payment Channel + Giderleştir + Controls */}
                <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2.5 shrink-0">
                  {item.isActive ? (
                    <>
                      {/* Channel selector for expenses: Kredi / Nakit / Banka */}
                      {!isIncome ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] p-0.5">
                            {(
                              [
                                { id: 'card', label: 'Kredi' },
                                { id: 'cash', label: 'Nakit' },
                                { id: 'bank', label: 'Banka' },
                              ] as const
                            ).map((ch) => (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => updateRowDraft(item, { channel: ch.id })}
                                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  draft.channel === ch.id
                                    ? 'bg-emerald-500 text-white'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                {ch.label}
                              </button>
                            ))}
                          </div>

                          {/* Target card or account selector */}
                          {draft.channel === 'card' ? (
                            <select
                              aria-label={`${item.title} kredi kartı`}
                              value={draft.cardId}
                              onChange={(e) => updateRowDraft(item, { cardId: e.target.value })}
                              className="h-9 max-w-[170px] rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-2.5 text-xs text-slate-900 dark:text-slate-100"
                            >
                              {creditCards.length === 0 ? (
                                <option value="">Kart yok</option>
                              ) : (
                                creditCards.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.cardLabel} ({c.bankName})
                                  </option>
                                ))
                              )}
                            </select>
                          ) : draft.channel === 'bank' ? (
                            <select
                              aria-label={`${item.title} banka hesabı`}
                              value={draft.accountId}
                              onChange={(e) => updateRowDraft(item, { accountId: e.target.value })}
                              className="h-9 max-w-[170px] rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-2.5 text-xs text-slate-900 dark:text-slate-100"
                            >
                              {bankAccounts.length === 0 ? (
                                <option value="">Banka hesabı yok</option>
                              ) : (
                                bankAccounts.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name}
                                  </option>
                                ))
                              )}
                            </select>
                          ) : (
                            <select
                              aria-label={`${item.title} nakit kasa`}
                              value={draft.accountId}
                              onChange={(e) => updateRowDraft(item, { accountId: e.target.value })}
                              className="h-9 max-w-[170px] rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-2.5 text-xs text-slate-900 dark:text-slate-100"
                            >
                              <option value="">Nakit (Hesapsız)</option>
                              {cashAccounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      ) : (
                        <select
                          aria-label={`${item.title} yatırılacak hesap`}
                          value={draft.accountId}
                          onChange={(e) => updateRowDraft(item, { accountId: e.target.value })}
                          className="h-9 max-w-[170px] rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-2.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="">Hesap seçilmedi</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.type === 'cash' ? 'Kasa' : 'Banka'})
                            </option>
                          ))}
                        </select>
                      )}

                      {/* Inline Amount Input */}
                      <div className="relative flex items-center">
                        <input
                          ref={(el) => {
                            amountInputRefs.current[item.id] = el;
                          }}
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={`${item.title} tutarı`}
                          value={draft.amount}
                          onChange={(e) => updateRowDraft(item, { amount: e.target.value })}
                          placeholder="Tutar ₺"
                          className="h-9 w-28 sm:w-32 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] pl-3 pr-7 text-right text-sm font-semibold font-mono-num text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                        />
                        <span className="pointer-events-none absolute right-2.5 text-xs font-medium text-slate-400">
                          ₺
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleProcess(item)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isProcessing
                          ? 'İşleniyor...'
                          : isIncome
                            ? 'Gelire İşle'
                            : 'Giderleştir'}
                      </button>
                    </>
                  ) : (
                    <div className="text-sm font-bold font-mono-num text-slate-500 dark:text-slate-400 mr-2">
                      {item.amount > 0 ? formatTRY(item.amount, isIncome) : 'Değişken tutar'}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleRecurringActive(item.id, !item.isActive)}
                      title={item.isActive ? 'Duraklat' : 'Aktifleştir'}
                      aria-label={item.isActive ? 'Duraklat' : 'Aktifleştir'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors"
                    >
                      {item.isActive ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      title="Düzenle"
                      aria-label="Düzenle"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      title="Sil"
                      aria-label="Sil"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingItem ? 'Sabit Kalemi Düzenle' : 'Yeni Sabit Ödeme / Fatura'}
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
              {/* Type Toggle */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] p-1">
                <button
                  type="button"
                  onClick={() => handleTypeChange('expense')}
                  className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                    type === 'expense'
                      ? 'bg-rose-500 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Fatura / Sabit Gider
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('income')}
                  className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                    type === 'income'
                      ? 'bg-emerald-500 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Sabit Gelir
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Başlık
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    type === 'income'
                      ? 'Örn: Aylık Maaş'
                      : 'Örn: Elektrik Faturası, Doğalgaz, Ev Kirası'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {activeCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Tutar (TL · Opsiyonel)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Boş bırakılabilir"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    Tutarı değişken faturalarda boş bırakıp listeden girebilirsiniz.
                  </p>
                </div>
              </div>

              {type === 'expense' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Varsayılan Ödeme Şekli
                  </label>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] p-1">
                    {(
                      [
                        { id: 'card', label: 'Kredi Kartı' },
                        { id: 'cash', label: 'Nakit' },
                        { id: 'bank', label: 'Banka' },
                      ] as const
                    ).map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handleModalChannelChange(ch.id)}
                        className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                          modalChannel === ch.id
                            ? 'bg-emerald-500 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {type === 'expense' && modalChannel === 'card' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kredi Kartı
                  </label>
                  <select
                    value={cardId}
                    onChange={(e) => setCardId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Kart seçiniz</option>
                    {creditCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.bankName} · {c.cardLabel}
                      </option>
                    ))}
                  </select>
                </div>
              ) : type === 'expense' && modalChannel === 'bank' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Banka Hesabı
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Banka hesabı seçiniz</option>
                    {bankAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    {type === 'income' ? 'Yatırılacak Hesap' : 'Nakit / Kasa Hesabı'}
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">
                      {type === 'income' ? 'Hesap seçilmedi' : 'Nakit (Hesaba bağlı değil)'}
                    </option>
                    {(type === 'income' ? accounts : cashAccounts).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.type === 'cash' ? 'Kasa' : 'Banka'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Ayın Kaçıncı Günü? (1–31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={dayOfMonth}
                    onChange={(e) => handleDayChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Sonraki Vade Tarihi
                  </label>
                  <input
                    type="date"
                    required
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Not (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Örn: Abone no veya otomatik talimat bilgisi"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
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
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {submitting ? 'Kaydediliyor...' : editingItem ? 'Güncelle' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Sabit Kalemi Sil"
        description={`"${deleteTarget?.title}" kaydını silmek istediğinizden emin misiniz? Daha önce işlenen harcama veya gelir kayıtları silinmez.`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteRecurringItem(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
