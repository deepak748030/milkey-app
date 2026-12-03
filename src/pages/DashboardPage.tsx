// Visual review guided by Unslop, created by Damir Sokolovsky (CC BY 4.0).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  RiArrowRightDownLine,
  RiArrowRightLine,
  RiArrowRightUpLine,
  RiBarChartBoxLine,
  RiDropLine,
  RiErrorWarningLine,
  RiGroupLine,
  RiPlantLine,
  RiRefreshLine,
  RiStore2Line,
  RiUserStarLine,
  RiVipCrownLine,
} from '@remixicon/react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getDashboardAnalytics } from '../lib/api'
import { cn } from '../lib/utils'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { Segmented } from '../components/ui/segmented'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card'

type FilterType = 'today' | 'weekly' | 'monthly' | 'yearly'
type MetricView = 'value' | 'quantity'

const filterOptions: { value: FilterType; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'weekly', label: 'Week' },
  { value: 'monthly', label: 'Month' },
  { value: 'yearly', label: 'Year' },
]

const inr = (value: number) => `₹${Math.round(value || 0).toLocaleString('en-IN')}`
const litres = (value: number) => `${(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })} L`

/** Small inline trend line built from the six-month series. No extra chart library. */
function Sparkline({
  values,
  tone = 'green',
  className,
}: {
  values: number[]
  tone?: 'green' | 'slate'
  className?: string
}) {
  const geometry = useMemo(() => {
    if (values.length < 2) return null
    const max = Math.max(...values)
    const min = Math.min(...values)
    const span = max - min || 1
    const points = values.map((value, index) => {
      const x = (index / (values.length - 1)) * 100
      const y = 26 - ((value - min) / span) * 22
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    return { line: points.join(' '), area: `0,28 ${points.join(' ')} 100,28` }
  }, [values])

  if (!geometry) return null
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      className={cn('shrink-0', tone === 'green' ? 'text-primary/60' : 'text-chart-2', className)}
      aria-hidden="true"
    >
      <polygon points={geometry.area} fill="currentColor" opacity="0.1" />
      <polyline
        points={geometry.line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function TrendValue({ value }: { value?: number }) {
  if (value === undefined || value === null) return null
  const positive = value >= 0
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 font-medium tabular-nums',
        positive ? 'text-primary' : 'text-destructive'
      )}
    >
      {positive ? (
        <RiArrowRightUpLine className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <RiArrowRightDownLine className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {Math.abs(value)}%
    </span>
  )
}

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  series,
  trend,
  loading,
}: {
  label: string
  value: string
  hint: string
  icon: React.ElementType
  series: number[]
  trend?: number
  loading: boolean
}) {
  return (
    <div className="min-w-0 rounded-[14px] border border-line bg-card p-3.5 shadow-hair sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12.5px] font-medium text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground/80" aria-hidden="true" />
      </div>
      {loading ? (
        <>
          <div className="skeleton mt-3 h-7 w-24 rounded" />
          <div className="skeleton mt-2 h-3 w-28 rounded" />
        </>
      ) : (
        <>
          <p className="mt-1.5 break-words text-[19px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-foreground min-[400px]:text-[21px] sm:text-[25px]">
            {value}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{hint}</p>
          <Sparkline values={series} className="mt-2 h-7 w-full" />
          {trend !== undefined ? (
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              <TrendValue value={trend} /> vs previous period
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}

function ChartTooltip({ active, payload, label, formatter }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="min-w-[164px] rounded-lg border border-line bg-card p-3 shadow-pop">
      <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">{label}</p>
      {payload.map((entry: any) => (
        <p key={entry.dataKey} className="flex items-center justify-between gap-4 text-[12.5px] tabular-nums">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: entry.color }} aria-hidden="true" />
            {entry.name}
          </span>
          <span className="font-medium text-foreground">{formatter(entry.value)}</span>
        </p>
      ))}
    </div>
  )
}

function BalanceRow({
  label,
  settled,
  open,
  openLabel,
}: {
  label: string
  settled: number
  open: number
  openLabel: string
}) {
  const total = settled + open
  const percent = total > 0 ? Math.round((settled / total) * 100) : 0
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-medium text-foreground">{label}</p>
        <p className="text-[11.5px] tabular-nums text-muted-foreground">{total > 0 ? `${percent}% settled` : 'No entries'}</p>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-semibold tabular-nums text-foreground">{inr(settled)}</p>
        <p className="text-[11.5px] tabular-nums text-muted-foreground">
          {inr(open)} <span className="text-muted-foreground/80">{openLabel}</span>
        </p>
      </div>
      <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
        <span className="h-full rounded-full bg-primary transition-[width] duration-500 ease-spring" style={{ width: `${percent}%` }} />
        <span className="h-full flex-1 rounded-r-full bg-warning/45" />
      </div>
    </div>
  )
}

function PanelSkeleton({ rows = 1 }: { rows?: number }) {
  return (
    <div className="rounded-[14px] border border-line bg-card p-5 shadow-hair">
      <div className="skeleton h-3.5 w-32 rounded" />
      <div className="skeleton mt-2 h-3 w-48 rounded" />
      <div className={cn('mt-4 space-y-3', rows > 1 && 'min-h-[240px]')}>
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="skeleton h-24 rounded-lg" />
        ))}
      </div>
    </div>
  )
}

export function DashboardPage() {
  const [analytics, setAnalytics] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<FilterType>('monthly')
  const [metricView, setMetricView] = useState<MetricView>('value')
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const reducedMotion = useReducedMotion()

  const fetchAnalytics = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const response = await getDashboardAnalytics(filter)
      if (response.success) {
        setAnalytics(response.response)
        setLastUpdated(new Date())
      } else {
        setError('Analytics could not be loaded.')
      }
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || 'Analytics could not be loaded. Check the connection and retry.')
    } finally {
      setIsLoading(false)
    }
  }, [filter])

  useEffect(() => {
    fetchAnalytics()
  }, [fetchAnalytics])

  const overview = analytics?.overview ?? {}
  const purchase = analytics?.purchase ?? { totalAmount: 0, totalQuantity: 0, paidAmount: 0, unpaidAmount: 0 }
  const selling = analytics?.selling ?? { totalAmount: 0, totalQuantity: 0, paidAmount: 0, unpaidAmount: 0 }
  const months: any[] = analytics?.charts?.monthlyGrowth ?? []
  const hasData = Boolean(analytics)
  const unavailable = '—'
  const userStatus: { name: string; value: number }[] = analytics?.charts?.userStatusDistribution ?? []

  const metrics = [
    {
      label: 'Milk collected',
      value: hasData ? litres(purchase.totalQuantity) : unavailable,
      hint: hasData
        ? `${overview.totalMilkCollections || 0} entries · ${overview.paidMilkCollections || 0} paid`
        : 'Data unavailable',
      icon: RiDropLine,
      series: months.map((month) => month.purchaseQty),
    },
    {
      label: 'Milk sold',
      value: hasData ? litres(selling.totalQuantity) : unavailable,
      hint: hasData
        ? `${overview.totalSellingEntries || 0} entries · ${overview.paidSellingEntries || 0} paid`
        : 'Data unavailable',
      icon: RiStore2Line,
      series: months.map((month) => month.sellingQty),
    },
    {
      label: 'Paid to farmers',
      value: hasData ? inr(purchase.totalAmount) : unavailable,
      hint: hasData ? `${inr(purchase.unpaidAmount)} still open` : 'Data unavailable',
      icon: RiPlantLine,
      series: months.map((month) => month.purchaseAmount),
    },
    {
      label: 'Selling revenue',
      value: hasData ? inr(selling.totalAmount) : unavailable,
      hint: hasData ? `${inr(selling.unpaidAmount)} yet to collect` : 'Data unavailable',
      icon: RiBarChartBoxLine,
      series: months.map((month) => month.sellingAmount),
    },
  ]

  const snapshot = [
    {
      to: '/users',
      label: 'Users',
      icon: RiGroupLine,
      value: overview.totalUsers || 0,
      sub: `${overview.activeUsers || 0} active · ${overview.blockedUsers || 0} blocked`,
    },
    {
      to: '/farmers',
      label: 'Farmers',
      icon: RiPlantLine,
      value: overview.totalFarmers || 0,
      sub: `${overview.activeFarmers || 0} active`,
    },
    {
      to: '/selling-members',
      label: 'Customers',
      icon: RiUserStarLine,
      value: overview.totalMembers || 0,
      sub: `${overview.activeMembers || 0} active`,
    },
    {
      to: '/active-subscriptions',
      label: 'Active plans',
      icon: RiVipCrownLine,
      value: overview.activeSubscriptions || 0,
      sub: `${overview.totalSubscriptions || 0} total plans`,
    },
  ]

  const valueSeries = [
    { key: 'sellingAmount', name: 'Selling', color: 'hsl(var(--chart-1))' },
    { key: 'purchaseAmount', name: 'Collection', color: 'hsl(var(--chart-2))' },
  ]
  const quantitySeries = [
    { key: 'sellingQty', name: 'Sold', color: 'hsl(var(--chart-1))' },
    { key: 'purchaseQty', name: 'Collected', color: 'hsl(var(--chart-2))' },
  ]
  const activeSeries = metricView === 'value' ? valueSeries : quantitySeries
  const chartFormatter = metricView === 'value' ? inr : litres
  const userTotal = userStatus.reduce((sum, entry) => sum + (entry.value || 0), 0)
  const userColors = ['hsl(var(--chart-1))', 'hsl(var(--destructive))', 'hsl(var(--chart-3))']

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-foreground">Dashboard</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Milk collection, selling and payments across the dairy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Reporting period"
            name="dashboard-period"
            value={filter}
            onChange={(value) => setFilter(value as FilterType)}
            options={filterOptions}
          />
          <button
            type="button"
            onClick={fetchAnalytics}
            disabled={isLoading}
            aria-label="Refresh dashboard"
            title="Refresh dashboard"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-card text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground disabled:opacity-50"
          >
            <RiRefreshLine className={cn('h-4 w-4', isLoading && 'animate-spin')} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/[0.06] p-3 text-[13px] text-destructive">
          <RiErrorWarningLine className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="flex-1">{error}</p>
          <button type="button" onClick={fetchAnalytics} className="font-medium underline underline-offset-2">
            Retry
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        {metrics.map((metric) => (
          <MetricCard key={metric.label} {...metric} loading={isLoading} />
        ))}
      </div>

      {/* One panel instead of another row of identical cards */}
      <Card className="overflow-hidden shadow-none">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
            Operations snapshot
          </p>
          <Link
            to="/dau"
            className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline underline-offset-2"
          >
            Analytics
            <RiArrowRightLine className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
          {snapshot.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className="group min-w-0 bg-card px-3.5 py-3 transition-colors hover:bg-muted/60 sm:px-4"
            >
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </div>
              <p className="mt-1 text-[19px] font-semibold leading-tight tabular-nums text-foreground">
                {isLoading || !hasData ? '—' : item.value.toLocaleString('en-IN')}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {isLoading ? '—' : hasData ? item.sub : 'Data unavailable'}
              </p>
            </Link>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Milk value trend */}
        {isLoading ? (
          <div className="min-w-0 xl:col-span-2">
            <PanelSkeleton rows={2} />
          </div>
        ) : (
          <Card className="min-w-0 shadow-none xl:col-span-2">
            <CardHeader className="flex-col gap-3 border-b border-line pb-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>Milk movement</CardTitle>
                <CardDescription>Last six months of collection and selling</CardDescription>
              </div>
              <Segmented
                label="Chart measure"
                name="dashboard-measure"
                value={metricView}
                onChange={(value) => setMetricView(value as MetricView)}
                options={[
                  { value: 'value', label: 'Value' },
                  { value: 'quantity', label: 'Litres' },
                ]}
              />
            </CardHeader>
            <CardContent className="pt-4">
              <div className="mb-3 flex flex-wrap items-center gap-4">
                {activeSeries.map((series) => (
                  <span key={series.key} className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ background: series.color }} aria-hidden="true" />
                    {series.name}
                  </span>
                ))}
              </div>
              {months.length === 0 ? (
                <div className="flex h-[272px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line text-center">
                  <p className="text-[13px] font-medium text-foreground">
                    {hasData ? 'No milk entries in the last six months' : 'Trend unavailable'}
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {hasData ? 'Charts appear once collection or selling entries are recorded.' : 'Retry the dashboard to load this chart.'}
                  </p>
                </div>
              ) : (
              <div className="min-w-0" role="img" aria-label={`Selling and collection by month, measured in ${metricView === 'value' ? 'rupees' : 'litres'}`}>
              <ResponsiveContainer width="100%" height={272}>
                <AreaChart data={months} margin={{ top: 4, right: 6, left: -8, bottom: 0 }}>
                  <defs>
                    {activeSeries.map((series) => (
                      <linearGradient key={series.key} id={`fill-${series.key}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={series.color} stopOpacity={0.22} />
                        <stop offset="100%" stopColor={series.color} stopOpacity={0.01} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid stroke="hsl(var(--admin-line))" strokeDasharray="2 4" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                    dy={6}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                    tickFormatter={(value: number) =>
                      metricView === 'value' ? `₹${Math.round(value / 1000)}k` : `${Math.round(value)}L`
                    }
                  />
                  <Tooltip content={<ChartTooltip formatter={chartFormatter} />} cursor={{ stroke: 'hsl(var(--admin-line-strong))' }} />
                  {activeSeries.map((series) => (
                    <Area
                      key={series.key}
                      type="monotone"
                      dataKey={series.key}
                      name={series.name}
                      stroke={series.color}
                      strokeWidth={2}
                      fill={`url(#fill-${series.key})`}
                      dot={false}
                      activeDot={{ r: 3.5, strokeWidth: 2, stroke: 'hsl(var(--card))' }}
                      isAnimationActive={!reducedMotion}
                      animationDuration={500}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
              </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Payments */}
        <Card className="flex flex-col shadow-none">
          <CardHeader className="border-b border-line pb-3">
            <CardTitle>Payments</CardTitle>
            <CardDescription>What is settled and what is still open</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-5 pt-4">
            <BalanceRow
              label="Collection payouts"
              settled={purchase.paidAmount || 0}
              open={purchase.unpaidAmount || 0}
              openLabel="open"
            />
            <div className="h-px bg-line" aria-hidden="true" />
            <BalanceRow
              label="Selling dues"
              settled={selling.paidAmount || 0}
              open={selling.unpaidAmount || 0}
              openLabel="to collect"
            />
          </CardContent>
          <CardFooter className="flex-wrap justify-between gap-2">
            <Link
              to="/register-payments"
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline underline-offset-2"
            >
              Collection payments
              <RiArrowRightLine className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/selling-payments"
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground hover:text-foreground"
            >
              Selling
              <RiArrowRightLine className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardFooter>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* New users */}
        {isLoading ? (
          <PanelSkeleton rows={2} />
        ) : (
          <Card className="shadow-none">
            <CardHeader className="border-b border-line pb-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle>New users</CardTitle>
                  <CardDescription>Accounts created per month</CardDescription>
                </div>
                <p className="text-right text-[12px] text-muted-foreground">
                  <span className="text-[16px] font-semibold tabular-nums text-foreground">
                    {overview.totalUsers || 0}
                  </span>
                  <br />
                  total users
                </p>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              {months.length === 0 ? (
                <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed border-line text-[12.5px] text-muted-foreground">
                  {hasData ? 'No user activity recorded yet' : 'Trend unavailable'}
                </div>
              ) : (
              <div className="min-w-0" role="img" aria-label="New users per month">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={months} margin={{ top: 4, right: 6, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke="hsl(var(--admin-line))" strokeDasharray="2 4" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                    dy={6}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip content={<ChartTooltip formatter={(value: number) => value.toLocaleString('en-IN')} />} cursor={{ fill: 'hsl(var(--muted))' }} />
                  <Bar
                    dataKey="users"
                    name="New users"
                    fill="hsl(var(--chart-1))"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={34}
                    isAnimationActive={!reducedMotion}
                    animationDuration={500}
                  />
                </BarChart>
              </ResponsiveContainer>
              </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* User accounts */}
        {isLoading ? (
          <PanelSkeleton rows={2} />
        ) : (
          <Card className="shadow-none">
            <CardHeader className="border-b border-line pb-3">
              <CardTitle>User accounts</CardTitle>
              <CardDescription>Active and blocked accounts</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-center">
              <div className="relative h-[168px] w-full shrink-0 sm:w-[168px]" role="img" aria-label="Share of active and blocked user accounts">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={userStatus.length ? userStatus : [{ name: 'No accounts', value: 1 }]}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={74}
                      paddingAngle={2}
                      stroke="hsl(var(--card))"
                      strokeWidth={3}
                      isAnimationActive={!reducedMotion}
                    >
                      {(userStatus.length ? userStatus : [{ name: 'No accounts', value: 1 }]).map((entry, index) => (
                        <Cell
                          key={entry.name}
                          fill={userStatus.length ? userColors[index % userColors.length] : 'hsl(var(--muted))'}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip formatter={(value: number) => value.toLocaleString('en-IN')} />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[20px] font-semibold tabular-nums text-foreground">
                    {userTotal.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] text-muted-foreground">accounts</span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-2.5">
                {(userStatus.length ? userStatus : [{ name: 'No accounts', value: 0 }]).map((entry, index) => (
                  <div key={entry.name} className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: userStatus.length ? userColors[index % userColors.length] : 'hsl(var(--muted))' }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="font-medium tabular-nums text-foreground">
                      {entry.value.toLocaleString('en-IN')}
                      <span className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">
                        {userTotal > 0 ? `${Math.round((entry.value / userTotal) * 100)}%` : '—'}
                      </span>
                    </span>
                  </div>
                ))}
                <div className="border-t border-line pt-2.5 text-[12px] text-muted-foreground">
                  <span className="font-medium text-foreground">{analytics?.periodStats?.newUsers ?? 0} new</span> in the selected period
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="flex flex-col gap-1 border-t border-line pt-3 text-[11.5px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>Lifetime totals unless a period is selected. Trend charts cover the last six months.</p>
        <p>
          {lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Not loaded yet'}
        </p>
      </div>
    </div>
  )
}
