import * as React from 'react'
import { cn } from '../../lib/utils'

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive' | 'info'

const styles: Record<BadgeVariant, string> = {
  default: 'border border-primary/20 bg-primary/10 text-primary',
  secondary: 'border border-line bg-muted text-muted-foreground',
  outline: 'border border-line bg-card text-foreground',
  success: 'border border-emerald-600/20 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  warning: 'border border-amber-500/25 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  destructive: 'border border-destructive/20 bg-destructive/10 text-destructive',
  info: 'border border-sky-500/20 bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
}

const dotStyles: Record<BadgeVariant, string> = {
  default: 'bg-primary',
  secondary: 'bg-muted-foreground',
  outline: 'bg-muted-foreground',
  success: 'bg-emerald-600 dark:bg-emerald-400',
  warning: 'bg-amber-500',
  destructive: 'bg-destructive',
  info: 'bg-sky-500',
}

export function Badge({
  className,
  variant = 'default',
  dot = false,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: BadgeVariant; dot?: boolean }) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium leading-5 tabular-nums',
        styles[variant],
        className
      )}
      {...props}
    >
      {dot ? <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotStyles[variant])} aria-hidden="true" /> : null}
      {children}
    </div>
  )
}
