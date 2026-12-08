import { cn } from '../../utils/format';

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, children }) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800',
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({ className, children }) {
  return (
    <h3 className={cn('text-base font-semibold text-slate-900 dark:text-slate-100', className)}>
      {children}
    </h3>
  );
}

export function CardContent({ className, children, ...props }) {
  return <div className={cn('p-5', className)} {...props}>{children}</div>;
}

