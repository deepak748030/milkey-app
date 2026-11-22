// File: src/pages/SellingReportPage.tsx
import { useState, useEffect, useMemo } from 'react'
import { Users, IndianRupee } from 'lucide-react'
import {
    getBalanceReport,
    getAdminUsersList,
    BalanceReportItem
} from '../lib/api'
import { TableSkeleton } from '../components/TableSkeleton'
import { cn } from '../lib/utils'
import { selectSellingReportRows, summarizeSellingReport } from '../lib/adminFinancial'

interface UserOption {
    _id: string
    name: string
    email: string
    phone: string
}

interface StatCardProps {
    title: string
    value: string | number
    icon: React.ReactNode
    className?: string
}

function StatCard({ title, value, icon, className }: StatCardProps) {
    return (
        <div className={cn('rounded-xl border bg-card p-4 shadow-soft', className)}>
            <div className="flex items-start justify-between">
                <div>
                    <p className="text-sm text-muted-foreground">{title}</p>
                    <p className="text-2xl font-bold text-foreground mt-1">{value}</p>
                </div>
                <div className="p-2 rounded-lg bg-muted text-muted-foreground">
                    {icon}
                </div>
            </div>
        </div>
    )
}

export function SellingReportPage() {
    const [allData, setAllData] = useState<BalanceReportItem[]>([])
    const [users, setUsers] = useState<UserOption[]>([])
    const [loading, setLoading] = useState(true)
    const [userId, setUserId] = useState('')
    const [error, setError] = useState('')

    // Load users for filter dropdown
    useEffect(() => {
        getAdminUsersList().then(res => {
            if (res.success) setUsers(res.response || [])
        }).catch(console.error)
    }, [])

    useEffect(() => {
        let cancelled = false
        const fetchReport = async () => {
            try {
                setLoading(true)
                setError('')
                // Fetch the all-owner aggregate, then scope its rows locally.
                const res = await getBalanceReport()
                if (cancelled) return
                if (!res.success) throw new Error(res.message || 'Failed to load selling report')
                setAllData(res.response.data || [])
            } catch (err) {
                if (cancelled) return
                console.error('Failed to fetch balance report:', err)
                setAllData([])
                setError('Could not load the selling report. Please try again.')
            } finally {
                if (!cancelled) setLoading(false)
            }
        }
        void fetchReport()
        return () => { cancelled = true }
    }, [])

    const data = useMemo(() => selectSellingReportRows(allData, userId), [allData, userId])
    const summary = useMemo(() => summarizeSellingReport(data), [data])

    // Format balance with proper sign
    const formatBalance = (val: number) => {
        if (val === 0) return '₹0'
        const absVal = Math.abs(val)
        const formatted = `₹${absVal.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
        return val > 0 ? `+${formatted}` : `-${formatted}`
    }

    const formatDate = (dateStr: string | null) => {
        if (!dateStr) return '—'
        return new Date(dateStr).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        })
    }

    // Get balance color - positive (we owe) = success, negative (member owes) = destructive
    const getBalanceColor = (val: number) => {
        if (val > 0) return 'text-success'
        if (val < 0) return 'text-destructive'
        return 'text-muted-foreground'
    }

    return (
        <div className="space-y-6 animate-fade-in pb-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-foreground">Selling Report</h1>
                    <p className="text-muted-foreground">Member balance summary</p>
                </div>
            </div>

            {/* Filters */}
            <div className="rounded-xl border bg-card p-4 shadow-soft">
                <div className="flex flex-wrap items-end gap-4">
                    <div className="min-w-[200px]">
                        <label className="block text-sm font-medium text-muted-foreground mb-1.5">Owner</label>
                        <select
                            value={userId}
                            onChange={e => setUserId(e.target.value)}
                            className="w-full px-4 py-2.5 bg-input border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                            <option value="">All Owners</option>
                            {users.map(u => (
                                <option key={u._id} value={u._id}>{u.name} - {u.phone}</option>
                            ))}
                        </select>
                    </div>
                    {userId && (
                        <button
                            onClick={() => setUserId('')}
                            className="px-4 py-2.5 text-sm text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors"
                        >
                            Clear
                        </button>
                    )}
                </div>
            </div>

            {error && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>}
            {/* Summary Cards */}
            {!error && !loading && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <StatCard
                        title="Total Members"
                        value={summary.totalMembers}
                        icon={<Users className="w-5 h-5" />}
                    />
                    <StatCard
                        title="Net Balance"
                        value={formatBalance(summary.netBalance)}
                        icon={<IndianRupee className="w-5 h-5" />}
                    />
                </div>
            )}

            {/* Table */}
            {loading ? (
                <TableSkeleton rows={10} columns={5} />
            ) : error ? null : data.length === 0 ? (
                <div className="bg-card border border-border rounded-lg p-12 text-center">
                    <p className="text-muted-foreground">No data found</p>
                </div>
            ) : (
                <div className="rounded-xl border bg-card overflow-hidden shadow-soft">
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-muted/50 border-b border-border">
                                <tr>
                                    <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground w-16">Sr No.</th>
                                    <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Name</th>
                                    <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Owner</th>
                                    <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Date Created</th>
                                    <th className="px-4 py-3 text-left text-sm font-medium text-muted-foreground">Till</th>
                                    <th className="px-4 py-3 text-right text-sm font-medium text-muted-foreground">User Balance</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {data.map((item, index) => (
                                    <tr key={item._id} className="hover:bg-muted/30 transition-colors">
                                        <td className="px-4 py-3 text-muted-foreground">
                                            {index + 1}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span className="font-medium text-foreground">{item.name}</span>
                                        </td>
                                        <td className="px-4 py-3 text-muted-foreground">{typeof item.owner === 'object' ? item.owner?.name || '—' : '—'}</td>
                                        <td className="px-4 py-3 text-muted-foreground">
                                            {formatDate(item.createdAt || null)}
                                        </td>
                                        <td className="px-4 py-3 text-muted-foreground">
                                            {formatDate(item.tillDate || null)}
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <span className={cn('font-semibold', getBalanceColor(item.totalBalance))}>
                                                {formatBalance(item.totalBalance)}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Footer with totals */}
                    <div className="bg-muted/30 border-t border-border px-4 py-3">
                        <div className="flex flex-wrap gap-6 text-sm">
                            <div>
                                <span className="text-muted-foreground">Total Members:</span>
                                <span className="ml-2 font-semibold text-foreground">{data.length}</span>
                            </div>
                            <div>
                                <span className="text-muted-foreground">Net Balance:</span>
                                <span className={cn('ml-2 font-semibold', getBalanceColor(data.reduce((sum, m) => sum + m.totalBalance, 0)))}>
                                    {formatBalance(data.reduce((sum, m) => sum + m.totalBalance, 0))}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
