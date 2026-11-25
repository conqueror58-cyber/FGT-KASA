import React, { useMemo, useState } from 'react';
import {
  CreditCard as CreditCardIcon,
  Eye,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { CardColorTheme, CreditCard } from '../types/finance';
import { formatDateTR, formatTRY, getTodayDateStr } from '../lib/format';
import { ConfirmDialog } from '../components/ConfirmDialog';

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
    saveCreditCard,
    deleteCreditCard,
    linkCardsSharedLimit,
    unlinkCardSharedLimit,
    saveCardPayment,
    deleteCardPayment,
    toggleExpensePaid,
  } = useFinans();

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

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Kart Ekle
        </button>
      </div>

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
            const isShared = m && m.sharedWithCards.length > 0;
            const usedVal = isShared ? m.groupUsed : m?.ownUsed || 0;
            const limitVal = m?.effectiveLimit || card.limit;
            const remainingVal = m ? m.remainingLimit : card.limit;
            const usagePct = limitVal > 0 ? Math.min(100, Math.max(0, (usedVal / limitVal) * 100)) : 0;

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
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMovementsCard(card)}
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
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {movementsCard.bankName} · {movementsCard.cardLabel} Hareketleri
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
                  Güncel Kullanılan: {formatTRY(cardMetricsMap[movementsCard.id]?.ownUsed || 0)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovementsCard(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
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

              {/* Payments List */}
              {movementsData.payments.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                    Yapılan Kart Ödemeleri
                  </h3>
                  <div className="space-y-2">
                    {movementsData.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5 text-sm"
                      >
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {p.note || 'Kart Ödemesi'}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDateTR(p.date)}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold font-mono-num text-emerald-500">
                            -{formatTRY(p.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteCardPayment(p.id)}
                            className="text-slate-400 hover:text-rose-500"
                            aria-label="Ödemeyi sil"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Expenses List */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Kart Harcamaları ({movementsData.cardExpenses.length})
                </h3>
                {movementsData.cardExpenses.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
                    Bu karta ait harcama bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {movementsData.cardExpenses.map((exp) => (
                      <div
                        key={exp.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {exp.description}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDateTR(exp.date)} · {exp.category}
                            {exp.installmentCount > 1 ? ` · ${exp.installmentCount} taksit` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                            {formatTRY(exp.pointsUsed ? exp.statementAmount : exp.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleExpensePaid(exp.id, !exp.isPaid)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors ${
                              exp.isPaid
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                                : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                            }`}
                          >
                            {exp.isPaid ? 'Ödendi' : 'Ödenmedi'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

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
