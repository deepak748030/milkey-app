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

// Approximate condensed-font advances at 21 dots, with a safety margin.
// Android's real onTextLayout measurement is the final authority: if a cell
// wraps, the whole table retries at 20 dots without dropping any values.
function estimatedWidth(text: string, fontDots = 20): number {
    let width = 0;
    for (const char of text) {
        if (/[0-9]/.test(char)) width += 10;
        else if (char === '.' || char === '/' || char === '-' || char === ':') width += 5.5;
        else if (char === 'M' || char === 'W') width += 16;
        else if (/[A-Z]/.test(char)) width += 11;
        else if (char === ' ') width += 5;
        else width += 9.5;
    }
    return Math.ceil(width * fontDots / 21 + 5.5);
}

/** Calculate shared proportional column widths. Unusually wide rows do not
 * force all the other rows to shrink; those rows print as labelled details. */
export function collectionPaymentWidths(rows: string[][], fontDots = 20): number[] {
    let widths = LABELS.map(label => estimatedWidth(label, fontDots));
    for (const row of rows) {
        const candidate = widths.map((w, i) => Math.max(w, estimatedWidth(row[i] || '', fontDots)));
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
    // Use a slightly larger table only when every recorded value can fit at
    // that size. Actual device layout is checked before printing as well.
    const requiredAt21 = LABELS.map((label, i) => values.reduce(
        (width, row) => Math.max(width, estimatedWidth(row[i] || '', 21)), estimatedWidth(label, 21)));
    const fontDots = requiredAt21.reduce((sum, width) => sum + width, 0) <= CELL_BUDGET ? 21 : 20;
    const widths = collectionPaymentWidths(values, fontDots);
    const headerFallback = left('Date/S Qty FAT SNF Rate') + left('Bonus Amount');
    const encodedRow = (cells: string[], fallbackPayload: string) =>
        compactPrintRow(cells.join(' | '), fallbackPayload, true, { cells, widths, fontDots });
    let payload = encodedRow(LABELS, headerFallback);
    for (const row of values) {
        const fits = row.every((value, i) => estimatedWidth(value, fontDots) <= widths[i]);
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
