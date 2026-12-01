import { cn } from '../../utils/format';

export function Field({ label, error, hint, required, htmlFor, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
        >
          {label}
          {required && <span className="ml-1 text-rose-500">*</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}

const baseControl =
  'w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors ' +
  'border-slate-200 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ' +
  'dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

export function Input({ error, className, ...props }) {
  return (
    <input
      className={cn(
        baseControl,
        error && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/30',
        className
      )}
      {...props}
    />
  );
}

export function Select({ error, className, children, ...props }) {
  return (
    <select
      className={cn(
        baseControl,
        'cursor-pointer',
        error && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/30',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({ error, className, rows = 3, ...props }) {
  return (
    <textarea
      rows={rows}
      className={cn(
        baseControl,
        error && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/30',
        className
      )}
      {...props}
    />
  );
}

