// File: src/components/TableSkeleton.tsx
import { cn } from '../lib/utils'

interface TableSkeletonProps {
  rows?: number
  columns?: number
  className?: string
}

/** Loading placeholder that mirrors a real table so the layout never jumps. */
export function TableSkeleton({ rows = 5, columns = 5, className }: TableSkeletonProps) {
  return (
    <div className={cn('overflow-hidden rounded-[14px] border border-line bg-card shadow-hair', className)} aria-hidden="true">
      <table className="w-full">
        <thead>
          <tr>
            {Array.from({ length: columns }).map((_, index) => (
              <th key={index} className="px-4 py-2.5">
                <div className="skeleton h-3 w-16 rounded" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, rowIndex) => (
            <tr key={rowIndex}>
              {Array.from({ length: columns }).map((_, columnIndex) => (
                <td key={columnIndex} className="px-4 py-3">
                  <div
                    className="skeleton h-3.5 rounded"
                    style={{ width: `${55 + ((rowIndex * 7 + columnIndex * 11) % 35)}%` }}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
