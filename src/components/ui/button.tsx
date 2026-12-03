/**
 * Button.
 *
 * API modelled on BoardUI (https://boardui.com, MIT) — variants, sizes,
 * leadingIcon/trailingIcon/iconOnly props, Remix Icon components — rebuilt with
 * Tailwind 3 + React 18 so it fits this codebase without a framework upgrade.
 */
import * as React from 'react'
import { cn } from '../../lib/utils'

type IconComponent = React.ElementType<{ className?: string; size?: number | string }>

const variants = {
  primary: 'bg-primary text-primary-foreground shadow-hair hover:bg-primary/90 active:bg-primary/95',
  secondary:
    'border border-line bg-card text-foreground shadow-hair hover:bg-muted hover:border-line-strong',
  outline:
    'border border-line bg-transparent text-foreground hover:bg-muted hover:border-line-strong',
  ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
  danger: 'bg-destructive text-destructive-foreground shadow-hair hover:bg-destructive/90',
  // Names kept from the previous API so older call sites keep working.
  default: 'bg-primary text-primary-foreground shadow-hair hover:bg-primary/90',
  destructive: 'bg-destructive text-destructive-foreground shadow-hair hover:bg-destructive/90',
} as const

const sizes = {
  xs: 'h-7 gap-1.5 rounded-md px-2 text-xs',
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-[13px]',
  medium: 'h-9 gap-2 rounded-lg px-3.5 text-[13.5px]',
  lg: 'h-10 gap-2 rounded-[10px] px-4 text-sm',
  icon: 'h-9 w-9 rounded-lg',
  // Legacy aliases.
  default: 'h-9 gap-2 rounded-lg px-3.5 text-[13.5px]',
} as const

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  leadingIcon?: IconComponent
  trailingIcon?: IconComponent
  iconOnly?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'medium',
      leadingIcon: Leading,
      trailingIcon: Trailing,
      iconOnly = false,
      children,
      type = 'button',
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        sizes[size],
        iconOnly && 'px-0',
        className
      )}
      {...props}
    >
      {Leading ? <Leading className="h-4 w-4 shrink-0" size={16} /> : null}
      {children}
      {Trailing ? <Trailing className="h-4 w-4 shrink-0" size={16} /> : null}
    </button>
  )
)
Button.displayName = 'Button'
