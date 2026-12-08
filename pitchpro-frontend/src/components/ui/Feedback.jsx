import { getInitials, cn } from '../../utils/format';
import { apiClient } from '../../api/client';

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state-enter flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/40">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </div>
      )}
      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
      {description && (
        <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PlayerAvatar({ src, name, size = 'md', className }) {
  const sizes = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-xs',
    lg: 'h-16 w-16 text-lg',
    xl: 'h-20 w-20 text-xl',
  };
  if (src) {
    return (
      <img
        src={src.startsWith('/uploads/') ? new URL(src, apiClient.defaults.baseURL).href : src}
        alt={name}
        className={cn(
          'shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700',
          sizes[size],
          className
        )}
      />
    );
  }
  return (
    <div
      aria-label={name}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 font-bold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-400',
        sizes[size],
        className
      )}
    >
      {getInitials(name)}
    </div>
  );
}

export function Skeleton({ className }) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800/80', className)}
      aria-hidden="true"
    />
  );
}

