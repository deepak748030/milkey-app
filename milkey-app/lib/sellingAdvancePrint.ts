import { brandedHeader, brandedFooter, center, left, twoCol, line, feed } from './printFormat';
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
        dairyName: settings?.dairyName || 'Selling Advances Report',
        address: settings?.address || '',
        mobileNumber: settings?.mobileNumber || '',
        showMobileOnReceipt: settings?.showMobileOnReceipt !== false,
    });
    payload += center('Selling Advances Report', { bold: true });
    payload += twoCol('Records printed:', String(rows.length));
    // The screen is paginated. Do not imply that a loaded subset is the full list.
    if (availableCount > rows.length) payload += left(`Showing ${rows.length} of ${availableCount} records`);
    payload += line();
    rows.forEach((row, index) => {
        payload += left(`${index + 1}. ${row.name || '-'}`, { bold: true });
        payload += twoCol('Date:', dateLabel(row.date));
        payload += twoCol('Amount:', `Rs ${Number(row.amount || 0).toFixed(2)}`);
        payload += twoCol('Remaining:', `Rs ${Number(row.remaining || 0).toFixed(2)}`);
        payload += twoCol('Status:', row.status || '-');
        payload += left(`Note: ${row.note || '-'}`);
        if (index < rows.length - 1) payload += feed(1);
    });
    payload += line();
    payload += twoCol('Printed remaining:', `Rs ${rows.reduce((sum, row) => sum + Number(row.remaining || 0), 0).toFixed(2)}`, { bold: true });
    payload += brandedFooter(settings?.extraInfo?.trim());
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
