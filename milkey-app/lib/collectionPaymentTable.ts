import { left, twoCol } from './printFormat';
import { thermalNumber } from './thermalTable';
import { compactPrintRow } from './compactPrint';

export interface CollectionPaymentRow {
    date: string;
    shift?: string;
    quantity: number;
    fat?: number;
    snf?: number;
    rate: number;
    bonusAmount?: number | null;
    amount: number;
}

const LABELS = ['Date/S', 'Qty', 'FAT', 'SNF', 'Rate', 'Bonus', 'Amount'];
const MIN = [7, 3, 3, 3, 4, 5, 6];
const MAX = [7, 6, 6, 6, 8, 10, 12];
const WIDTH = 42;

function dateShift(value: string, shift?: string): string {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    const suffix = shift === 'evening' ? 'E' : shift === 'morning' ? 'M' : '';
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}${suffix ? `-${suffix}` : ''}`;
}

// Match the receipt's minimum decimal places without rounding away saved digits.
function receiptNumber(value: number | null | undefined, decimals: number): string {
    const text = thermalNumber(value);
    if (text === '-' || /e/i.test(text)) return text;
    const [whole, fraction = ''] = text.split('.');
    return `${whole}.${fraction.padEnd(decimals, '0')}`;
}

export function collectionPaymentValues(row: CollectionPaymentRow): string[] {
    return [dateShift(row.date, row.shift), receiptNumber(row.quantity, 1), receiptNumber(row.fat, 1),
        receiptNumber(row.snf, 1), receiptNumber(row.rate, 1),
        row.bonusAmount != null && Number(row.bonusAmount) !== 0 ? thermalNumber(row.bonusAmount) : '', receiptNumber(row.amount, 2)];
}

export function collectionPaymentWidths(rows: string[][]): number[] {
    const widths = MIN.map((min, i) => Math.min(MAX[i], rows.reduce((w, row) => Math.max(w, Array.from(row[i] || '').length), min)));
    while (widths.reduce((sum, width) => sum + width, 0) + 6 > WIDTH) {
        let index = -1, penalty = Infinity;
        for (let i = 0; i < widths.length; i++) {
            if (widths[i] <= MIN[i]) continue;
            const addedOverflows = rows.filter(row => Array.from(row[i] || '').length === widths[i]).length;
            if (addedOverflows < penalty) { index = i; penalty = addedOverflows; }
        }
        if (index < 0) break;
        widths[index]--;
    }
    // Use spare horizontal room at the right so Amount lines up near the edge.
    const spare = WIDTH - (widths.reduce((sum, width) => sum + width, 0) + 6);
    widths[6] += Math.max(0, spare);
    return widths;
}

function fallback(values: string[]): string {
    return twoCol(`${LABELS[0]}: ${values[0]}`, `${LABELS[1]}: ${values[1]}`)
        + twoCol(`${LABELS[2]}: ${values[2]}`, `${LABELS[3]}: ${values[3]}`)
        + twoCol(`${LABELS[4]}: ${values[4]}`, `${LABELS[5]}: ${values[5]}`)
        + twoCol(`${LABELS[6]}:`, values[6]);
}

function formatRow(values: string[], widths: number[]): string {
    return values.map((value, i) => i === 0 ? value.padEnd(widths[i]) : value.padStart(widths[i])).join(' ');
}

/** 7 fixed columns are rasterized for a 58mm printer; values that cannot fit
 * safely use complete labelled rows, never truncating financial data. */
export function collectionPaymentTable(rows: CollectionPaymentRow[]): string {
    const values = rows.map(collectionPaymentValues);
    const widths = collectionPaymentWidths(values);
    const headerFallback = left('Date/S Qty FAT SNF Rate') + left('Bonus Amount');
    let payload = compactPrintRow(formatRow(LABELS, widths), headerFallback);
    for (const row of values) {
        const fits = row.every((value, i) => Array.from(value).length <= widths[i]);
        payload += fits ? compactPrintRow(formatRow(row, widths), fallback(row)) : fallback(row);
    }
    return payload;
}

/** Keep longer English milk equations on the same line when they fit at the
 * compact table size; retain the existing safe two-line fallback otherwise. */
export function collectionPaymentMilkEquation(label: string, equation: string): string {
    const defaultRow = twoCol(label, equation);
    if (/[^\x20-\x7E]/.test(label + equation) || label.length + equation.length + 1 > WIDTH) return defaultRow;
    if (equation.length <= 16 && label.length + equation.length + 1 <= 32) return defaultRow;
    return compactPrintRow(label + ' '.repeat(WIDTH - label.length - equation.length) + equation, defaultRow);
}
