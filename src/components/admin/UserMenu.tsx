import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  RiArrowDownSLine,
  RiLogoutBoxRLine,
  RiNotification3Line,
  RiSettings3Line,
  RiUserLine,
} from '@remixicon/react'
import { cn } from '../../lib/utils'
import { useAuth } from '../../context/AuthContext'

type UserMenuProps = {
  /** Which way the panel opens relative to the trigger. */
  placement?: 'up' | 'down'
  /** Avatar only, used in the sidebar rail. */
  iconOnly?: boolean
  className?: string
}

export function UserMenu({ placement = 'down', iconOnly = false, className }: UserMenuProps) {
  const { admin, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const go = (to: string) => {
    setOpen(false)
    navigate(to)
  }

  const name = admin?.name || 'Admin'
  const initial = name.charAt(0).toUpperCase()
  const role = admin?.role || 'Super Admin'
  const email = admin?.email || ''

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={iconOnly ? `Account menu for ${name}` : undefined}
        className={cn(
          'flex items-center gap-2 rounded-lg transition-colors',
          iconOnly
            ? 'p-0.5 hover:bg-sidebar-hover'
            : 'w-full gap-2.5 border border-transparent px-1.5 py-1.5 text-left hover:border-line hover:bg-muted'
        )}
      >
        {admin?.avatar ? (
          <img src={admin.avatar} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-line" />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[13px] font-semibold text-primary ring-1 ring-primary/15">
            {initial}
          </span>
        )}
        {!iconOnly ? (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold leading-4 text-foreground">{name}</span>
              <span className="block truncate text-[11px] leading-4 text-muted-foreground">{role}</span>
            </span>
            <RiArrowDownSLine className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
          </>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Account"
          className={cn(
            'absolute z-50 w-[236px] overflow-hidden rounded-xl border border-line bg-card p-1.5 shadow-pop animate-pop-in',
            placement === 'up' ? 'bottom-full left-0 mb-2 origin-bottom' : 'right-0 top-full mt-2 origin-top'
          )}
        >
          <div className="px-2.5 pb-2 pt-1.5">
            <p className="truncate text-[13px] font-semibold text-foreground">{name}</p>
            {email ? <p className="truncate text-[11.5px] text-muted-foreground">{email}</p> : null}
            <p className="mt-1 inline-flex rounded border border-line px-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
              {role}
            </p>
          </div>
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => go('/settings')}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-foreground transition-colors hover:bg-muted"
          >
            <RiSettings3Line className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Account settings
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => go('/notifications')}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-foreground transition-colors hover:bg-muted"
          >
            <RiNotification3Line className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Notifications
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => go('/users')}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-foreground transition-colors hover:bg-muted"
          >
            <RiUserLine className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Manage users
          </button>
          <div className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              logout()
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10"
          >
            <RiLogoutBoxRLine className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  )
}
