/**
 * Segmented control.
 *
 * Adapted from UI Peak (https://uipeak.io, MIT © Harshil Acharya) and
 * re-tokenised for the Milkey admin theme. UI Peak builds the component on real
 * radio inputs with a CSS-driven marker, so arrow keys, form semantics and
 * screen readers work without JavaScript. Milkey uses the plain CSS marker
 * (no liquid script) to keep the dashboard fast.
 */
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

type Option<T extends string> = {
  value: T
  label: ReactNode
  disabled?: boolean
}

type SegmentedProps<T extends string> = {
  /** Read by screen readers, e.g. "Reporting period". */
  label: string
  /** Shared by the radio inputs; must be unique in the document. */
  name: string
  /** Two to five options. */
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
  /** Fill the container width. */
  block?: boolean
  className?: string
}

export function Segmented<T extends string>({
  label,
  name,
  options,
  value,
  onChange,
  block = false,
  className,
}: SegmentedProps<T>) {
  return (
    <div
      className={cn('ui-seg', className)}
      role="radiogroup"
      aria-label={label}
      data-block={block ? '' : undefined}
    >
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  )
}
