/** Use the filtered server aggregate when present. Older servers may omit it;
 * only sum the locally loaded rows when the full result set was received. */
export function resolveReportBonus(
    serverBonus: number | undefined | null,
    rows: { bonusAmount?: number | null }[],
    allRowsLoaded: boolean,
): number | null {
    if (serverBonus != null && Number.isFinite(Number(serverBonus))) return Number(serverBonus);
    if (!allRowsLoaded) return null;
    return rows.reduce((sum, row) => sum + (Number(row.bonusAmount) || 0), 0);
}

/** Compact Indian-style grouping without losing paise in displayed totals. */
export function reportSummaryNumber(value: number, minDecimals = 0, maxDecimals = 2): string {
    return new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: minDecimals,
        maximumFractionDigits: maxDecimals,
    }).format(Number.isFinite(value) ? value : 0);
}
