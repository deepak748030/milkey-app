import { brandedHeader, brandedFooter, left, twoCol, line } from './printFormat';
import type { PrintSettings } from './milkeyApi';

/** A snapshot of the rows actually displayed by Customer Advance. */
export interface SellingAdvancePrintRow {
    name: string;
    note: string;
    amount: number;
    remaining: number;
    date: string;
    status: string;
}

function dateLabel(value: string): string {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return '-';
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

/** Existing advance fields only; long names/notes wrap through shared helpers. */
export function buildSellingAdvanceReportPayload(
    rows: SellingAdvancePrintRow[],
    settings: PrintSettings | null | undefined,
    availableCount: number,
): string {
    let payload = brandedHeader({
        dairyName: settings?.dairyName || 'Customer Advance',
        address: settings?.address || '',
        mobileNumber: settings?.mobileNumber || '',
        showMobileOnReceipt: settings?.showMobileOnReceipt !== false,
    });
    payload += left('Customer Advance', { bold: true });
    payload += twoCol('Records:', String(rows.length));
    // The screen is paginated. Do not imply that a loaded subset is the full list.
    if (availableCount > rows.length) payload += left(`Showing ${rows.length} of ${availableCount} records`);
    payload += line();
    rows.forEach((row, index) => {
        const amount = Number(row.amount || 0);
        const remaining = Number(row.remaining || 0);
        payload += twoCol(`${index + 1}. ${row.name || '-'}`, `Rs ${amount.toFixed(2)}`);
        payload += twoCol(dateLabel(row.date), row.status || '-');
        // A partial settlement must retain its remaining balance even though
        // fully pending rows can use the compact three-line layout.
        if (remaining !== amount) payload += twoCol('Remaining:', `Rs ${remaining.toFixed(2)}`);
        payload += left(`Note: ${row.note || '-'}`);
        payload += line();
    });
    const hasDifferentRemaining = rows.some(row => Number(row.remaining || 0) !== Number(row.amount || 0));
    const totalLabel = hasDifferentRemaining ? 'Remaining (shown):' : 'Total (shown):';
    payload += twoCol(totalLabel, `Rs ${rows.reduce((sum, row) => sum + Number(row.remaining || 0), 0).toFixed(2)}`, { bold: true });
    // Remove only the extra blank row before this report's footer divider.
    payload += brandedFooter(settings?.extraInfo?.trim()).slice(1);
    return payload;
}

/** Bluetooth printText reports failures as false as well as by rejection. */
export async function printSellingAdvanceReport(
    rows: SellingAdvancePrintRow[],
    settings: PrintSettings | null | undefined,
    availableCount: number,
    isConnected: boolean,
    printText: (payload: string) => Promise<boolean>,
): Promise<'printed' | 'empty' | 'disconnected' | 'failed'> {
    if (!rows.length) return 'empty';
    if (!isConnected) return 'disconnected';
    try {
        return await printText(buildSellingAdvanceReportPayload(rows, settings, availableCount)) ? 'printed' : 'failed';
    } catch {
        return 'failed';
    }
}
