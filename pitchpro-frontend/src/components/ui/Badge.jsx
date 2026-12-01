import { cn } from '../../utils/format';

const TONE_CLASSES = {
  emerald: 'text-emerald-700 bg-emerald-50 border-emerald-200/70 dark:text-emerald-400 dark:bg-emerald-950/50 dark:border-emerald-800/60',
  rose: 'text-rose-700 bg-rose-50 border-rose-200/70 dark:text-rose-400 dark:bg-rose-950/50 dark:border-rose-800/60',
  amber: 'text-amber-700 bg-amber-50 border-amber-200/70 dark:text-amber-400 dark:bg-amber-950/50 dark:border-amber-800/60',
  slate: 'text-slate-700 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700',
  sky: 'text-sky-700 bg-sky-50 border-sky-200/70 dark:text-sky-400 dark:bg-sky-950/50 dark:border-sky-800/60',
  yellowCard: 'bg-yellow-400 text-yellow-950 border-yellow-500/40',
  redCard: 'bg-red-600 text-white border-red-700/40',
};

export function Badge({ tone = 'slate', className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        TONE_CLASSES[tone] || TONE_CLASSES.slate,
        className
      )}
    >
      {children}
    </span>
  );
}

export function ShirtBadge({ number, isGk = false, size = 'md', className }) {
  const sizes = {
    sm: 'h-7 w-7 text-xs',
    md: 'h-9 w-9 text-sm',
    lg: 'h-11 w-11 text-base',
  };
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-mono font-bold tabular-nums border',
        isGk
          ? 'bg-amber-500 text-slate-950 border-amber-600 dark:bg-amber-400 dark:border-amber-300'
          : 'bg-emerald-600 text-white border-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400',
        sizes[size],
        className
      )}
    >
      {number ?? '—'}
    </span>
  );
}

