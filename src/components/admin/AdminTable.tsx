import type { ReactNode } from 'react'
import { RiInboxLine } from '@remixicon/react'
import { cn } from '../../lib/utils'
import { Pagination } from '../Pagination'

export function AdminTableShell({
  title,
  subtitle,
  action,
  filters,
  children,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  filters?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <h1 className="text-balance text-foreground">{title}</h1>
          {subtitle ? <p className="mt-1 text-[13px] text-muted-foreground">{subtitle}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      {filters ? <div className="rounded-[14px] border border-line bg-card p-3.5 shadow-hair sm:p-4">{filters}</div> : null}
      {children}
    </div>
  )
}

export function AdminPagination({
  pagination,
  page,
  setPage,
}: {
  pagination: any
  page: number
  setPage: (page: number) => void
}) {
  if (!pagination || pagination.pages <= 1) return null
  return (
    <Pagination
      page={page}
      totalPages={pagination.pages}
      total={pagination.total}
      limit={pagination.limit}
      onPageChange={setPage}
    />
  )
}

/** Kept for existing call sites that render their own empty rows. */
export function EmptyState({ icon: Icon = RiInboxLine, text = 'No data found' }: { icon?: any; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="mb-1 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-sunken text-muted-foreground">
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <p className="text-[13.5px] text-muted-foreground">{text}</p>
    </div>
  )
}

export function SkeletonRow({ columns = 4 }: { columns?: number }) {
  return (
    <tr aria-hidden="true">
      {Array.from({ length: columns }).map((_, index) => (
        <td key={index} className="px-4 py-3">
          <div className={cn('skeleton h-3.5 rounded', index === 0 ? 'w-28' : 'w-20')} />
        </td>
      ))}
    </tr>
  )
}

export function MobileSkeleton() {
  return (
    <div className="rounded-[14px] border border-line bg-card p-4 shadow-hair" aria-hidden="true">
      <div className="flex gap-3">
        <div className="skeleton h-14 w-20 rounded-lg" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-4 w-32 rounded" />
          <div className="skeleton h-3 w-24 rounded" />
        </div>
      </div>
    </div>
  )
}
