// File: src/components/Pagination.tsx — shared admin pager (white & green)
import { RiArrowLeftSLine, RiArrowRightSLine, RiArrowLeftDoubleLine, RiArrowRightDoubleLine } from '@remixicon/react'
import { cn } from '../lib/utils'

interface PaginationProps {
  page: number
  totalPages: number
  total?: number
  limit?: number
  onPageChange: (page: number) => void
  className?: string
}

const controlClass =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground disabled:pointer-events-none disabled:opacity-40'

export function Pagination({ page, totalPages, total, limit, onPageChange, className }: PaginationProps) {
  if (totalPages <= 1) return null

  const pages: (number | string)[] = []
  if (totalPages <= 5) for (let index = 1; index <= totalPages; index += 1) pages.push(index)
  else if (page <= 3) pages.push(1, 2, 3, 4, 'end-gap', totalPages)
  else if (page >= totalPages - 2) pages.push(1, 'start-gap', totalPages - 3, totalPages - 2, totalPages - 1, totalPages)
  else pages.push(1, 'start-gap', page - 1, page, page + 1, 'end-gap', totalPages)

  const showInfo = total !== undefined && limit !== undefined
  const from = total === 0 ? 0 : (page - 1) * (limit || 0) + 1
  const to = Math.min(page * (limit || 0), total || 0)

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex flex-col items-center justify-between gap-2.5 sm:flex-row', className)}
    >
      <p className="text-[12px] tabular-nums text-muted-foreground">
        {!showInfo
          ? `Page ${page} of ${totalPages}`
          : total === 0
            ? 'No results'
            : `Showing ${from.toLocaleString('en-IN')}–${to.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`}
      </p>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onPageChange(1)} disabled={page <= 1} className={cn(controlClass, 'hidden sm:inline-flex')} aria-label="First page">
          <RiArrowLeftDoubleLine className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1} className={controlClass} aria-label="Previous page">
          <RiArrowLeftSLine className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="mx-0.5 flex items-center gap-0.5">
          {pages.map((entry, index) =>
            typeof entry === 'number' ? (
              <button
                key={entry}
                type="button"
                onClick={() => onPageChange(entry)}
                aria-current={page === entry ? 'page' : undefined}
                className={cn(
                  'h-8 min-w-8 rounded-lg px-2 text-[12.5px] font-medium tabular-nums transition-colors',
                  page === entry
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {entry}
              </button>
            ) : (
              <span key={`${entry}-${index}`} className="px-1 text-[12px] text-muted-foreground" aria-hidden="true">
                …
              </span>
            )
          )}
        </div>
        <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages} className={controlClass} aria-label="Next page">
          <RiArrowRightSLine className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onPageChange(totalPages)} disabled={page >= totalPages} className={cn(controlClass, 'hidden sm:inline-flex')} aria-label="Last page">
          <RiArrowRightDoubleLine className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
