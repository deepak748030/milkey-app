import { cn } from "../../lib/utils"

export function PageHeader({ overline, title, description, icon: Icon, actions }: { overline?: string; title: string; description?: string; icon?: any; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {overline && <div className="text-xs font-medium text-primary">{overline}</div>}
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-3 mt-2">
          {Icon && <span className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0"><Icon className="w-4 h-4" /></span>}
          <span className="truncate">{title}</span>
        </h1>
        {description && <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
    </div>
  )
}

export function FilterCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border bg-card p-4", className)}>{children}</div>
}

export function TableCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border bg-card overflow-hidden", className)}>{children}</div>
}

export function MobileCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border bg-card p-4", className)}>{children}</div>
}

export function StatGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{children}</div>
}
