// Read saved settlement snapshots as-is; do not infer missing allocations.
export function formatSavedSellingAdvance(payment: { advanceApplied?: number | null; advanceEffect?: 'add' | 'subtract' | null }): string {
    if (payment.advanceApplied == null || !Number.isFinite(Number(payment.advanceApplied))) return 'Not recorded'
    const amount = Number(payment.advanceApplied)
    const sign = amount === 0 ? '' : payment.advanceEffect === 'add' ? '+' : '-'
    return `${sign}₹${Math.abs(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// Older admin endpoints do not safely reverse settled payments or change paid ticks.
export function canEditSettlementEntry(entry: { isPaid?: boolean }): boolean {
    return entry.isPaid === false
}

export function canEditCollection(entry: { isPaid?: boolean; bonusAmount?: number | null; quantity?: number; rate?: number; amount?: number }): boolean {
    if (!canEditSettlementEntry(entry)) return false
    if (Number(entry.bonusAmount || 0) !== 0) return false
    // Legacy rows may not have a separate bonus snapshot. Avoid changing any
    // record whose saved amount differs from the plain quantity × rate value.
    if (![entry.quantity, entry.rate, entry.amount].every(v => typeof v === 'number' && Number.isFinite(v))) return false
    const expected = Math.round((Number(entry.quantity) * Number(entry.rate) + Number.EPSILON) * 100) / 100
    return Math.abs(Number(entry.amount) - expected) < 0.0001
}

export function collectionRateBasis(value?: string | null): string {
    return ({ rate: 'Fixed Rate', fat: 'FAT', fat_snf: 'Rate Chart' } as Record<string, string>)[value || ''] || (value || 'Not recorded')
}

// The all-owner report has already aggregated entries with ObjectId keys. Filter
// its returned member rows instead of trusting the broken owner-scoped aggregate.
export function selectSellingReportRows<T extends { owner?: { _id: string } | string | null }>(rows: T[], ownerId: string): T[] {
    if (!ownerId) return rows
    return rows.filter(row => (typeof row.owner === 'object' && row.owner !== null ? row.owner._id : row.owner) === ownerId)
}

export function summarizeSellingReport(rows: Array<{ totalBalance: number; unpaidAmount: number; unpaidQuantity: number }>) {
    return rows.reduce((summary, row) => {
        const balance = Number(row.totalBalance) || 0
        summary.totalMembers++
        summary.netBalance += balance
        if (balance > 0) summary.totalReceivable += balance
        if (balance < 0) summary.totalPayable += Math.abs(balance)
        summary.totalUnpaidAmount += Number(row.unpaidAmount) || 0
        summary.totalUnpaidQuantity += Number(row.unpaidQuantity) || 0
        return summary
    }, { totalMembers: 0, netBalance: 0, totalReceivable: 0, totalPayable: 0, totalUnpaidAmount: 0, totalUnpaidQuantity: 0 })
}
