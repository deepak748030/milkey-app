import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

/** Shared page header: one title rhythm, one action cluster, everywhere. */
export function PageHeader({
  overline,
  title,
  description,
  icon: Icon,
  actions,
}: {
  overline?: string
  title: string
  description?: string
  icon?: React.ElementType
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {overline ? (
          <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{overline}</p>
        ) : null}
        <div className={cn('flex min-w-0 items-center gap-2.5', overline && 'mt-1')}>
          {Icon ? (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-line bg-card text-primary">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          ) : null}
          <h1 className="min-w-0 text-balance text-foreground">{title}</h1>
        </div>
        {description ? (
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

/** Filter / search surface above a table. */
export function FilterCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-[14px] border border-line bg-card p-3.5 shadow-hair sm:p-4', className)}>{children}</div>
  )
}

/** Borderless card wrapper for a table that already has its own row dividers. */
export function TableCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-[14px] border border-line bg-card shadow-hair', className)}>
      {children}
    </div>
  )
}

export function MobileCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-[14px] border border-line bg-card p-3.5 shadow-hair sm:p-4', className)}>{children}</div>
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
}

/** Neutral empty state used by list and table surfaces. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ElementType
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 px-6 py-12 text-center', className)}>
      {Icon ? (
        <span className="mb-1 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-sunken text-muted-foreground">
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
      ) : null}
      <p className="text-[13.5px] font-medium text-foreground">{title}</p>
      {description ? <p className="max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

/** Section label used inside long forms and settings pages. */
export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-foreground">{children}</h2>
      {hint ? <span className="text-[11.5px] text-muted-foreground">{hint}</span> : null}
    </div>
  )
}
