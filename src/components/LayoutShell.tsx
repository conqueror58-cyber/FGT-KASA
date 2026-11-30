import React, { useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarClock,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CreditCard,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  PieChart,
  Receipt,
  Repeat,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { useTheme } from '../context/ThemeContext';
import { PageId } from '../types/finance';
import { formatDateTR, formatTRY } from '../lib/format';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutGrid },
  { id: 'cards', label: 'Kredi Kartları', icon: CreditCard },
  { id: 'people', label: 'Kişiler', icon: Users },
  { id: 'expenses', label: 'Harcamalar', icon: Receipt },
  { id: 'income-expense', label: 'Gelir / Gider', icon: TrendingUp },
  { id: 'expense-analysis', label: 'Harcama Analizi', icon: PieChart },
  { id: 'accounts', label: 'Hesaplar', icon: Landmark },
  { id: 'installments', label: 'Taksitler', icon: CalendarClock },
  { id: 'recurring', label: 'Sabit Ödemeler', icon: Repeat },
  { id: 'shopping-list', label: 'Alışveriş Listesi', icon: ShoppingCart },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    logout,
    activePage,
    setActivePage,
    creditCards,
    people,
    accounts,
    upcomingPayments,
  } = useFinans();
  const { theme, toggleTheme } = useTheme();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeNav = NAV_ITEMS.find((n) => n.id === activePage) || NAV_ITEMS[0];

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return [];

    const results: Array<{ id: string; title: string; subtitle: string; page: PageId }> = [];

    for (const item of NAV_ITEMS) {
      if (item.label.toLocaleLowerCase('tr-TR').includes(q)) {
        results.push({ id: `nav-${item.id}`, title: item.label, subtitle: 'Sayfa', page: item.id });
      }
    }
    for (const c of creditCards) {
      if (`${c.bankName} ${c.cardLabel}`.toLocaleLowerCase('tr-TR').includes(q)) {
        results.push({
          id: `card-${c.id}`,
          title: c.cardLabel,
          subtitle: `Kredi Kartı · ${c.bankName}`,
          page: 'cards',
        });
      }
    }
    for (const p of people) {
      if (`${p.name} ${p.relation}`.toLocaleLowerCase('tr-TR').includes(q)) {
        results.push({
          id: `person-${p.id}`,
          title: p.name,
          subtitle: `Kişi${p.relation ? ` · ${p.relation}` : ''}`,
          page: 'people',
        });
      }
    }
    for (const a of accounts) {
      if (a.name.toLocaleLowerCase('tr-TR').includes(q)) {
        results.push({
          id: `acc-${a.id}`,
          title: a.name,
          subtitle: a.type === 'cash' ? 'Kasa Hesabı' : 'Banka Hesabı',
          page: 'accounts',
        });
      }
    }

    return results.slice(0, 8);
  }, [searchQuery, creditCards, people, accounts]);

  const urgentCount = upcomingPayments.filter((p) => p.daysLeft <= 10).length;

  const handleSelectPage = (page: PageId) => {
    setActivePage(page);
    setMobileOpen(false);
  };

  const renderSidebarContent = (isMobile = false) => {
    const isCollapsed = isMobile ? false : collapsed;
    return (
      <div className="flex h-full flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 px-4 h-16 border-b border-slate-200 dark:border-slate-800/80">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
              <Wallet className="h-5 w-5" />
            </div>
            {!isCollapsed && (
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                FinansTakip
              </span>
            )}
          </div>

          <nav className="mt-4 px-2.5 space-y-1" aria-label="Ana menü">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPage(item.id)}
                  title={isCollapsed ? item.label : undefined}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800/80 p-3 space-y-1">
          {!isCollapsed && user?.email && (
            <div className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400 truncate" title={user.email}>
              {user.email}
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            title={isCollapsed ? 'Çıkış Yap' : undefined}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors whitespace-nowrap"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span>Çıkış Yap</span>}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-800 dark:hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            {isCollapsed ? (
              <ChevronsRight className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronsLeft className="h-4 w-4 shrink-0" />
            )}
            {!isCollapsed && <span>Menüyü daralt</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#090f1c] transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[244px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 h-full bg-white dark:bg-[#090f1c] border-r border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Menüyü kapat"
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#070b14]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Menüyü aç"
              className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:inline">
                FinansTakip
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 hidden sm:inline shrink-0" />
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Search Box */}
            <div className="relative">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c1322] px-3 py-1.5 w-32 sm:w-56 md:w-64 focus-within:ring-2 focus-within:ring-emerald-500/40">
                <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  placeholder="Sayfa ara..."
                  className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-slate-400 hover:text-slate-200"
                    aria-label="Aramayı temizle"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {searchFocused && searchQuery.trim() && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-1.5 shadow-2xl z-40">
                  {searchResults.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                      Sonuç bulunamadı.
                    </div>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onMouseDown={() => {
                          setActivePage(res.page);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {res.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {res.subtitle}
                          </div>
                        </div>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <PWAInstallButton compact />

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c1322] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Yaklaşan ödemeler"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c1322] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="h-4 w-4" />
                {urgentCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950">
                    {urgentCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-4 shadow-2xl z-40">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Yaklaşan Ödemeler
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {upcomingPayments.length} kayıt
                      </span>
                    </div>
                    <div className="mt-3 space-y-2 max-h-72 overflow-y-auto">
                      {upcomingPayments.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                          Yaklaşan ödeme bulunmuyor.
                        </p>
                      ) : (
                        upcomingPayments.slice(0, 6).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActivePage(item.targetPage);
                              setNotifOpen(false);
                            }}
                            className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800/80 p-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {item.subtitle} · {formatDateTR(item.dueDate)}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                                {item.kind === 'recurring' && item.amount <= 0 ? (
                                  <span className="font-normal text-slate-500 dark:text-slate-400">
                                    Değişken
                                  </span>
                                ) : (
                                  formatTRY(item.amount)
                                )}
                              </div>
                              <div
                                className={`text-[11px] ${
                                  item.daysLeft <= 3
                                    ? 'text-rose-500'
                                    : item.daysLeft <= 10
                                    ? 'text-amber-500'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {item.daysLeft < 0
                                  ? `${Math.abs(item.daysLeft)} gün gecikti`
                                  : item.daysLeft === 0
                                  ? 'Bugün'
                                  : `${item.daysLeft} gün kaldı`}
                              </div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
