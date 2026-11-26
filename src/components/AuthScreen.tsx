import React, { useState } from 'react';
import { Wallet, ShieldCheck, ArrowRight, Sun, Moon } from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import { useTheme } from '../context/ThemeContext';
import { PWAInstallButton } from './PWAInstallButton';

export function AuthScreen() {
  const { signInWithGoogle } = useFinans();
  const { theme, toggleTheme } = useTheme();
  const [signingIn, setSigningIn] = useState(false);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100">
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
            <Wallet className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            FinansTakip
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Tema değiştir"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-8 shadow-xl">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
            <Wallet className="h-6 w-6" />
          </div>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Kişisel finans kontrol merkezinize giriş yapın
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Kredi kartı limitleri, kişi bazlı harcama ve tahsilatlar, taksit planları ve gelir-gider dengeniz bulut hesabınızda güvenle saklanır.
          </p>

          <button
            type="button"
            onClick={handleLogin}
            disabled={signingIn}
            className="mt-7 w-full flex items-center justify-center gap-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <span>{signingIn ? 'Bağlanılıyor...' : 'Google ile Giriş Yap'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800/80 flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>Verileriniz yalnızca sizin hesabınız için şifreli olarak izole edilir.</span>
          </div>
        </div>
      </main>
    </div>
  );
}
