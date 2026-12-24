import { AlertTriangle, RefreshCw, Settings2, X } from 'lucide-react';
import { diagnoseError } from '../lib/errorGuide';

interface ErrorBannerProps {
  error: unknown;
  compact?: boolean;
  onRetry?: () => void;
  onOpenProviders?: () => void;
  onReloadEnv?: () => void;
  onDismiss?: () => void;
}

export function ErrorBanner({
  error,
  compact = false,
  onRetry,
  onOpenProviders,
  onReloadEnv,
  onDismiss,
}: ErrorBannerProps) {
  if (!error) return null;
  const guide = diagnoseError(error);

  return (
    <div
      role="alert"
      className={`rounded-xl border border-red-300/80 dark:border-red-900/70 bg-red-50/90 dark:bg-red-950/35 text-neutral-900 dark:text-neutral-100 ${
        compact ? 'p-3 space-y-2' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-red-900 dark:text-red-200 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{guide.titleEn}</span>
              <span aria-hidden="true" className="text-red-400">·</span>
              <span dir="rtl" className="font-sans">{guide.titleAr}</span>
              <span className="font-mono text-[10px] font-normal text-red-600/80 dark:text-red-400/80">
                {guide.code}
              </span>
            </div>
            <p className="text-xs text-red-800/90 dark:text-red-200/85 leading-relaxed">
              {guide.causeEn}
            </p>
            <p dir="rtl" className="text-xs text-red-800/90 dark:text-red-200/85 leading-relaxed">
              {guide.causeAr}
            </p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-red-700/70 hover:bg-red-200/50 dark:text-red-300 dark:hover:bg-red-900/50 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!compact && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-red-200/80 dark:border-red-900/50">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-red-900 dark:text-red-200">
              How to fix
            </div>
            <ol className="list-decimal list-inside space-y-0.5 text-[11.5px] text-neutral-800 dark:text-neutral-200 leading-relaxed">
              {guide.stepsEn.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
          <div dir="rtl" className="space-y-1 text-right">
            <div className="text-[11px] font-semibold text-red-900 dark:text-red-200">
              طريقة الحل
            </div>
            <ol className="list-decimal list-inside space-y-0.5 text-[11.5px] text-neutral-800 dark:text-neutral-200 leading-relaxed">
              {guide.stepsAr.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {guide.rawMessage && (
        <div className="rounded-lg bg-white/70 dark:bg-neutral-950/70 border border-red-200/70 dark:border-red-900/40 px-2.5 py-1.5 font-mono text-[10.5px] text-neutral-700 dark:text-neutral-300 break-words">
          {guide.rawMessage}
        </div>
      )}

      {(onRetry || onOpenProviders || onReloadEnv) && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-medium hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry / إعادة المحاولة
            </button>
          )}
          {onOpenProviders && (guide.actionKind === 'providers' || compact) && (
            <button
              type="button"
              onClick={onOpenProviders}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-neutral-900 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Open Providers / فتح المزودين
            </button>
          )}
          {onReloadEnv && guide.actionKind === 'providers' && (
            <button
              type="button"
              onClick={onReloadEnv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-white dark:hover:bg-neutral-900"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload .env
            </button>
          )}
        </div>
      )}
    </div>
  );
}
