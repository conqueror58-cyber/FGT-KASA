import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Database,
  FileJson,
  FileSpreadsheet,
  Plus,
  Receipt,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { Category, CategoryType } from '../types/finance';
import { BackupBundle, exportFullBackup, parseFullBackup } from '../lib/excel';
import { exportJsonBackup, parseJsonBackup } from '../lib/jsonBackup';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';

const CATEGORY_COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#f97316',
  '#64748b',
];

export function SettingsPage() {
  const {
    accounts,
    creditCards,
    people,
    expenses,
    transactions,
    collections,
    cardPayments,
    installments,
    categories,
    shoppingItems,
    recurringItems,
    budgetSettings,
    saveCategory,
    deleteCategory,
    loadStarterCategories,
    restoreBackupBundle,
    pushToast,
  } = useFinans();
  const { isInstalled } = usePWAInstall();

  const [activeTab, setActiveTab] = useState<CategoryType>('expense');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catColor, setCatColor] = useState('#3b82f6');
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupBundle | null>(null);
  const [restoring, setRestoring] = useState(false);

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.type === activeTab),
    [categories, activeTab],
  );

  const openAddModal = () => {
    setEditingCat(null);
    setCatName('');
    setCatColor('#3b82f6');
    setModalOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatColor(cat.color);
    setModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSubmitting(true);
    try {
      await saveCategory(
        {
          name: catName.trim(),
          type: editingCat ? editingCat.type : activeTab,
          color: catColor,
        },
        editingCat?.id,
      );
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadBackup = () => {
    exportFullBackup({
      accounts,
      creditCards,
      people,
      expenses,
      transactions,
      collections,
      cardPayments,
      installments,
      categories,
    });
    pushToast('Excel yedek dosyası indirildi.');
  };

  const handleDownloadJsonBackup = () => {
    exportJsonBackup({
      accounts,
      creditCards,
      people,
      expenses,
      transactions,
      collections,
      cardPayments,
      installments,
      categories,
      shoppingItems,
      recurringItems,
      budgetSettings,
    });
    pushToast('JSON yedek dosyası indirildi.');
  };

  const handlePickBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isJson =
      file.name.toLocaleLowerCase('tr-TR').endsWith('.json') ||
      file.type === 'application/json';
    try {
      const parsed = isJson ? await parseJsonBackup(file) : await parseFullBackup(file);
      const totalCount =
        parsed.accounts.length +
        parsed.creditCards.length +
        parsed.people.length +
        parsed.expenses.length +
        parsed.transactions.length +
        parsed.collections.length +
        parsed.cardPayments.length +
        parsed.installments.length +
        parsed.categories.length +
        (parsed.shoppingItems?.length || 0) +
        (parsed.recurringItems?.length || 0);

      if (totalCount === 0 && !parsed.budgetSettings) {
        pushToast('Seçilen yedek dosyasında geri yüklenecek kayıt bulunamadı.', 'error');
        return;
      }
      setPendingRestore(parsed);
    } catch {
      pushToast(
        'Yedek dosyası okunamadı. Geçerli bir FinansTakip .json veya .xlsx yedeği seçin.',
        'error',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Ayarlar
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Harcama, gelir ve gider kategorilerinizi yönetin
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Kategori Ekle
        </button>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-2">
          {[
            { id: 'expense', label: 'Harcama Kategorileri', icon: Receipt },
            { id: 'income', label: 'Gelir Kategorileri', icon: ArrowDownLeft },
            { id: 'ledger_expense', label: 'Gider Kategorileri', icon: ArrowUpRight },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as CategoryType)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'border-blue-500/40 bg-blue-500/12 text-blue-600 dark:text-blue-400'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {categories.length === 0 && (
          <button
            type="button"
            onClick={loadStarterCategories}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-500 hover:bg-emerald-500/20 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Varsayılan Kategorileri Yükle
          </button>
        )}
      </div>

      {/* Category Grid */}
      {visibleCategories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Bu sekmede henüz kategori tanımlanmamış.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Kategori Ekle
            </button>
            {categories.length === 0 && (
              <button
                type="button"
                onClick={loadStarterCategories}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Varsayılan Kategorileri Yükle
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {visibleCategories.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] px-4 py-3.5"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  style={{ backgroundColor: `${cat.color}20` }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                >
                  <span
                    style={{ backgroundColor: cat.color }}
                    className="h-3.5 w-3.5 rounded-full"
                  />
                </div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {cat.name}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(cat)}
                  aria-label="Kategoriyi düzenle"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <Settings className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(cat)}
                  aria-label="Kategoriyi sil"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Backup & Restore Card (Image 9) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 text-blue-500">
            <Database className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Yedekleme ve Geri Yükleme
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-2xl">
              Verileriniz bulutta güvenle saklanır. Ekstra güvence için tüm verilerinizi tek bir JSON veya Excel dosyasına yedekleyebilir, daha sonra aynı veya başka bir hesaba geri yükleyebilirsiniz.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleDownloadJsonBackup}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap"
          >
            <FileJson className="h-4 w-4" />
            JSON Yedek İndir
          </button>

          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel Yedek İndir
          </button>

          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] hover:bg-slate-100 dark:hover:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Yedekten Geri Yükle (JSON / Excel)
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,.xlsx,.xls,application/json"
            onChange={handlePickBackupFile}
            className="hidden"
          />
        </div>
      </div>

      {/* Mobile App / PWA Install Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
            <Smartphone className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Mobil Uygulama (Ana Ekrana Ekle)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-2xl">
              FinansTakip&apos;i telefonunuza veya bilgisayarınıza uygulama simgesi olarak ekleyip tarayıcı çubuğu olmadan tam ekran kullanabilirsiniz.
            </p>
          </div>
        </div>

        <div className="pt-1">
          {isInstalled ? (
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              FinansTakip cihazınıza uygulama olarak yüklü.
            </p>
          ) : (
            <PWAInstallButton alwaysShowGuide />
          )}
        </div>
      </div>

      {/* Add / Edit Category Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingCat ? 'Kategoriyi Düzenle' : 'Yeni Kategori Ekle'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Kategori Adı
                </label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Örn: Teknoloji"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Renk
                </label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setCatColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`h-8 w-8 rounded-xl transition-transform ${
                        catColor === hex ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : ''
                      }`}
                      aria-label={`Renk ${hex}`}
                    />
                  ))}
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
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2 text-sm font-semibold text-white"
                >
                  {submitting ? 'Kaydediliyor...' : editingCat ? 'Güncelle' : 'Ekle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restore Confirmation Modal */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Yedekten Geri Yükle
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Yedek dosyasında {pendingRestore.expenses.length} harcama,{' '}
              {pendingRestore.transactions.length} gelir/gider, {pendingRestore.creditCards.length}{' '}
              kart, {pendingRestore.people.length} kişi, {pendingRestore.accounts.length} hesap
              {pendingRestore.shoppingItems
                ? `, ${pendingRestore.shoppingItems.length} alışveriş ürünü`
                : ''}
              {pendingRestore.recurringItems
                ? `, ${pendingRestore.recurringItems.length} sabit ödeme`
                : ''}{' '}
              ve {pendingRestore.installments.length} taksit bulundu.
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                disabled={restoring}
                onClick={async () => {
                  setRestoring(true);
                  try {
                    await restoreBackupBundle(pendingRestore, false);
                    setPendingRestore(null);
                  } finally {
                    setRestoring(false);
                  }
                }}
                className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-600 py-2.5 text-sm font-semibold text-white"
              >
                {restoring ? 'Yükleniyor...' : 'Mevcut Verilerin Üzerine Ekle / Birleştir'}
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={async () => {
                  setRestoring(true);
                  try {
                    await restoreBackupBundle(pendingRestore, true);
                    setPendingRestore(null);
                  } finally {
                    setRestoring(false);
                  }
                }}
                className="w-full rounded-xl bg-rose-600 hover:bg-rose-700 py-2.5 text-sm font-semibold text-white"
              >
                Mevcut Verileri Sil ve Yedekten Sıfırdan Kur
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
              >
                İptal
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Kategoriyi Sil"
        description={`"${deleteTarget?.name}" kategorisini silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteCategory(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
