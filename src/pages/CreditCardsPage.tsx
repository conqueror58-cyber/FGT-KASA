import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard as CreditCardIcon,
  Eye,
  FileSpreadsheet,
  FileText,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { CardColorTheme, CreditCard, Expense } from '../types/finance';
import {
  addMonths,
  formatDateTR,
  formatMonthLabel,
  formatTRY,
  getCurrentMonthKey,
  getExpenseInstallmentSlices,
  getTodayDateStr,
} from '../lib/format';
import {
  exportAllCardsMovementsToExcel,
  exportSingleCardMovementsToExcel,
} from '../lib/excel';
import {
  exportAllCardsMovementsPdf,
  exportSingleCardMovementsPdf,
} from '../lib/pdf';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { RefundExpenseModal } from '../components/RefundExpenseModal';

const CARD_GRADIENTS: Record<CardColorTheme, string> = {
  blue: 'from-blue-600 via-blue-700 to-slate-900',
  red: 'from-rose-600 via-red-700 to-slate-900',
  slate: 'from-slate-600 via-slate-700 to-slate-900',
  emerald: 'from-emerald-600 via-teal-700 to-slate-900',
  amber: 'from-amber-600 via-orange-700 to-slate-900',
  violet: 'from-violet-600 via-indigo-700 to-slate-900',
};

const THEME_OPTIONS: { value: CardColorTheme; label: string; dot: string }[] = [
  { value: 'blue', label: 'Mavi', dot: 'bg-blue-600' },
  { value: 'red', label: 'Kırmızı', dot: 'bg-rose-600' },
  { value: 'slate', label: 'Gri', dot: 'bg-slate-600' },
  { value: 'emerald', label: 'Zümrüt', dot: 'bg-emerald-600' },
  { value: 'amber', label: 'Kehribar', dot: 'bg-amber-600' },
  { value: 'violet', label: 'Mor', dot: 'bg-violet-600' },
];

export function CreditCardsPage() {
  const {
    creditCards,
    cardMetricsMap,
    expenses,
    cardPayments,
    accounts,
    people,
    anchorMonth,
    saveCreditCard,
    deleteCreditCard,
    linkCardsSharedLimit,
    unlinkCardSharedLimit,
    saveCardPayment,
    deleteCardPayment,
    pushToast,
  } = useFinans();

  const [selectedMonth, setSelectedMonth] = useState<string>(() => anchorMonth || getCurrentMonthKey());
  const [movementsView, setMovementsView] = useState<'period' | 'all'>('period');

  const [formOpen, setFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [bankName, setBankName] = useState('');
  const [cardLabel, setCardLabel] = useState('');
  const [colorTheme, setColorTheme] = useState<CardColorTheme>('blue');
  const [limit, setLimit] = useState('');
  const [cutoffDay, setCutoffDay] = useState('23');
  const [dueDay, setDueDay] = useState('2');
  const [shareWithCardId, setShareWithCardId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [linkModalCard, setLinkModalCard] = useState<CreditCard | null>(null);
  const [linkTargetId, setLinkTargetId] = useState('');
  const [linkSharedLimit, setLinkSharedLimit] = useState('');

  const [movementsCard, setMovementsCard] = useState<CreditCard | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getTodayDateStr());
  const [payAccountId, setPayAccountId] = useState('');
  const [payNote, setPayNote] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<CreditCard | null>(null);
  const [refundTarget, setRefundTarget] = useState<Expense | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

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

  const cardPeriodSummaryMap = useMemo(() => {
    const map: Record<
      string,
      {
        rawUnpaidTotal: number;
        appliedPayment: number;
        netDue: number;
        markedPaidTotal: number;
        sliceCount: number;
        slices: Array<{
          expense: Expense;
          sliceIndex: number;
          totalSlices: number;
          amount: number;
        }>;
      }
    > = {};

    for (const card of creditCards) {
      const cardExps = expenses.filter(
        (e) => e.paymentMethod === 'card' && e.cardId === card.id,
      );

      const unpaidByMonth: Record<string, number> = {};
      const selectedSlices: Array<{
        expense: Expense;
        sliceIndex: number;
        totalSlices: number;
        amount: number;
      }> = [];
      let rawUnpaidTotal = 0;
      let markedPaidTotal = 0;

      for (const exp of cardExps) {
        const slices = getExpenseInstallmentSlices(exp);
        for (const sl of slices) {
          if (!exp.isPaid) {
            unpaidByMonth[sl.dueMonth] = Number(
              ((unpaidByMonth[sl.dueMonth] || 0) + sl.amount).toFixed(2),
            );
          }
          if (sl.dueMonth === selectedMonth) {
            selectedSlices.push({
              expense: exp,
              sliceIndex: sl.sliceIndex,
              totalSlices: sl.totalSlices,
              amount: sl.amount,
            });
            if (exp.isPaid) {
              markedPaidTotal = Number((markedPaidTotal + sl.amount).toFixed(2));
            } else {
              rawUnpaidTotal = Number((rawUnpaidTotal + sl.amount).toFixed(2));
            }
          }
        }
      }

      selectedSlices.sort((a, b) => b.expense.date.localeCompare(a.expense.date));

      const totalCardPaid = cardPayments
        .filter((cp) => cp.cardId === card.id)
        .reduce((sum, cp) => sum + cp.amount, 0);

      let remainingPaymentPool = totalCardPaid;
      let appliedToSelected = 0;
      const sortedMonths = Object.keys(unpaidByMonth).sort();
      for (const mKey of sortedMonths) {
        const monthRaw = unpaidByMonth[mKey] || 0;
        if (monthRaw > 0 && remainingPaymentPool > 0) {
          const applied = Math.min(monthRaw, remainingPaymentPool);
          remainingPaymentPool = Number((remainingPaymentPool - applied).toFixed(2));
          if (mKey === selectedMonth) {
            appliedToSelected = Number(applied.toFixed(2));
          }
        }
      }

      const netDue = Number((rawUnpaidTotal - appliedToSelected).toFixed(2));

      map[card.id] = {
        rawUnpaidTotal,
        appliedPayment: appliedToSelected,
        netDue,
        markedPaidTotal,
        sliceCount: selectedSlices.length,
        slices: selectedSlices,
      };
    }

    return map;
  }, [creditCards, expenses, cardPayments, selectedMonth]);

  const totalSelectedPeriodDue = useMemo(
    () =>
      Object.values(cardPeriodSummaryMap).reduce(
        (sum, item) => Number((sum + item.netDue).toFixed(2)),
        0,
      ),
    [cardPeriodSummaryMap],
  );

  const openAddModal = () => {
    setEditingCard(null);
    setBankName('');
    setCardLabel('');
    setColorTheme('blue');
    setLimit('');
    setCutoffDay('23');
    setDueDay('2');
    setShareWithCardId('');
    setFormOpen(true);
  };

  const openEditModal = (card: CreditCard) => {
    setEditingCard(card);
    setBankName(card.bankName);
    setCardLabel(card.cardLabel);
    setColorTheme(card.colorTheme);
    setLimit(String(card.limit));
    setCutoffDay(String(card.cutoffDay));
    setDueDay(String(card.dueDay));
    setShareWithCardId('');
    setFormOpen(true);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim() || !cardLabel.trim()) return;
    setSubmitting(true);
    try {
      const peer = shareWithCardId ? creditCards.find((c) => c.id === shareWithCardId) : undefined;
      const sharedGroupId = editingCard
        ? editingCard.sharedLimitGroupId
        : peer?.sharedLimitGroupId || '';

      await saveCreditCard(
        {
          bankName: bankName.trim().toLocaleUpperCase('tr-TR'),
          cardLabel: cardLabel.trim().toLocaleUpperCase('tr-TR'),
          colorTheme,
          limit: Math.max(0, Number(limit) || 0),
          cutoffDay: Math.min(31, Math.max(1, Math.round(Number(cutoffDay) || 1))),
          dueDay: Math.min(31, Math.max(1, Math.round(Number(dueDay) || 10))),
          sharedLimitGroupId: sharedGroupId,
        },
        editingCard?.id,
      );
      setFormOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenLinkModal = (card: CreditCard) => {
    setLinkModalCard(card);
    const candidate = creditCards.find((c) => c.id !== card.id);
    setLinkTargetId(candidate?.id || '');
    setLinkSharedLimit(String(Math.max(card.limit, candidate?.limit || 0)));
  };

  const handleConfirmLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkModalCard || !linkTargetId) return;
    setSubmitting(true);
    try {
      await linkCardsSharedLimit(linkModalCard.id, linkTargetId, Number(linkSharedLimit) || 0);
      setLinkModalCard(null);
    } finally {
      setSubmitting(false);
    }
  };

  const movementsData = useMemo(() => {
    if (!movementsCard) return { cardExpenses: [], payments: [] };
    return {
      cardExpenses: expenses.filter((e) => e.paymentMethod === 'card' && e.cardId === movementsCard.id),
      payments: cardPayments.filter((cp) => cp.cardId === movementsCard.id),
    };
  }, [movementsCard, expenses, cardPayments]);

  const handleAddCardPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementsCard) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;
    setSubmitting(true);
    try {
      await saveCardPayment({
        cardId: movementsCard.id,
        accountId: payAccountId,
        amount: amt,
        date: payDate,
        note: payNote.trim() || 'Kart Borç Ödemesi',
      });
      setPayAmount('');
      setPayNote('');
    } finally {
      setSubmitting(false);
    }
  };

  const buildAllCardsExportPayload = () => {
    const cardSummaryRows = creditCards.map((card) => {
      const m = cardMetricsMap[card.id];
      const period = cardPeriodSummaryMap[card.id];
      return {
        card,
        limit: m?.effectiveLimit ?? card.limit,
        remainingLimit: m?.remainingLimit ?? card.limit,
        ownUsed: m?.ownUsed ?? 0,
        periodNetDue: period?.netDue ?? 0,
        periodSliceCount: period?.sliceCount ?? 0,
      };
    });
    const periodSlices = creditCards.flatMap((card) =>
      (cardPeriodSummaryMap[card.id]?.slices || []).map((sl) => ({
        ...sl,
        card,
      })),
    );
    return { cardSummaryRows, periodSlices };
  };

  const handleExportAllCardsExcel = () => {
    if (creditCards.length === 0) {
      pushToast('Dışa aktarılacak kredi kartı bulunmuyor.', 'error');
      return;
    }
    const { cardSummaryRows, periodSlices } = buildAllCardsExportPayload();
    exportAllCardsMovementsToExcel({
      creditCards,
      selectedMonth,
      expenses,
      cardPayments,
      accounts,
      people,
      cardSummaryRows,
      periodSlices,
    });
  };

  const handleExportAllCardsPdf = async () => {
    if (creditCards.length === 0) {
      pushToast('Dışa aktarılacak kredi kartı bulunmuyor.', 'error');
      return;
    }
    setExportingPdf(true);
    try {
      const { cardSummaryRows, periodSlices } = buildAllCardsExportPayload();
      await exportAllCardsMovementsPdf({
        selectedMonth,
        cardSummaryRows,
        periodSlices,
        cardPayments,
        creditCards,
        accounts,
        people,
      });
    } catch {
      pushToast('PDF oluşturulurken bir hata oluştu.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportSingleCardExcel = () => {
    if (!movementsCard) return;
    const modalPeriod = cardPeriodSummaryMap[movementsCard.id];
    exportSingleCardMovementsToExcel({
      card: movementsCard,
      selectedMonth,
      viewMode: movementsView,
      slices: modalPeriod?.slices || [],
      cardExpenses: movementsData.cardExpenses,
      payments: movementsData.payments,
      accounts,
      people,
      periodSummary: {
        rawUnpaidTotal: modalPeriod?.rawUnpaidTotal ?? 0,
        appliedPayment: modalPeriod?.appliedPayment ?? 0,
        netDue: modalPeriod?.netDue ?? 0,
      },
      overallUsed: cardMetricsMap[movementsCard.id]?.ownUsed ?? 0,
    });
  };

  const handleExportSingleCardPdf = async () => {
    if (!movementsCard) return;
    const modalPeriod = cardPeriodSummaryMap[movementsCard.id];
    setExportingPdf(true);
    try {
      await exportSingleCardMovementsPdf({
        card: movementsCard,
        selectedMonth,
        viewMode: movementsView,
        slices: modalPeriod?.slices || [],
        cardExpenses: movementsData.cardExpenses,
        payments: movementsData.payments,
        accounts,
        people,
        periodSummary: {
          rawUnpaidTotal: modalPeriod?.rawUnpaidTotal ?? 0,
          appliedPayment: modalPeriod?.appliedPayment ?? 0,
          netDue: modalPeriod?.netDue ?? 0,
        },
        overallUsed: cardMetricsMap[movementsCard.id]?.ownUsed ?? 0,
      });
    } catch {
      pushToast('PDF oluşturulurken bir hata oluştu.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Kredi Kartları
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {creditCards.length} kart kayıtlı
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {creditCards.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportAllCardsExcel}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
                Excel&apos;e Aktar
              </button>

              <button
                type="button"
                onClick={handleExportAllCardsPdf}
                disabled={exportingPdf}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap disabled:opacity-45"
              >
                <FileText className="h-4 w-4 text-rose-500" />
                {exportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Kart Ekle
          </button>
        </div>
      </div>

      {/* Period Navigator Bar */}
      {creditCards.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Calendar className="h-4 w-4 text-emerald-500 shrink-0" />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Dönem Borcu Görünümü
            </span>
            {selectedMonth !== getCurrentMonthKey() && (
              <button
                type="button"
                onClick={() => setSelectedMonth(getCurrentMonthKey())}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 hover:text-emerald-500"
              >
                Bu Ay
              </button>
            )}
          </div>

          <div className="flex items-center gap-4 ml-auto">
            <div className="text-right hidden sm:block">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Toplam Dönem Borcu
              </div>
              <div
                className={`text-sm font-bold font-mono-num ${
                  totalSelectedPeriodDue > 0 ? 'text-rose-500' : 'text-emerald-500'
                }`}
              >
                {formatTRY(totalSelectedPeriodDue)}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedMonth((prev) => addMonths(prev, -1))}
                aria-label="Önceki dönem"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[116px] text-center text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMonth((prev) => addMonths(prev, 1))}
                aria-label="Sonraki dönem"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {creditCards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-500">
            <CreditCardIcon className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            Henüz kredi kartı eklenmedi
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Kart limitlerinizi, hesap kesim tarihlerinizi ve ortak limitli kartlarınızı takip etmek için ilk kartınızı ekleyin.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            <Plus className="h-4 w-4" />
            İlk Kartı Ekle
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {creditCards.map((card) => {
            const m = cardMetricsMap[card.id];
            const periodInfo = cardPeriodSummaryMap[card.id];
            const isShared = m && m.sharedWithCards.length > 0;
            const usedVal = isShared ? m.groupUsed : m?.ownUsed || 0;
            const limitVal = m?.effectiveLimit || card.limit;
            const remainingVal = m ? m.remainingLimit : card.limit;
            const usagePct = limitVal > 0 ? Math.min(100, Math.max(0, (usedVal / limitVal) * 100)) : 0;
            const periodDue = periodInfo?.netDue || 0;

            return (
              <div
                key={card.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 flex flex-col justify-between gap-4"
              >
                {/* Visual Card Face */}
                <div
                  className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${
                    CARD_GRADIENTS[card.colorTheme]
                  } p-5 text-white min-h-[188px] flex flex-col justify-between shadow-lg`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium tracking-wider uppercase text-white/80">
                        {card.bankName}
                      </div>
                      <div className="mt-0.5 text-lg font-bold tracking-tight">
                        {card.cardLabel}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isShared && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs">
                          <Link2 className="h-3 w-3" />
                          Ortak
                        </span>
                      )}
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                        <CreditCardIcon className="h-4 w-4 text-white" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="h-7 w-10 rounded-md bg-gradient-to-br from-amber-300 to-amber-500/90 border border-amber-200/40" />
                    <div className="font-mono-num text-sm tracking-[0.22em] text-white/85">
                      •••• •••• •••• ••••
                    </div>
                  </div>
                </div>

                {/* Shared Limit Banner */}
                {isShared ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/8 px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 truncate">
                      <Link2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Ortak limit:{' '}
                        <strong>
                          {m.sharedWithCards.map((p) => p.cardLabel).join(', ')}
                        </strong>{' '}
                        ile paylaşılan
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => unlinkCardSharedLimit(card.id)}
                      className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-300 hover:text-rose-500 whitespace-nowrap shrink-0"
                    >
                      <Unlink className="h-3 w-3" />
                      Bağı kaldır
                    </button>
                  </div>
                ) : (
                  creditCards.length > 1 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleOpenLinkModal(card)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-500 transition-colors"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Ortak limit bağla
                      </button>
                    </div>
                  )
                )}

                {/* Limit Metrics */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {isShared ? 'Ortak Limit' : 'Limit'}
                      </div>
                      <div className="mt-0.5 text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                        {formatTRY(limitVal)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Kullanılan</div>
                      <div className="mt-0.5 text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                        {formatTRY(usedVal)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-500 dark:text-slate-400">Kalan</div>
                      <div
                        className={`mt-0.5 text-sm font-bold font-mono-num ${
                          remainingVal < 0 ? 'text-rose-500' : 'text-emerald-500'
                        }`}
                      >
                        {formatTRY(remainingVal)}
                      </div>
                    </div>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      style={{ width: `${usagePct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        remainingVal < 0
                          ? 'bg-rose-500'
                          : usagePct > 80
                          ? 'bg-amber-500'
                          : 'bg-blue-500'
                      }`}
                    />
                  </div>

                  <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 pt-1">
                    <span>
                      Hesap Kesim: <strong className="text-slate-700 dark:text-slate-200">{card.cutoffDay}. gün</strong>
                    </span>
                    <span>
                      Son Ödeme: <strong className="text-slate-700 dark:text-slate-200">{card.dueDay}. gün</strong>
                    </span>
                  </div>

                  {/* Period Debt Box */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedMonth((prev) => addMonths(prev, -1))}
                        aria-label="Önceki dönem borcu"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] text-slate-500 hover:text-emerald-500"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <div className="min-w-0 px-1">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {formatMonthLabel(selectedMonth)} Dönem Borcu
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {periodInfo?.sliceCount || 0} işlem
                          {(periodInfo?.appliedPayment || 0) > 0
                            ? ` · Ödenen: ${formatTRY(periodInfo.appliedPayment)}`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedMonth((prev) => addMonths(prev, 1))}
                        aria-label="Sonraki dönem borcu"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] text-slate-500 hover:text-emerald-500"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div
                      className={`text-base font-bold font-mono-num shrink-0 ${
                        periodDue > 0 ? 'text-rose-500' : 'text-emerald-500'
                      }`}
                    >
                      {formatTRY(periodDue)}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMovementsView('period');
                      setMovementsCard(card);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                  >
                    <Eye className="h-4 w-4" />
                    Hareketler
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(card)}
                    aria-label="Kartı düzenle"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(card)}
                    aria-label="Kartı sil"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/8 text-rose-500 hover:bg-rose-500/15 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Card Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingCard ? 'Kartı Düzenle' : 'Yeni Kredi Kartı'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCard} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Banka Adı
                  </label>
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Örn: KUVEYTTÜRK"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kart Kodu / Etiket
                  </label>
                  <input
                    type="text"
                    required
                    value={cardLabel}
                    onChange={(e) => setCardLabel(e.target.value)}
                    placeholder="Örn: K-3614"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Kart Rengi
                </label>
                <div className="flex flex-wrap gap-2">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setColorTheme(opt.value)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                        colorTheme === opt.value
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span className={`h-3 w-3 rounded-full ${opt.dot}`} />
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Kart Limiti (TL)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  placeholder="650000"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Hesap Kesim Günü (1-31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={cutoffDay}
                    onChange={(e) => setCutoffDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Son Ödeme Günü (1-31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>

              {!editingCard && creditCards.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Ortak Limit (Opsiyonel)
                  </label>
                  <select
                    value={shareWithCardId}
                    onChange={(e) => setShareWithCardId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  >
                    <option value="">Bağımsız limit</option>
                    {creditCards
                      .filter((c) => c.sharedLimitGroupId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.cardLabel} ({c.bankName}) grubuna katıl
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Kaydediliyor...' : editingCard ? 'Güncelle' : 'Kartı Ekle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shared Limit Link Modal */}
      {linkModalCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Ortak Limit Bağla ({linkModalCard.cardLabel})
              </h2>
              <button
                type="button"
                onClick={() => setLinkModalCard(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmLink} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Hangi kart ile ortak limit paylaşılacak?
                </label>
                <select
                  value={linkTargetId}
                  onChange={(e) => setLinkTargetId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {creditCards
                    .filter((c) => c.id !== linkModalCard.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.bankName} — {c.cardLabel} ({formatTRY(c.limit)})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Ortak Limit Tutarı (TL)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={linkSharedLimit}
                  onChange={(e) => setLinkSharedLimit(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setLinkModalCard(null)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white"
                >
                  Bağla
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Card Movements & Payment Modal */}
      {movementsCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {movementsCard.bankName} · {movementsCard.cardLabel} Hareketleri
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
                  Güncel Kullanılan: {formatTRY(cardMetricsMap[movementsCard.id]?.ownUsed || 0)}
                </p>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleExportSingleCardExcel}
                  title="Excel'e Aktar"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11192b] hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportSingleCardPdf}
                  disabled={exportingPdf}
                  title="PDF İndir"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11192b] hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap disabled:opacity-45"
                >
                  <FileText className="h-3.5 w-3.5 text-rose-500" />
                  {exportingPdf ? 'Hazırlanıyor...' : 'PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => setMovementsCard(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Record Card Payment */}
              <form
                onSubmit={handleAddCardPayment}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-4 space-y-3"
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Kart Borcu Ödemesi Ekle
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Ödeme tutarı (TL)"
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={payAccountId}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Hesaptan düşme (Sadece kaydet)</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.type === 'cash' ? 'Kasa' : 'Banka'})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="Açıklama (Opsiyonel)"
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Ödemeyi Kaydet
                  </button>
                </div>
              </form>

              {/* Period Filter & View Tabs inside Hareketler Modal */}
              {(() => {
                const modalPeriod = cardPeriodSummaryMap[movementsCard.id];
                const modalSlices = modalPeriod?.slices || [];
                const modalPeriodDue = modalPeriod?.netDue || 0;

                const periodPayments = movementsData.payments.filter(
                  (p) => p.date.slice(0, 7) === selectedMonth,
                );

                const periodItems = [
                  ...modalSlices.map((sl) => ({
                    kind: 'slice' as const,
                    date: sl.expense.date,
                    slice: sl,
                  })),
                  ...periodPayments.map((p) => ({
                    kind: 'payment' as const,
                    date: p.date,
                    payment: p,
                  })),
                ].sort((a, b) => {
                  const dateCmp = b.date.localeCompare(a.date);
                  if (dateCmp !== 0) return dateCmp;
                  if (a.kind !== b.kind) return a.kind === 'payment' ? -1 : 1;
                  return 0;
                });

                const allItems = [
                  ...movementsData.cardExpenses.map((exp) => ({
                    kind: 'expense' as const,
                    date: exp.date,
                    expense: exp,
                  })),
                  ...movementsData.payments.map((p) => ({
                    kind: 'payment' as const,
                    date: p.date,
                    payment: p,
                  })),
                ].sort((a, b) => {
                  const dateCmp = b.date.localeCompare(a.date);
                  if (dateCmp !== 0) return dateCmp;
                  if (a.kind !== b.kind) return a.kind === 'payment' ? -1 : 1;
                  return 0;
                });

                const renderPaymentRow = (p: (typeof movementsData.payments)[number], keyPrefix: string) => {
                  const paidFromAcc = p.accountId ? accounts.find((a) => a.id === p.accountId) : null;
                  return (
                    <div
                      key={`${keyPrefix}-pay-${p.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 truncate">
                          <span className="truncate">{p.note || 'Kart Borç Ödemesi'}</span>
                          <span className="text-[11px] font-semibold text-emerald-500 shrink-0">
                            · Ödeme
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {formatDateTR(p.date)}
                          {paidFromAcc ? ` · ${paidFromAcc.name}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-bold font-mono-num text-emerald-500">
                          -{formatTRY(p.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteCardPayment(p.id)}
                          className="rounded-lg p-1 text-slate-400 hover:text-rose-500"
                          aria-label="Ödemeyi sil"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                };

                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] px-3.5 py-2.5">
                      <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] p-0.5">
                        <button
                          type="button"
                          onClick={() => setMovementsView('period')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                            movementsView === 'period'
                              ? 'bg-emerald-500 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Dönem ({periodItems.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setMovementsView('all')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                            movementsView === 'all'
                              ? 'bg-emerald-500 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Tümü ({allItems.length})
                        </button>
                      </div>

                      <div className="flex items-center gap-3 ml-auto">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedMonth((prev) => addMonths(prev, -1))}
                            aria-label="Önceki dönem"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] text-slate-600 dark:text-slate-300 hover:text-emerald-500"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[104px] text-center text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {formatMonthLabel(selectedMonth)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedMonth((prev) => addMonths(prev, 1))}
                            aria-label="Sonraki dönem"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] text-slate-600 dark:text-slate-300 hover:text-emerald-500"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="text-right border-l border-slate-200 dark:border-slate-700 pl-3">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Dönem Borcu
                          </div>
                          <div
                            className={`text-xs font-bold font-mono-num ${
                              modalPeriodDue > 0 ? 'text-rose-500' : 'text-emerald-500'
                            }`}
                          >
                            {formatTRY(modalPeriodDue)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {movementsView === 'period' ? (
                      periodItems.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                          {formatMonthLabel(selectedMonth)} dönemine ait kart hareketi bulunmuyor.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {periodItems.map((item) => {
                            if (item.kind === 'payment') {
                              return renderPaymentRow(item.payment, 'period');
                            }
                            const sl = item.slice;
                            const exp = sl.expense;
                            const isRefund = exp.entryType === 'refund';
                            return (
                              <div
                                key={`${exp.id}-sl-${sl.sliceIndex}`}
                                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                                  isRefund
                                    ? 'border-emerald-500/20 bg-emerald-500/5'
                                    : 'border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 truncate">
                                    <span className="truncate">{exp.description}</span>
                                    {isRefund && (
                                      <span className="text-[11px] font-semibold text-sky-500 shrink-0">
                                        · İade
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
                                    {formatDateTR(exp.date)} · {exp.category}
                                    {sl.totalSlices > 1
                                      ? ` · ${sl.sliceIndex}/${sl.totalSlices} ${isRefund ? 'iade' : 'taksit'}`
                                      : isRefund
                                      ? ' · İade'
                                      : ' · Peşin'}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span
                                    className={`font-semibold font-mono-num ${
                                      isRefund ? 'text-emerald-500' : 'text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    {formatTRY(sl.amount)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )
                    ) : (
                      <div>
                        {allItems.length === 0 ? (
                          <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
                            Bu karta ait hareket bulunmuyor.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {allItems.map((item) => {
                              if (item.kind === 'payment') {
                                return renderPaymentRow(item.payment, 'all');
                              }
                              const exp = item.expense;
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
                                  className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                                    isRefund
                                      ? 'border-emerald-500/20 bg-emerald-500/5'
                                      : 'border-slate-200 dark:border-slate-800'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 truncate">
                                      <span className="truncate">{exp.description}</span>
                                      {isRefund && (
                                        <span className="text-[11px] font-semibold text-sky-500 shrink-0">
                                          · İade
                                        </span>
                                      )}
                                      {!isRefund && refundedTotal > 0 && (
                                        <span className="text-[11px] font-medium text-amber-500 shrink-0">
                                          · İade: {formatTRY(refundedTotal)}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                      {formatDateTR(exp.date)} · {exp.category}
                                      {exp.installmentCount > 1
                                        ? ` · ${exp.installmentCount} ${isRefund ? 'dönem iade' : 'taksit'} (${formatMonthLabel(exp.dueMonth)})`
                                        : isRefund
                                        ? ` · Dönem: ${formatMonthLabel(exp.dueMonth)}`
                                        : ''}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <span
                                      className={`font-semibold font-mono-num ${
                                        isRefund ? 'text-emerald-500' : 'text-slate-900 dark:text-slate-100'
                                      }`}
                                    >
                                      {isRefund ? `-${formatTRY(effectiveAmt)}` : formatTRY(effectiveAmt)}
                                    </span>
                                    {!isRefund && (
                                      <button
                                        type="button"
                                        onClick={() => setRefundTarget(exp)}
                                        disabled={remainingRefundable <= 0.01}
                                        title={
                                          remainingRefundable <= 0.01
                                            ? 'Tamamı iade edildi'
                                            : 'İade Et'
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 hover:text-emerald-500 disabled:opacity-35 disabled:pointer-events-none"
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                        İade
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      <RefundExpenseModal
        expense={refundTarget}
        onClose={() => setRefundTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Kredi Kartını Sil"
        description={`${deleteTarget?.bankName} ${deleteTarget?.cardLabel} kartını silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteCreditCard(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
