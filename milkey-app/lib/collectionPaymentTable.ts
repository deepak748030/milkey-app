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
// Usable dots at 58mm: 384 minus side margins and the six column gaps.
const CELL_BUDGET = 358;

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

// Conservative widths in physical dots for 20-dot bold condensed text. The
// renderer also checks actual Android text layout and falls back if it wraps.
function estimatedWidth(text: string): number {
    let width = 0;
    for (const char of text) {
        if (/[0-9]/.test(char)) width += 10;
        else if (char === '.' || char === '/' || char === '-' || char === ':') width += 6;
        else if (char === 'M' || char === 'W') width += 14;
        else if (/[A-Z]/.test(char)) width += 12;
        else width += 10;
    }
    return Math.ceil(width + 3);
}

/** Calculate shared proportional column widths. Unusually wide rows do not
 * force all the other rows to shrink; those rows print as labelled details. */
export function collectionPaymentWidths(rows: string[][]): number[] {
    let widths = LABELS.map(estimatedWidth);
    for (const row of rows) {
        const candidate = widths.map((w, i) => Math.max(w, estimatedWidth(row[i] || '')));
        if (candidate.reduce((sum, w) => sum + w, 0) <= CELL_BUDGET) widths = candidate;
    }
    const remaining = CELL_BUDGET - widths.reduce((sum, w) => sum + w, 0);
    // Give spare width to each cell for font differences and alignment.
    return widths.map((w, i) => w + Math.floor(remaining / widths.length) + (i < remaining % widths.length ? 1 : 0));
}

function fallback(values: string[]): string {
    return twoCol(`${LABELS[0]}: ${values[0]}`, `${LABELS[1]}: ${values[1]}`)
        + twoCol(`${LABELS[2]}: ${values[2]}`, `${LABELS[3]}: ${values[3]}`)
        + twoCol(`${LABELS[4]}: ${values[4]}`, `${LABELS[5]}: ${values[5]}`)
        + twoCol(`${LABELS[6]}:`, values[6]);
}

/** Seven aligned, heavier 20-dot cells instead of a tiny 13-dot bitmap.
 * Any values that cannot fit safely print as complete labelled rows. */
export function collectionPaymentTable(rows: CollectionPaymentRow[]): string {
    const values = rows.map(collectionPaymentValues);
    const widths = collectionPaymentWidths(values);
    const headerFallback = left('Date/S Qty FAT SNF Rate') + left('Bonus Amount');
    const encodedRow = (cells: string[], fallbackPayload: string) =>
        compactPrintRow(cells.join(' | '), fallbackPayload, true, { cells, widths });
    let payload = encodedRow(LABELS, headerFallback);
    for (const row of values) {
        const fits = row.every((value, i) => estimatedWidth(value) <= widths[i]);
        payload += fits ? encodedRow(row, fallback(row)) : fallback(row);
    }
    return payload;
}

/** Keep the complete equation on one line where possible, otherwise use
 * multiple safe lines. The joint slip renderer applies its shared font size. */
export function collectionPaymentMilkEquation(label: string, equation: string): string {
    const defaultRow = twoCol(label, equation);
    if (/[^\x20-\x7E]/.test(label + equation)) return defaultRow;
    let value = equation;
    if (label.length + value.length + 1 > 32) value = value.replace(/\s*([+=])\s*/g, '$1');
    if (label.length + value.length + 1 > 32) return defaultRow;
    return left(label + ' '.repeat(32 - label.length - value.length) + value);
}
