import React, { useMemo, useState } from 'react';
import { Landmark, Pencil, Plus, Trash2, Wallet, X } from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { Account, AccountType } from '../types/finance';
import { formatDateTR, formatTRY } from '../lib/format';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function AccountsPage() {
  const {
    accounts,
    accountBalances,
    transactions,
    expenses,
    collections,
    cardPayments,
    saveAccount,
    deleteAccount,
  } = useFinans();

  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [submitting, setSubmitting] = useState(false);

  const [historyAccount, setHistoryAccount] = useState<Account | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);

  const cashAccounts = useMemo(() => accounts.filter((a) => a.type === 'cash'), [accounts]);
  const bankAccounts = useMemo(() => accounts.filter((a) => a.type === 'bank'), [accounts]);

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

  const historyItems = useMemo(() => {
    if (!historyAccount) return [];
    const items: Array<{ id: string; date: string; title: string; subtitle: string; delta: number }> = [];

    for (const tx of transactions) {
      if (tx.accountId !== historyAccount.id) continue;
      items.push({
        id: `tx-${tx.id}`,
        date: tx.date,
        title: tx.title,
        subtitle: tx.category,
        delta: tx.type === 'income' ? tx.amount : -tx.amount,
      });
    }
    for (const col of collections) {
      if (col.accountId !== historyAccount.id) continue;
      items.push({
        id: `col-${col.id}`,
        date: col.date,
        title: col.note || 'Tahsilat',
        subtitle: 'Kişi tahsilatı',
        delta: col.amount,
      });
    }
    for (const exp of expenses) {
      if (exp.paymentMethod !== 'cash' || exp.accountId !== historyAccount.id) continue;
      items.push({
        id: `exp-${exp.id}`,
        date: exp.date,
        title: exp.description,
        subtitle: `Nakit Harcama · ${exp.category}`,
        delta: -(exp.pointsUsed ? exp.statementAmount : exp.amount),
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

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Hesap Ekle
        </button>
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

      {/* Account Movements Modal */}
      {historyAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {historyAccount.name} Hareketleri
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  Güncel bakiye: {formatTRY(accountBalances[historyAccount.id] ?? historyAccount.openingBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryAccount(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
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
                    <span
                      className={`font-bold font-mono-num shrink-0 ${
                        item.delta >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {formatTRY(item.delta, true)}
                    </span>
                  </div>
                ))
              )}
            </div>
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
    </div>
  );
}
