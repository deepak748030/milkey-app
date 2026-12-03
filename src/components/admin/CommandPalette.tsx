import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import { RiArrowDownSLine, RiArrowUpSLine, RiCornerDownLeftLine, RiSearchLine } from '@remixicon/react'
import { cn } from '../../lib/utils'
import { flatNavItems } from './nav-config'

type CommandPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Command palette for admin navigation. It only searches the pages that exist
 * in this dashboard — no invented records, no placeholder results.
 */
export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const results = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return flatNavItems
    const words = term.split(/\s+/)
    return flatNavItems.filter((item) => {
      const haystack = `${item.label} ${item.groupLabel} ${item.keywords ?? ''} ${item.to}`.toLowerCase()
      return words.every((word) => haystack.includes(word))
    })
  }, [query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    // Radix restores focus on close; focus the field once the dialog mounts.
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
    active?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex, results.length])

  const go = (to: string) => {
    onOpenChange(false)
    navigate(to)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (results.length ? (index + 1) % results.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (results.length ? (index - 1 + results.length) % results.length : 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const target = results[activeIndex]
      if (target) go(target.to)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-foreground/25 backdrop-blur-[2px] animate-overlay-in" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[10vh] z-[61] w-[min(38rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-card shadow-pop animate-pop-in focus:outline-none"
        >
          <Dialog.Title className="sr-only">Search admin pages</Dialog.Title>
          <div className="flex items-center gap-2.5 border-b border-line px-4">
            <RiSearchLine className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search pages…"
              aria-label="Search pages"
              role="combobox"
              aria-expanded="true"
              aria-controls="command-list"
              aria-activedescendant={results[activeIndex] ? `command-${activeIndex}` : undefined}
              className="h-12 w-full border-0 bg-transparent p-0 text-[14px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0"
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="kbd shrink-0 cursor-pointer hover:text-foreground"
              aria-label="Close search"
            >
              Esc
            </button>
          </div>

          <div id="command-list" ref={listRef} role="listbox" aria-label="Pages" className="max-h-[min(60vh,26rem)] overflow-y-auto p-2">
            {results.length === 0 ? (
              <p className="px-3 py-8 text-center text-[13px] text-muted-foreground">
                No page matches “{query.trim()}”.
              </p>
            ) : (
              results.map((item, index) => {
                const showGroup = index === 0 || results[index - 1].groupLabel !== item.groupLabel
                const isActive = index === activeIndex
                return (
                  <div key={item.to}>
                    {showGroup ? (
                      <p className="px-2.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
                        {item.groupLabel}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      id={`command-${index}`}
                      data-index={index}
                      role="option"
                      aria-selected={isActive}
                      onMouseMove={() => setActiveIndex(index)}
                      onClick={() => go(item.to)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] transition-colors',
                        isActive ? 'bg-secondary text-secondary-foreground' : 'text-foreground hover:bg-muted'
                      )}
                    >
                      <item.icon className={cn('h-[17px] w-[17px] shrink-0', isActive ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {isActive ? <RiCornerDownLeftLine className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
                    </button>
                  </div>
                )
              })
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-sunken px-4 py-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1"><RiArrowUpSLine className="h-3.5 w-3.5" aria-hidden="true" /><RiArrowDownSLine className="-ml-1 h-3.5 w-3.5" aria-hidden="true" />to move</span>
              <span className="flex items-center gap-1"><RiCornerDownLeftLine className="h-3.5 w-3.5" aria-hidden="true" />to open</span>
            </span>
            <span>{results.length} pages</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
