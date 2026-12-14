import React, { useMemo, useState } from 'react';
import { Check, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import { useFinans } from '../context/FinansContext';

export function ShoppingListPage() {
  const {
    shoppingItems,
    addShoppingItems,
    toggleShoppingItem,
    deleteShoppingItem,
    clearCheckedShoppingItems,
  } = useFinans();

  const [inputValue, setInputValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || submitting) return;
    setSubmitting(true);
    try {
      await addShoppingItems(inputValue);
      setInputValue('');
    } finally {
      setSubmitting(false);
    }
  };

  const sortedItems = useMemo(() => {
    return [...shoppingItems].sort((a, b) => {
      const checkedDiff = Number(Boolean(a.checked)) - Number(Boolean(b.checked));
      if (checkedDiff !== 0) return checkedDiff;
      return (a.order ?? 0) - (b.order ?? 0);
    });
  }, [shoppingItems]);

  const checkedCount = shoppingItems.filter((item) => item.checked).length;
  const remainingCount = shoppingItems.length - checkedCount;

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Alışveriş Listesi
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 font-mono-num">
            {shoppingItems.length === 0
              ? 'Henüz ürün eklenmedi'
              : `${remainingCount} alınacak · ${checkedCount} tamamlandı · ${shoppingItems.length} toplam`}
          </p>
        </div>

        {checkedCount > 0 && (
          <button
            type="button"
            onClick={clearCheckedShoppingItems}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] hover:border-rose-500/40 hover:text-rose-500 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-4 w-4 text-rose-500" />
            Alınanları Temizle ({checkedCount})
          </button>
        )}
      </div>

      {/* Main Single-Elevation Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] overflow-hidden">
        {/* Comma-Separated Input Form */}
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 border-b border-slate-200 dark:border-slate-800/80"
        >
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Virgülle ayırarak yazın: ekmek, süt, yumurta, peynir..."
            aria-label="Alışveriş listesine virgülle ayırarak ürün ekle"
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={!inputValue.trim() || submitting}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
          >
            <Plus className="h-4 w-4" />
            {submitting ? 'Ekleniyor...' : 'Ekle'}
          </button>
        </form>

        {/* Vertical Checklist */}
        {shoppingItems.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
              <ShoppingCart className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Alışveriş listeniz şu an boş.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Yukarıdaki kutuya ürünleri virgül (,) ile ayırarak yazıp Ekle&apos;ye veya Enter&apos;a basın; her ürün aşağı doğru kutucuklu liste olarak eklensin.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {sortedItems.map((item) => (
              <li
                key={item.id}
                className="group flex items-center justify-between gap-3 px-4 sm:px-5 py-1.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={item.checked}
                  onClick={() => toggleShoppingItem(item.id, !item.checked)}
                  className="flex flex-1 items-center gap-3.5 min-h-[44px] py-2 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-lg"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      item.checked
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#11192b] group-hover:border-emerald-500/70'
                    }`}
                  >
                    {item.checked && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                  </span>
                  <span
                    className={`text-sm sm:text-[15px] leading-snug break-words transition-colors ${
                      item.checked
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-800 dark:text-slate-100 font-medium'
                    }`}
                  >
                    {item.title}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => deleteShoppingItem(item.id)}
                  aria-label={`${item.title} sil`}
                  title="Sil"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
