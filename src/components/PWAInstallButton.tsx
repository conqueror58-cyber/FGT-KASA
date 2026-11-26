import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  alwaysShowGuide?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  alwaysShowGuide = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="Uygulamayı ana ekrana yükle"
        className={`inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 font-semibold text-white transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Ana Ekrana Ekle</span>
      </button>
    );
  }

  if (!isIOS && !alwaysShowGuide) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        title="Ana ekrana simge ekle"
        className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
        }`}
      >
        <Smartphone className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
        <span>Ana Ekrana Ekle</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-emerald-500" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Ana Ekrana Simge Ekle
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">1.</span>
                  <span>
                    Safari araç çubuğundaki{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                      <Share className="h-3.5 w-3.5" /> Paylaş
                    </span>{' '}
                    düğmesine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">2.</span>
                  <span>
                    Aşağı kaydırıp <strong className="text-slate-900 dark:text-slate-100">Ana Ekrana Ekle</strong> seçeneğine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">3.</span>
                  <span>
                    Sağ üstten <strong className="text-slate-900 dark:text-slate-100">Ekle</strong> dediğinizde FinansTakip simgesi ana ekranınıza yerleşir.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">1.</span>
                  <span>
                    Tarayıcınızın sağ üstündeki <strong className="text-slate-900 dark:text-slate-100">⋮ (Menü)</strong> simgesine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">2.</span>
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100">Ana ekrana ekle</strong> veya{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Uygulamayı yükle</strong> seçeneğine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">3.</span>
                  <span>
                    Onayladığınızda FinansTakip telefonunuzun ana ekranına uygulama simgesi olarak eklenir.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-xl bg-emerald-500 hover:bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              Anladım
            </button>
          </div>
        </div>
      )}
    </>
  );
};
