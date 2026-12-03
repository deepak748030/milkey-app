// File: src/pages/RegisterAdvancesPage.tsx
import { useState, useEffect, useCallback, useRef } from 'react'
import { Search, Filter, ChevronDown, X, Calendar } from 'lucide-react'
import { cn } from '../lib/utils'
import { getRegisterAdvances, getAdminUsersList, RegisterAdvance } from '../lib/api'
import { TableSkeleton } from '../components/TableSkeleton'
import { Pagination } from '../components/Pagination'

interface OwnerOption {
    _id: string
    name: string
    email: string
    phone: string
}

export function RegisterAdvancesPage() {
    const [advances, setAdvances] = useState<RegisterAdvance[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const requestVersion = useRef(0)
    const [search, setSearch] = useState('')
    const [debouncedSearch, setDebouncedSearch] = useState('')
    const [page, setPage] = useState(1)
    const [totalPages, setTotalPages] = useState(1)
    const [total, setTotal] = useState(0)
    const [owners, setOwners] = useState<OwnerOption[]>([])
    const [selectedOwner, setSelectedOwner] = useState('')
    const [selectedStatus, setSelectedStatus] = useState('all')
    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState('')
    const [showFilters, setShowFilters] = useState(false)
    const limit = 20

    // Debounce search
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search)
            setPage(1)
        }, 400)
        return () => clearTimeout(timer)
    }, [search])

    // Fetch owners for filter
    useEffect(() => {
        const fetchOwners = async () => {
            try {
                const res = await getAdminUsersList(true)
                if (res.success) {
                    setOwners(res.response || [])
                }
            } catch (err) {
                console.error('Failed to fetch owners:', err)
            }
        }
        fetchOwners()
    }, [])

    // Fetch advances
    const fetchAdvances = useCallback(async () => {
        const request = ++requestVersion.current
        setError('')
        setLoading(true)
        try {
            const res = await getRegisterAdvances({
                page,
                limit,
                search: debouncedSearch,
                userId: selectedOwner,
                status: selectedStatus,
                startDate,
                endDate
            })
            if (request !== requestVersion.current) return
            if (!res.success) throw new Error('Request failed')
            if (res.success) {
                setAdvances(res.response.data || [])
                setTotalPages(res.response.pagination?.pages || 1)
                setTotal(res.response.pagination?.total || 0)
            }
        } catch (err) {
            if (request === requestVersion.current) { setAdvances([]); setTotal(0); setTotalPages(1); setError('Could not load advances. Please retry.'); console.error('Failed to fetch advances:', err) }
        } finally {
            if (request === requestVersion.current) setLoading(false)
        }
    }, [page, limit, debouncedSearch, selectedOwner, selectedStatus, startDate, endDate])

    useEffect(() => {
        fetchAdvances()
        return () => { ++requestVersion.current }
    }, [fetchAdvances])

    const handleClearFilters = () => {
        setSelectedOwner('')
        setSelectedStatus('all')
        setStartDate('')
        setEndDate('')
        setPage(1)
    }

    const hasActiveFilters = selectedOwner || selectedStatus !== 'all' || startDate || endDate

    const formatDate = (dateStr: string) => {
        if (!dateStr) return '-'
        return new Date(dateStr).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        })
    }

    const formatAmount = (amount: number) => {
        return `₹${amount.toLocaleString('en-IN')}`
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-foreground">Collection Advances</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        {total} total advance{total !== 1 ? 's' : ''}
                    </p>
                </div>
            </div>

            {error && <div role="alert" className="text-sm text-destructive">{error} <button type="button" onClick={fetchAdvances} className="underline">Retry</button></div>}
            {/* Search & Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <input
                        type="text"
                        placeholder="Search by code or name..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                    />
                </div>

                <button
                    onClick={() => setShowFilters(!showFilters)}
                    className={cn(
                        'flex items-center gap-2 px-4 py-2.5 rounded-lg border transition-colors',
                        hasActiveFilters
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-foreground hover:bg-muted'
                    )}
                >
                    <Filter className="w-4 h-4" />
                    <span>Filters</span>
                    {hasActiveFilters && (
                        <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center">
                            {[selectedOwner, selectedStatus !== 'all', startDate, endDate].filter(Boolean).length}
                        </span>
                    )}
                    <ChevronDown className={cn('w-4 h-4 transition-transform', showFilters && 'rotate-180')} />
                </button>
            </div>

            {/* Filter Panel */}
            {showFilters && (
                <div className="p-4 bg-card border border-border rounded-lg space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {/* Owner Filter */}
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1.5">Owner</label>
                            <select
                                value={selectedOwner}
                                onChange={(e) => { setSelectedOwner(e.target.value); setPage(1) }}
                                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                            >
                                <option value="">All Owners</option>
                                {owners.map((o) => (
                                    <option key={o._id} value={o._id}>{o.name} - {o.phone}</option>
                                ))}
                            </select>
                        </div>

                        {/* Status Filter */}
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1.5">Status</label>
                            <select
                                value={selectedStatus}
                                onChange={(e) => { setSelectedStatus(e.target.value); setPage(1) }}
                                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                            >
                                <option value="all">All</option>
                                <option value="pending">Pending and partial</option>
                                <option value="settled">Settled (Paid)</option>
                            </select>
                        </div>

                        {/* Start Date */}
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1.5">Start Date</label>
                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={(e) => { setStartDate(e.target.value); setPage(1) }}
                                    className="w-full pl-10 pr-3 py-2 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                                />
                            </div>
                        </div>

                        {/* End Date */}
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1.5">End Date</label>
                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                                <input
                                    type="date"
                                    value={endDate}
                                    onChange={(e) => { setEndDate(e.target.value); setPage(1) }}
                                    className="w-full pl-10 pr-3 py-2 rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                                />
                            </div>
                        </div>
                    </div>

                    {hasActiveFilters && (
                        <button
                            onClick={handleClearFilters}
                            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                        >
                            <X className="w-4 h-4" />
                            Clear all filters
                        </button>
                    )}
                </div>
            )}

            <p className="text-sm text-muted-foreground">Partial advances are included under All; the pending filter shows pending status only.</p>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
                {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="rounded-xl border bg-card p-4 shadow-soft animate-pulse">
                            <div className="flex justify-between mb-2">
                                <div className="h-4 bg-muted rounded w-16" />
                                <div className="h-5 bg-muted rounded w-24" />
                            </div>
                            <div className="h-5 bg-muted rounded w-32 mb-2" />
                            <div className="h-4 bg-muted rounded w-full" />
                        </div>
                    ))
                ) : advances.length === 0 ? (
                    <div className="bg-card border border-border rounded-lg p-8 text-center">
                        <p className="text-sm text-muted-foreground">No advances found</p>
                    </div>
                ) : (
                    advances.map((advance) => {
                        const isPaid = advance.status === 'settled'
                        return (
                            <div key={advance._id} className="rounded-xl border bg-card p-4 shadow-soft">
                                <div className="flex items-start justify-between mb-2">
                                    <span className="font-mono text-sm text-foreground">
                                        {advance.farmer?.code || '-'}
                                    </span>
                                    <span className={cn(
                                        'font-semibold',
                                        isPaid ? 'text-destructive line-through' : 'text-foreground'
                                    )}>
                                        {formatAmount(advance.amount)}
                                    </span>
                                </div>
                                <p className="font-medium mb-1 text-foreground">
                                    {advance.farmer?.name || '-'}
                                </p>
                                {advance.status === 'partial' && <p className="text-sm text-muted-foreground mb-2">Remaining: {advance.settledAmount == null ? 'Not recorded' : formatAmount(Math.max(0, advance.amount - advance.settledAmount))}</p>}
                                {advance.note && (
                                    <p className="text-sm mb-2 line-clamp-2 text-muted-foreground">
                                        {advance.note}
                                    </p>
                                )}
                                <div className="flex items-center justify-between pt-2 border-t border-border">
                                    <span className="text-xs text-muted-foreground">
                                        {formatDate(advance.date)}
                                    </span>
                                    <span className={cn(
                                        'text-xs px-2 py-0.5 rounded-full',
                                        isPaid ? 'bg-destructive/20 text-destructive' : 'bg-warning/20 text-warning'
                                    )}>
                                        {advance.isDeleted ? 'Deleted' : advance.status === 'partial' ? 'Partial' : isPaid ? 'Settled' : 'Pending'}
                                    </span>
                                </div>
                            </div>
                        )
                    })
                )}
            </div>

            {/* Desktop Table */}
            {loading ? (
                <div className="hidden md:block"><TableSkeleton rows={10} columns={5} /></div>
            ) : advances.length === 0 ? (
                <div className="hidden md:block text-center py-16 bg-card border border-border rounded-lg">
                    <p className="text-muted-foreground">No advances found</p>
                </div>
            ) : (
                <div className="hidden md:block overflow-hidden rounded-lg border border-border">
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-muted/50">
                                <tr>
                                    <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">Code</th>
                                    <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">Name</th>
                                    <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">Note</th>
                                    <th className="px-4 py-3 text-right text-sm font-semibold text-foreground">Amount</th>
                                    <th className="px-4 py-3 text-right text-sm font-semibold text-foreground">Remaining</th>
                                    <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">Status</th>
                                    <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">Date</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {advances.map((advance) => {
                                    const isPaid = advance.status === 'settled'
                                    return (
                                        <tr key={advance._id} className="bg-card hover:bg-muted/30 transition-colors">
                                            <td className="px-4 py-3">
                                                <span className="font-mono text-sm text-foreground">
                                                    {advance.farmer?.code || '-'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="text-sm text-foreground">
                                                    {advance.farmer?.name || '-'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="text-sm max-w-[200px] truncate block text-muted-foreground">
                                                    {advance.note || '-'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <span className={cn(
                                                    'font-semibold text-sm',
                                                    isPaid ? 'text-destructive line-through' : 'text-foreground'
                                                )}>
                                                    {formatAmount(advance.amount)}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right text-sm">{advance.status === 'settled' ? formatAmount(0) : advance.settledAmount == null ? 'Not recorded' : formatAmount(Math.max(0, advance.amount - advance.settledAmount))}</td>
                                            <td className="px-4 py-3 text-sm capitalize">{advance.isDeleted ? 'Deleted' : advance.status}</td>
                                            <td className="px-4 py-3">
                                                <span className="text-sm text-muted-foreground">
                                                    {formatDate(advance.date)}
                                                </span>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
                <Pagination
                    page={page}
                    totalPages={totalPages}
                    onPageChange={setPage}
                />
            )}
        </div>
    )
}