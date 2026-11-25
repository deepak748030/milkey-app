// Visual polish guided by Unslop, created by Damir Sokolovsky (CC BY 4.0).
import { useState, useEffect } from 'react'
import { RefreshCw, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { getDashboardAnalytics } from '../lib/api'
import { cn } from '../lib/utils'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, Legend } from 'recharts'

type FilterType = 'today' | 'weekly' | 'monthly' | 'yearly'

function SkeletonCard() {
  return <div className="rounded-xl border bg-card p-5"><div className="h-3 w-24 skeleton rounded" /><div className="h-8 w-20 skeleton rounded mt-4" /><div className="h-3 w-32 skeleton rounded mt-3" /></div>
}
function ChartSkeleton() {
  return <Card className="shadow-none"><CardHeader><div className="h-4 w-32 skeleton rounded" /><div className="h-3 w-48 skeleton rounded mt-2" /></CardHeader><CardContent><div className="h-[280px] skeleton rounded-lg" /></CardContent></Card>
}

export function DashboardPage() {
  const [analytics, setAnalytics] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<FilterType>('monthly')

  useEffect(() => { fetchAnalytics() }, [filter])
  const fetchAnalytics = async () => {
    setIsLoading(true); setError('')
    try { const r = await getDashboardAnalytics(filter); if (r.success) setAnalytics(r.response) }
    catch (e: any) { setError(e.response?.data?.message || 'Failed to fetch analytics') }
    finally { setIsLoading(false) }
  }

  const filterOptions: { value: FilterType, label: string }[] = [
    { value: 'today', label: 'Today' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }
  ]
  const fmt = (v: number) => `₹${v.toLocaleString('en-IN')}`

  const heroStats = [
    { title: 'Milk entry value', value: fmt((analytics?.selling?.totalAmount || 0) + (analytics?.purchase?.totalAmount || 0)), sub: 'Selling + collection, all time' },
    { title: 'Total users', value: (analytics?.overview.totalUsers || 0).toLocaleString('en-IN'), sub: `${analytics?.overview.activeUsers || 0} active`, trend: analytics?.periodStats?.userGrowthPercent },
    { title: 'Milk collected', value: `${(analytics?.purchase?.totalQuantity || 0).toFixed(1)} L`, sub: `${analytics?.overview.totalMilkCollections || 0} collections` },
    { title: 'Active plans', value: (analytics?.overview.activeSubscriptions || 0).toLocaleString('en-IN'), sub: `${analytics?.overview.totalSubscriptions || 0} total plans` },
  ]

  return (
    <div className="space-y-6 pb-20 lg:pb-6">
      {/* Header */}
      <div className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Milkey admin</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground md:text-3xl">Business overview</h1>
            <p className="mt-2 text-sm text-muted-foreground">Period filters apply to user growth; totals are all-time</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border bg-card p-1" aria-label="User growth period">
              {filterOptions.map(o => (
                <button key={o.value} onClick={() => setFilter(o.value)} aria-pressed={filter === o.value}
                  className={cn('rounded-md px-3 py-2 text-xs font-medium transition-colors', filter === o.value ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                  {o.label}
                </button>
              ))}
            </div>
            <button onClick={fetchAnalytics} disabled={isLoading} aria-label="Refresh dashboard" title="Refresh dashboard" className="flex h-9 w-9 items-center justify-center rounded-lg border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50">
              <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            </button>
          </div>
        </div>
        {error && <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</div>}
      </div>

      {/* Hero stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {isLoading ? Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />) :
          heroStats.map((s, index) => (
            <Card key={s.title} className="relative overflow-hidden p-5 shadow-none">
              {index === 0 && <span className="absolute inset-y-5 left-0 w-1 rounded-r bg-primary" aria-hidden="true" />}
              <p className="text-sm font-medium text-muted-foreground">{s.title}</p>
              <p className="mt-4 text-2xl font-semibold tabular-nums tracking-tight text-foreground">{s.value}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{s.sub}</span>
                {s.trend !== undefined && (
                  <span className={cn('inline-flex items-center gap-1 font-medium tabular-nums', s.trend >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>
                    {s.trend >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />} {Math.abs(s.trend)}% vs previous period
                  </span>
                )}
              </div>
            </Card>
          ))}
      </div>

      {/* Secondary stats */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: 'Farmers', value: analytics?.overview.totalFarmers || 0, sub: `${analytics?.overview.activeFarmers || 0} active` },
          { label: 'Members', value: analytics?.overview.totalMembers || 0, sub: `${analytics?.overview.activeMembers || 0} active` },
          { label: 'Products', value: analytics?.overview.totalProducts || 0, sub: `${analytics?.overview.activeProducts || 0} active` },
          { label: 'Banners', value: analytics?.overview.activeBanners || 0, sub: `${analytics?.overview.totalBanners || 0} total` },
        ].map(card => (
          <Card key={card.label} className="p-5 shadow-none">
            <p className="text-sm text-muted-foreground">{card.label}</p>
            <p className="mt-3 text-xl font-semibold tabular-nums">{isLoading ? '—' : card.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{isLoading ? '—' : card.sub}</p>
          </Card>
        ))}
      </div>

      {/* Selling and collection totals */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          { title: 'Selling', amount: analytics?.selling?.totalAmount || 0, qty: analytics?.selling?.totalQuantity || 0 },
          { title: 'Collection', amount: analytics?.purchase?.totalAmount || 0, qty: analytics?.purchase?.totalQuantity || 0 },
        ].map(b => (
          <Card key={b.title} className="p-5 shadow-none">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-muted-foreground">{b.title} overview</p>
                <p className="mt-3 text-2xl font-semibold tabular-nums">{isLoading ? '—' : fmt(b.amount)}</p>
                <p className="mt-2 text-sm text-muted-foreground"><span className="font-medium tabular-nums text-foreground">{isLoading ? '—' : `${b.qty.toFixed(1)} L`}</span> total quantity</p>
              </div>
              <span className="text-xs text-muted-foreground">All time</span>
            </div>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {isLoading ? <div className="lg:col-span-2"><ChartSkeleton /></div> : (
          <Card className="overflow-hidden shadow-none lg:col-span-2">
            <CardHeader>
              <CardTitle className="font-semibold tracking-normal">Milk entry trend</CardTitle>
              <CardDescription>Selling vs collection amount · last six months</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={analytics?.charts?.monthlyGrowth || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v/1000).toFixed(0)}k`} />
                  <Tooltip
                    content={({ active, payload, label }: any) => active && payload ? (
                      <div className="min-w-[160px] rounded-lg border bg-card p-4 shadow-soft">
                        <p className="mb-2 text-xs text-muted-foreground">{label}</p>
                        {payload.map((e: any, i: number) => <p key={i} className="flex justify-between gap-4 text-sm font-medium tabular-nums" style={{ color: e.color }}><span>{e.name}</span><span>₹{e.value.toLocaleString('en-IN')}</span></p>)}
                      </div>
                    ) : null}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                  <Area type="monotone" dataKey="sellingAmount" name="Selling" stroke="#18834a" fill="#18834a" fillOpacity={0.1} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                  <Area type="monotone" dataKey="purchaseAmount" name="Purchase" stroke="#84958c" fill="#84958c" fillOpacity={0.06} strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        {isLoading ? <ChartSkeleton /> : (
          <Card className="shadow-none">
            <CardHeader>
              <CardTitle className="font-semibold tracking-normal">Users by status</CardTitle>
              <CardDescription>Distribution of user accounts</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={analytics?.charts.userStatusDistribution || []} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
                    {(analytics?.charts.userStatusDistribution || [{ color: '#18834a' }, { color: '#aab7af' }, { color: '#d1d9d3' }]).map((_: any, i: number) => <Cell key={i} fill={['#18834a', '#aab7af', '#d1d9d3'][i % 3]} />)}
                  </Pie>
                  <Tooltip />
                  <Legend verticalAlign="bottom" wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t pt-4">
                {[
                  { label: 'Active', value: analytics?.overview.activeUsers || 0 },
                  { label: 'New', value: analytics?.periodStats.newUsers || 0 },
                  { label: 'Blocked', value: analytics?.overview.blockedUsers || 0 },
                ].map(k => (
                  <div key={k.label} className="text-center">
                    <p className="text-xs text-muted-foreground">{k.label}</p>
                    <p className="mt-1 text-sm font-semibold tabular-nums">{k.value}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {isLoading ? <><ChartSkeleton /><ChartSkeleton /></> : (
          <>
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="font-semibold tracking-normal">Monthly growth</CardTitle>
                <CardDescription>New users acquired per month</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={analytics?.charts.monthlyGrowth || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Bar dataKey="users" name="Users" fill="#18834a" radius={[3, 3, 0, 0]} barSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="font-semibold tracking-normal">Quantity trend</CardTitle>
                <CardDescription>Liters collected vs sold</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={analytics?.charts.monthlyGrowth || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                    <Area type="monotone" dataKey="sellingQty" name="Selling L" stroke="#18834a" fill="#18834a" fillOpacity={0.1} strokeWidth={2} />
                    <Area type="monotone" dataKey="purchaseQty" name="Purchase L" stroke="#84958c" fill="#84958c" fillOpacity={0.06} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Bottom overview row */}
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">Dashboard summary</p>
          <p className="mt-1 text-xs text-muted-foreground">Summary based on available dashboard data</p>
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">{analytics?.overview.totalMilkCollections || 0} collections total</p>
      </div>
    </div>
  )
}
