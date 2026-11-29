type PaymentDates = { periodStart?: string | null; periodEnd?: string | null; date?: string | null };

// Selling settlements have a cut-off (Till), not a date range. Never substitute
// the payment/created date when the saved cut-off is unavailable.
export function portalPaymentHeading(row: PaymentDates, selling: boolean, formatDate: (value?: string) => string): string {
    if (selling) return `Till: ${formatDate(row.periodEnd || undefined)}`;
    return row.periodStart && row.periodEnd
        ? `${formatDate(row.periodStart)} - ${formatDate(row.periodEnd)}`
        : formatDate(row.date || undefined);
}
