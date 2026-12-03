import { cn } from '../../lib/utils'
import { RiArrowRightDownLine, RiArrowRightUpLine } from '@remixicon/react'

type StatCardProps = {
  title: string
  value: any
  icon: React.ElementType
  color?: string
  prefix?: string
  suffix?: string
  trend?: number
  subValue?: string
  isLoading?: boolean
}

/** Compact KPI tile. The `color` prop is accepted for compatibility; the admin
 *  theme keeps one accent so the dashboard stays calm. */
export function StatCard({ title, value, icon: Icon, prefix = '', suffix = '', trend, subValue, isLoading }: StatCardProps) {
  if (isLoading) {
    return (
      <div className="min-w-0 rounded-[14px] border border-line bg-card p-3.5 shadow-hair sm:p-4">
        <div className="skeleton h-3 w-24 rounded" />
        <div className="skeleton mt-3 h-6 w-20 rounded" />
        <div className="skeleton mt-2 h-3 w-28 rounded" />
      </div>
    )
  }

  const display = typeof value === 'number' ? value.toLocaleString('en-IN') : value

  return (
    <div className="min-w-0 rounded-[14px] border border-line bg-card p-3.5 shadow-hair sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12.5px] font-medium text-muted-foreground">{title}</p>
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground/80" aria-hidden="true" />
      </div>
      <p className="mt-1.5 break-words text-[21px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-foreground sm:text-[23px]">
        {prefix}
        {display}
        {suffix}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
        {subValue ? <span>{subValue}</span> : null}
        {trend !== undefined ? (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 font-medium tabular-nums',
              trend >= 0 ? 'text-primary' : 'text-destructive'
            )}
          >
            {trend >= 0 ? (
              <RiArrowRightUpLine className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <RiArrowRightDownLine className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {Math.abs(trend)}%
          </span>
        ) : null}
      </div>
    </div>
  )
}
