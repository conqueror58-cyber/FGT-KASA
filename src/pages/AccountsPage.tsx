import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Landmark,
  Pencil,
  Plus,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { Account, AccountType, Transaction } from '../types/finance';
import { formatDateTR, formatTRY, getSignedExpenseAmount, getTodayDateStr } from '../lib/format';
import { ConfirmDialog } from '../components/ConfirmDialog';

type MovementMode = 'income' | 'expense' | 'transfer';

export function AccountsPage() {
  const {
    accounts,
    accountBalances,
    transactions,
    expenses,
    collections,
    cardPayments,
    categories,
    saveAccount,
    deleteAccount,
    saveTransaction,
    transferBetweenAccounts,
    deleteTransaction,
    pushToast,
  } = useFinans();

  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [submitting, setSubmitting] = useState(false);

  // Movement (Bank / Cash / Transfer) modal state
  const [moveOpen, setMoveOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [moveMode, setMoveMode] = useState<MovementMode>('income');
  const [moveAccountId, setMoveAccountId] = useState('');
  const [transferToAccountId, setTransferToAccountId] = useState('');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveDate, setMoveDate] = useState(getTodayDateStr());
  const [moveCategory, setMoveCategory] = useState('Diğer');
  const [moveTitle, setMoveTitle] = useState('');

  const [historyAccount, setHistoryAccount] = useState<Account | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<Transaction | null>(null);

  const cashAccounts = useMemo(() => accounts.filter((a) => a.type === 'cash'), [accounts]);
  const bankAccounts = useMemo(() => accounts.filter((a) => a.type === 'bank'), [accounts]);

  const incomeCategories = useMemo(() => {
    const names = categories.filter((c) => c.type === 'income').map((c) => c.name);
    if (!names.includes('Diğer')) names.push('Diğer');
    return names;
  }, [categories]);

  const expenseCategories = useMemo(() => {
    const names = Array.from(
      new Set(
        categories
          .filter((c) => c.type === 'ledger_expense' || c.type === 'expense')
          .map((c) => c.name),
      ),
    );
    if (!names.includes('Diğer')) names.push('Diğer');
    return names;
  }, [categories]);

  const openAddModal = () => {
    setEditingAccount(null);
    setName('');
    setType('bank');
    setOpeningBalance('0');
    setFormOpen(true);
  };

  const openEditModal = (acc: Account) => {
    setEditingAccount(acc);
    setName(acc.name);
    setType(acc.type);
    setOpeningBalance(String(acc.openingBalance));
    setFormOpen(true);
  };

  const openMovementModal = (preselectedAccount?: Account, mode: MovementMode = 'income') => {
    if (accounts.length === 0) {
      pushToast('Önce en az bir kasa veya banka hesabı eklemelisiniz.', 'error');
      return;
    }
    const primary = preselectedAccount || accounts[0];
    const secondary = accounts.find((a) => a.id !== primary.id) || accounts[0];
    setEditingTx(null);
    setMoveMode(mode);
    setMoveAccountId(primary.id);
    setTransferToAccountId(secondary.id);
    setMoveAmount('');
    setMoveDate(getTodayDateStr());
    setMoveCategory(
      mode === 'income' ? incomeCategories[0] || 'Diğer' : expenseCategories[0] || 'Diğer',
    );
    setMoveTitle('');
    setMoveOpen(true);
  };

  const openEditTxModal = (tx: Transaction) => {
    setEditingTx(tx);
    setMoveMode(tx.type === 'expense' ? 'expense' : 'income');
    setMoveAccountId(tx.accountId || accounts[0]?.id || '');
    setTransferToAccountId('');
    setMoveAmount(String(tx.amount));
    setMoveDate(tx.date);
    setMoveCategory(tx.category || 'Diğer');
    setMoveTitle(tx.title);
    setMoveOpen(true);
  };

  const handleMoveModeChange = (nextMode: MovementMode) => {
    setMoveMode(nextMode);
    if (nextMode === 'income') {
      setMoveCategory(incomeCategories[0] || 'Diğer');
    } else if (nextMode === 'expense') {
      setMoveCategory(expenseCategories[0] || 'Diğer');
    } else if (moveAccountId === transferToAccountId) {
      const other = accounts.find((a) => a.id !== moveAccountId);
      if (other) setTransferToAccountId(other.id);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await saveAccount(
        {
          name: name.trim().toLocaleUpperCase('tr-TR'),
          type,
          openingBalance: Number(openingBalance) || 0,
          currency: 'TRY',
        },
        editingAccount?.id,
      );
      setFormOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(moveAmount);
    if (!amt || amt <= 0) {
      pushToast('Lütfen geçerli bir tutar girin.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      if (moveMode === 'transfer' && !editingTx) {
        if (!moveAccountId || !transferToAccountId || moveAccountId === transferToAccountId) {
          pushToast('Kaynak ve hedef hesap farklı olmalıdır.', 'error');
          return;
        }
        await transferBetweenAccounts({
          fromAccountId: moveAccountId,
          toAccountId: transferToAccountId,
          amount: amt,
          date: moveDate,
          note: moveTitle.trim() || undefined,
        });
        setMoveOpen(false);
        return;
      }

      if (!moveAccountId) {
        pushToast('Lütfen bir hesap seçin.', 'error');
        return;
      }

      const fallbackTitle =
        moveMode === 'income' ? 'Hesap Para Girişi' : 'Hesap Para Çıkışı';

      await saveTransaction(
        {
          type: moveMode === 'expense' ? 'expense' : 'income',
          title: moveTitle.trim() || fallbackTitle,
          category: moveCategory.trim() || 'Diğer',
          amount: amt,
          date: moveDate,
          accountId: moveAccountId,
        },
        editingTx?.id,
      );
      setMoveOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const historyItems = useMemo(() => {
    if (!historyAccount) return [];
    const items: Array<{
      id: string;
      date: string;
      title: string;
      subtitle: string;
      delta: number;
      tx?: Transaction;
    }> = [];

    for (const tx of transactions) {
      if (tx.accountId !== historyAccount.id) continue;
      items.push({
        id: `tx-${tx.id}`,
        date: tx.date,
        title: tx.title,
        subtitle: tx.category === 'Transfer' ? 'Hesap Transferi' : tx.category,
        delta: tx.type === 'income' ? tx.amount : -tx.amount,
        tx,
      });
    }
    for (const col of collections) {
      if (col.accountId !== historyAccount.id) continue;
      const isOutgoing = col.direction === 'payment';
      items.push({
        id: `col-${col.id}`,
        date: col.date,
        title: col.note || (isOutgoing ? 'Kişiye Ödeme' : 'Tahsilat'),
        subtitle: isOutgoing ? 'Kişiye yapılan ödeme' : 'Kişi tahsilatı',
        delta: isOutgoing ? -col.amount : col.amount,
      });
    }
    for (const exp of expenses) {
      if (exp.paymentMethod !== 'cash' || exp.accountId !== historyAccount.id) continue;
      const isRefund = exp.entryType === 'refund';
      items.push({
        id: `exp-${exp.id}`,
        date: exp.date,
        title: exp.description,
        subtitle: `${isRefund ? 'Nakit İade' : 'Nakit Harcama'} · ${exp.category}`,
        delta: -getSignedExpenseAmount(exp),
      });
    }
    for (const cp of cardPayments) {
      if (cp.accountId !== historyAccount.id) continue;
      items.push({
        id: `cp-${cp.id}`,
        date: cp.date,
        title: cp.note || 'Kredi Kartı Ödemesi',
        subtitle: 'Kart borç ödemesi',
        delta: -cp.amount,
      });
    }

    items.sort((a, b) => b.date.localeCompare(a.date));
    return items;
  }, [historyAccount, transactions, collections, expenses, cardPayments]);

  const renderAccountCard = (acc: Account) => {
    const balance = accountBalances[acc.id] ?? acc.openingBalance;
    const isCash = acc.type === 'cash';

    return (
      <div
        key={acc.id}
        onClick={() => setHistoryAccount(acc)}
        className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 cursor-pointer hover:border-emerald-500/40 transition-colors"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
              {isCash ? <Wallet className="h-5 w-5" /> : <Landmark className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {acc.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                Açılış bakiyesi {formatTRY(acc.openingBalance)}
              </div>
            </div>
          </div>

          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => openMovementModal(acc, 'income')}
              title="Hareket Ekle"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700/80 px-2 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:border-emerald-500/50 hover:bg-emerald-500/10 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Hareket
            </button>
            <button
              type="button"
              onClick={() => openEditModal(acc)}
              aria-label="Hesabı düzenle"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(acc)}
              aria-label="Hesabı sil"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Güncel bakiye</div>
          <div
            className={`mt-1 text-xl font-bold font-mono-num ${
              balance < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatTRY(balance)}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Hesaplar
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Kasa ve banka hesaplarınızın bakiyesi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {accounts.length > 0 && (
            <button
              type="button"
              onClick={() => openMovementModal()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="h-4 w-4 text-emerald-500" />
              Hareket Ekle
            </button>
          )}

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Hesap Ekle
          </button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-500">
            <Landmark className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            Henüz kasa veya banka hesabı yok
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Nakit cüzdanınızı ve banka hesaplarınızı ekleyerek net varlığınızı anlık takip edin.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            <Plus className="h-4 w-4" />
            İlk Hesabı Ekle
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              KASA
            </h2>
            {cashAccounts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Kasa hesabı eklenmemiş.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {cashAccounts.map(renderAccountCard)}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              BANKA HESAPLARI
            </h2>
            {bankAccounts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Banka hesabı eklenmemiş.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {bankAccounts.map(renderAccountCard)}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Add / Edit Account Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingAccount ? 'Hesabı Düzenle' : 'Yeni Hesap Ekle'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Hesap Türü
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setType('cash')}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium transition-colors ${
                      type === 'cash'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                    Kasa / Nakit
                  </button>
                  <button
                    type="button"
                    onClick={() => setType('bank')}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium transition-colors ${
                      type === 'bank'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Landmark className="h-4 w-4" />
                    Banka Hesabı
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Hesap Adı
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn: KUVEYTTÜRK veya CEP"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Açılış Bakiyesi (TL)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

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
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition-colors"
                >
                  {submitting ? 'Kaydediliyor...' : editingAccount ? 'Güncelle' : 'Hesap Ekle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Account Movements History Modal */}
      {historyAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {historyAccount.name} Hareketleri
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  Güncel bakiye: {formatTRY(accountBalances[historyAccount.id] ?? historyAccount.openingBalance)}
                </p>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => openMovementModal(historyAccount, 'income')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Hareket Ekle
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryAccount(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-y-auto space-y-2">
              {historyItems.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                  Bu hesaba bağlı işlem hareketi bulunmuyor.
                </p>
              ) : (
                historyItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTR(item.date)} · {item.subtitle}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-bold font-mono-num ${
                          item.delta >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {formatTRY(item.delta, true)}
                      </span>
                      {item.tx && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditTxModal(item.tx!)}
                            aria-label="Hareketi düzenle"
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTxTarget(item.tx!)}
                            aria-label="Hareketi sil"
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Bank or Cash Movement Modal */}
      {moveOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingTx ? 'Hesap Hareketini Düzenle' : 'Banka / Kasa Hareketi Ekle'}
              </h2>
              <button
                type="button"
                onClick={() => setMoveOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMovement} className="mt-4 space-y-4">
              {!editingTx && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Hareket Türü
                  </label>
                  <div
                    className={`grid gap-2 ${
                      accounts.length >= 2 ? 'grid-cols-3' : 'grid-cols-2'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleMoveModeChange('income')}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                        moveMode === 'income'
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <ArrowDownLeft className="h-4 w-4 shrink-0" />
                      Para Girişi
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveModeChange('expense')}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                        moveMode === 'expense'
                          ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <ArrowUpRight className="h-4 w-4 shrink-0" />
                      Para Çıkışı
                    </button>
                    {accounts.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => handleMoveModeChange('transfer')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                          moveMode === 'transfer'
                            ? 'border-blue-500 bg-blue-500/10 text-blue-500'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <ArrowLeftRight className="h-4 w-4 shrink-0" />
                        Transfer
                      </button>
                    )}
                  </div>
                </div>
              )}

              {moveMode === 'transfer' && !editingTx ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Çıkış Hesabı (Kaynak)
                    </label>
                    <select
                      value={moveAccountId}
                      onChange={(e) => setMoveAccountId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          [{a.type === 'cash' ? 'Kasa' : 'Banka'}] {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Giriş Hesabı (Hedef)
                    </label>
                    <select
                      value={transferToAccountId}
                      onChange={(e) => setTransferToAccountId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          [{a.type === 'cash' ? 'Kasa' : 'Banka'}] {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Hesap (Kasa / Banka)
                  </label>
                  <select
                    value={moveAccountId}
                    onChange={(e) => setMoveAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        [{a.type === 'cash' ? 'Kasa' : 'Banka'}] {a.name} (
                        {formatTRY(accountBalances[a.id] ?? a.openingBalance)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Tarih
                  </label>
                  <input
                    type="date"
                    required
                    value={moveDate}
                    onChange={(e) => setMoveDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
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
                    value={moveAmount}
                    onChange={(e) => setMoveAmount(e.target.value)}
                    placeholder="0,00"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {moveMode !== 'transfer' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={moveCategory}
                    onChange={(e) => setMoveCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {(moveMode === 'income' ? incomeCategories : expenseCategories).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Açıklama {moveMode === 'transfer' ? '(Opsiyonel)' : ''}
                </label>
                <input
                  type="text"
                  required={moveMode !== 'transfer'}
                  value={moveTitle}
                  onChange={(e) => setMoveTitle(e.target.value)}
                  placeholder={
                    moveMode === 'transfer'
                      ? 'Örn: ATM nakit çekim, kasadan bankaya'
                      : moveMode === 'income'
                      ? 'Örn: Elden tahsilat, banka havale'
                      : 'Örn: Nakit ödeme, EFT çıkışı'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setMoveOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                >
                  {submitting
                    ? 'Kaydediliyor...'
                    : editingTx
                    ? 'Değişiklikleri Kaydet'
                    : moveMode === 'transfer'
                    ? 'Transferi Kaydet'
                    : 'Hareketi Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hesabı Sil"
        description={`${deleteTarget?.name} hesabını silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteAccount(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTxTarget)}
        title="Hesap Hareketini Sil"
        description={`"${deleteTxTarget?.title}" hareketini silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTxTarget(null)}
        onConfirm={async () => {
          if (deleteTxTarget) {
            await deleteTransaction(deleteTxTarget.id);
            setDeleteTxTarget(null);
          }
        }}
      />
    </div>
  );
}
