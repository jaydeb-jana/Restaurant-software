import { ArrowLeft, Ban, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';

export function MaintenanceNoticeScreen({
  message,
  showAdminLink = true,
}: {
  message?: string;
  showAdminLink?: boolean;
}) {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] p-6">
      <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-8 text-center shadow-sm space-y-5">
        <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
          <Wrench className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Temporarily Closed for Maintenance
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {message?.trim() ||
              'Scheduled maintenance in progress. Please check back shortly.'}
          </p>
        </div>
        {showAdminLink && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <Link
              to="/admin"
              className="inline-flex items-center justify-center text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
            >
              Admin Console
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export function ModuleDisabledNoticeScreen({
  moduleName,
  description,
  fullScreen = false,
  backTo,
  backLabel = 'Go Back',
}: {
  moduleName: string;
  description?: string;
  fullScreen?: boolean;
  backTo?: string;
  backLabel?: string;
}) {
  const card = (
    <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-7 text-center shadow-sm space-y-4">
      <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/70 dark:border-red-900/60 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
        <Ban className="w-6 h-6" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {moduleName} Temporarily Disabled
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {description ||
            'This feature has been temporarily turned off by the administrator. Please check back shortly.'}
        </p>
      </div>
      {backTo && (
        <div className="pt-1">
          <Link
            to={backTo}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </Link>
        </div>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] p-6">
        {card}
      </div>
    );
  }

  return <div className="flex items-center justify-center py-14 px-4">{card}</div>;
}
