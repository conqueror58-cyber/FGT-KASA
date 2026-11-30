import React from 'react';
import { Wallet } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { FinansProvider, useFinans } from './context/FinansContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { LayoutShell } from './components/LayoutShell';
import { ToastContainer } from './components/ToastContainer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OverviewPage } from './pages/OverviewPage';
import { CreditCardsPage } from './pages/CreditCardsPage';
import { PeoplePage } from './pages/PeoplePage';
import { ExpensesPage } from './pages/ExpensesPage';
import { IncomeExpensePage } from './pages/IncomeExpensePage';
import { ExpenseAnalysisPage } from './pages/ExpenseAnalysisPage';
import { AccountsPage } from './pages/AccountsPage';
import { InstallmentsPage } from './pages/InstallmentsPage';
import { RecurringPage } from './pages/RecurringPage';
import { ShoppingListPage } from './pages/ShoppingListPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRouter() {
  const { user, authLoading, dataLoading, activePage } = useFinans();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070b14]">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
            <Wallet className="h-6 w-6" />
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">FinansTakip yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const renderPage = () => {
    if (dataLoading) {
      return (
        <div className="space-y-4">
          <div className="h-8 w-48 rounded-xl bg-slate-200 dark:bg-slate-800/70 animate-pulse" />
          <div className="h-14 w-full rounded-2xl bg-slate-200 dark:bg-slate-800/70 animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-32 rounded-2xl bg-slate-200 dark:bg-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        </div>
      );
    }

    switch (activePage) {
      case 'overview':
        return <OverviewPage />;
      case 'cards':
        return <CreditCardsPage />;
      case 'people':
        return <PeoplePage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'income-expense':
        return <IncomeExpensePage />;
      case 'expense-analysis':
        return <ExpenseAnalysisPage />;
      case 'accounts':
        return <AccountsPage />;
      case 'installments':
        return <InstallmentsPage />;
      case 'recurring':
        return <RecurringPage />;
      case 'shopping-list':
        return <ShoppingListPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OverviewPage />;
    }
  };

  return (
    <LayoutShell>
      {renderPage()}
      <ToastContainer />
    </LayoutShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <FinansProvider>
          <AppRouter />
          <OfflineIndicator />
        </FinansProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
