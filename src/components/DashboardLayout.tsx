import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  RiArrowDownSLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiCloseLine,
  RiDashboardLine,
  RiDropLine,
  RiMenuLine,
  RiMoonLine,
  RiPlantLine,
  RiSearchLine,
  RiStore2Line,
  RiSunLine,
} from '@remixicon/react'
import { cn } from '../lib/utils'
import milkeyLogo from '../assets/milkey-logo.png'
import { CommandPalette } from './admin/CommandPalette'
import { UserMenu } from './admin/UserMenu'
import { getPageMeta, navGroups } from './admin/nav-config'

const COLLAPSE_KEY = 'admin_sidebar_collapsed'

const bottomNav = [
  { to: '/', icon: RiDashboardLine, label: 'Home' },
  { to: '/farmers', icon: RiPlantLine, label: 'Farmers' },
  { to: '/collection-data', icon: RiDropLine, label: 'Collections' },
  { to: '/selling-entries', icon: RiStore2Line, label: 'Selling' },
]

function BrandMark({ collapsed }: { collapsed: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', collapsed && 'justify-center')}>
      <img
        src={milkeyLogo}
        alt="Milkey"
        className="h-8 w-8 shrink-0 rounded-[9px] object-cover ring-1 ring-line"
      />
      {!collapsed ? (
        <span className="min-w-0">
          <span className="block truncate text-[14.5px] font-semibold leading-tight tracking-[-0.01em] text-foreground">
            Milkey
          </span>
          <span className="block truncate text-[11px] leading-tight text-muted-foreground">
            Dairy operations
          </span>
        </span>
      ) : null}
    </div>
  )
}

function NavItem({
  to,
  label,
  icon: Icon,
  collapsed,
  onNavigate,
}: {
  to: string
  label: string
  icon: React.ElementType
  collapsed: boolean
  onNavigate?: () => void
}) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex min-h-[38px] items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13px] leading-5 transition-colors lg:min-h-0 lg:py-[7px]',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-sidebar-active font-semibold text-sidebar-active-foreground'
            : 'font-medium text-sidebar-foreground/85 hover:bg-sidebar-hover hover:text-sidebar-foreground'
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? (
            <span
              className="absolute bottom-1.5 left-0 top-1.5 w-[2.5px] rounded-full bg-primary"
              aria-hidden="true"
            />
          ) : null}
          <Icon
            className={cn(
              'h-[18px] w-[18px] shrink-0 lg:h-[17px] lg:w-[17px]',
              isActive ? 'text-primary' : 'text-sidebar-muted group-hover:text-sidebar-foreground'
            )}
            aria-hidden="true"
          />
          {!collapsed ? <span className="min-w-0 flex-1 truncate">{label}</span> : null}
        </>
      )}
    </NavLink>
  )
}

function PageFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="skeleton h-6 w-40 rounded" />
      <div className="skeleton h-3.5 w-64 rounded" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="rounded-[14px] border border-line bg-card p-4">
            <div className="skeleton h-3 w-20 rounded" />
            <div className="skeleton mt-3 h-6 w-24 rounded" />
          </div>
        ))}
      </div>
      <div className="skeleton h-64 rounded-[14px]" />
      <span className="sr-only">Loading page…</span>
    </div>
  )
}

function BottomNav({ onMore }: { onMore: () => void }) {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <div className="flex items-stretch">
        {bottomNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              cn(
                'relative flex flex-1 flex-col items-center gap-1 px-1 py-2 text-[10px] font-medium leading-none transition-colors',
                isActive ? 'text-primary' : 'text-muted-foreground'
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'absolute left-1/2 top-0 h-[2px] w-7 -translate-x-1/2 rounded-full transition-opacity',
                    isActive ? 'bg-primary opacity-100' : 'opacity-0'
                  )}
                  aria-hidden="true"
                />
                <item.icon className="h-[20px] w-[20px]" aria-hidden="true" />
                <span className="max-w-full truncate">{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={onMore}
          className="flex flex-1 flex-col items-center gap-1 px-1 py-2 text-[10px] font-medium leading-none text-muted-foreground transition-colors hover:text-foreground"
        >
          <RiMenuLine className="h-[20px] w-[20px]" aria-hidden="true" />
          <span className="max-w-full truncate">More</span>
        </button>
      </div>
    </nav>
  )
}

export function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [isDark, setIsDark] = useState(() => localStorage.getItem('theme') === 'dark')
  const location = useLocation()
  const navigate = useNavigate()
  const pathname = location.pathname
  const pageMeta = useMemo(() => getPageMeta(pathname), [pathname])

  const activeGroupId = useMemo(() => {
    const group = navGroups.find((entry) =>
      entry.items.some((item) => item.to === pathname || (pathname === '/purchase' && item.to === '/collection-data'))
    )
    return group?.id ?? 'overview'
  }, [pathname])

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    overview: true,
    [activeGroupId]: true,
  }))

  useEffect(() => {
    setOpenGroups((current) => ({ ...current, [activeGroupId]: true }))
  }, [activeGroupId])

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0')
  }, [collapsed])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
    localStorage.setItem('theme', isDark ? 'dark' : 'light')
  }, [isDark])

  useEffect(() => {
    if (!mobileOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [mobileOpen])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
      if (event.key === 'Escape') {
        setMobileOpen(false)
        setPaletteOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const toggleGroup = useCallback((id: string) => {
    setOpenGroups((current) => ({ ...current, [id]: !current[id] }))
  }, [])

  const closeMobile = useCallback(() => setMobileOpen(false), [])

  return (
    <div className="admin-ui min-h-screen bg-background text-foreground">
      <a
        href="#admin-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:border focus:border-line focus:bg-card focus:px-3 focus:py-2 focus:text-[13px] focus:font-medium focus:shadow-pop"
      >
        Skip to content
      </a>

      <div className="flex min-h-screen">
        {mobileOpen ? (
          <button
            type="button"
            aria-label="Close navigation"
            onClick={closeMobile}
            className="fixed inset-0 z-40 bg-foreground/30 backdrop-blur-[2px] animate-overlay-in lg:hidden"
          />
        ) : null}

        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex h-full w-[min(280px,86vw)] shrink-0 flex-col border-r border-sidebar-border bg-sidebar',
            'transition-[transform,width] duration-200 ease-spring will-change-transform',
            'lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
            collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]',
            mobileOpen ? 'translate-x-0 visible shadow-pop' : '-translate-x-full invisible lg:visible'
          )}
        >
          <div
            className={cn(
              'flex h-[60px] shrink-0 items-center gap-2 border-b border-sidebar-border',
              collapsed ? 'justify-center px-2' : 'justify-between px-3'
            )}
          >
            <button
              type="button"
              onClick={() => (collapsed ? setCollapsed(false) : navigate('/'))}
              className="min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={collapsed ? 'Expand sidebar' : 'Milkey dashboard home'}
            >
              <BrandMark collapsed={collapsed} />
            </button>
            <div className="flex items-center gap-1">
              {!collapsed ? (
                <button
                  type="button"
                  onClick={() => setCollapsed(true)}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                  className="hidden h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-hover hover:text-foreground lg:flex"
                >
                  <RiArrowLeftSLine className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={closeMobile}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-hover hover:text-foreground lg:hidden"
              >
                <RiCloseLine className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <nav aria-label="Admin sections" className="no-scrollbar flex-1 overscroll-contain overflow-y-auto overflow-x-hidden px-2.5 py-3">
            {navGroups.map((group) => {
              const isGroupActive = group.id === activeGroupId
              const isOpen = collapsed || group.alwaysOpen || openGroups[group.id]
              return (
                <div key={group.id} className="pb-1">
                  {collapsed ? (
                    group.id === 'overview' ? null : (
                      <div className="flex justify-center py-1.5" title={group.label}>
                        <group.icon className="h-3.5 w-3.5 text-sidebar-muted/60" aria-hidden="true" />
                      </div>
                    )
                  ) : group.alwaysOpen ? (
                    <p
                      className={cn(
                        'px-2.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.075em]',
                        isGroupActive ? 'text-foreground' : 'text-sidebar-muted'
                      )}
                    >
                      {group.label}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={isOpen}
                      aria-controls={`nav-group-${group.id}`}
                      className={cn(
                        'flex w-full items-center gap-1 rounded-md px-2.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.075em] transition-colors hover:text-foreground',
                        isGroupActive ? 'text-foreground' : 'text-sidebar-muted'
                      )}
                    >
                      <span className="flex-1 text-left">{group.label}</span>
                      <RiArrowDownSLine
                        className={cn('h-3.5 w-3.5 text-sidebar-muted transition-transform duration-150', !isOpen && '-rotate-90')}
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  {isOpen ? (
                    <div id={`nav-group-${group.id}`} className="space-y-0.5">
                      {group.items.map((item) => (
                        <NavItem
                          key={item.to}
                          to={item.to}
                          label={item.label}
                          icon={item.icon}
                          collapsed={collapsed}
                          onNavigate={closeMobile}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </nav>

          <div className="shrink-0 border-t border-sidebar-border p-2">
            {collapsed ? (
              <div className="flex flex-col items-center gap-1 py-0.5">
                <UserMenu placement="up" iconOnly />
                <button
                  type="button"
                  onClick={() => setCollapsed(false)}
                  aria-label="Expand sidebar"
                  title="Expand sidebar"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-hover hover:text-foreground"
                >
                  <RiArrowRightSLine className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <UserMenu placement="up" />
            )}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
          <header className="sticky top-0 z-30 shrink-0 border-b border-line bg-card/90 backdrop-blur-md">
            <div className="mx-auto flex h-[60px] w-full max-w-[1480px] items-center gap-2 px-3 sm:px-5 lg:px-8">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
              >
                <RiMenuLine className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="flex min-w-0 flex-1 items-center gap-2">
                <div className="hidden min-w-0 items-center gap-1.5 text-[12.5px] lg:flex">
                  {pageMeta.group ? (
                    <>
                      <span className="truncate text-muted-foreground">{pageMeta.group}</span>
                      <span className="text-line-strong" aria-hidden="true">/</span>
                    </>
                  ) : null}
                  <span className="truncate font-semibold text-foreground">{pageMeta.title}</span>
                </div>
                <div className="flex min-w-0 items-center gap-2 lg:hidden">
                  <img src={milkeyLogo} alt="" className="h-6 w-6 rounded-md object-cover ring-1 ring-line" />
                  <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-foreground">
                    {pageMeta.title}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="hidden h-9 w-[248px] items-center gap-2 rounded-lg border border-line bg-surface-sunken px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:border-line-strong hover:bg-card hover:text-foreground md:flex xl:w-[300px]"
                aria-label="Search pages (Command or Control K)"
              >
                <RiSearchLine className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate text-left">Search pages…</span>
                <span className="flex items-center gap-0.5">
                  <kbd className="kbd">⌘</kbd>
                  <kbd className="kbd">K</kbd>
                </span>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Search pages"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
                >
                  <RiSearchLine className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsDark((value) => !value)}
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  title={isDark ? 'Light theme' : 'Dark theme'}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {isDark ? <RiSunLine className="h-[18px] w-[18px]" aria-hidden="true" /> : <RiMoonLine className="h-[18px] w-[18px]" aria-hidden="true" />}
                </button>
                <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
                <UserMenu placement="down" iconOnly />
              </div>
            </div>
          </header>

          <main id="admin-content" className="flex-1 overflow-y-auto bg-background">
            <div className="mx-auto w-full max-w-[1480px] px-[6px] pb-24 pt-4 sm:px-5 sm:py-6 lg:px-8 lg:pb-12 lg:pt-7">
              <div key={pathname} className="page-enter">
                <Suspense fallback={<PageFallback />}>
                  <Outlet />
                </Suspense>
              </div>
            </div>
          </main>

          <BottomNav onMore={() => setMobileOpen(true)} />
        </div>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  )
}
