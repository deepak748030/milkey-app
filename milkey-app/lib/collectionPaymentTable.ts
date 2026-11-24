import { left, twoCol } from './printFormat';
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

const LABELS = ['Date/S', 'Qty', 'FAT', 'SNF', 'Rate', 'Bonus', 'Amt'];
// Usable dots at 58mm: 384 minus side margins and the six column gaps.
const CELL_BUDGET = 358;

function dateShift(value: string, shift?: string): string {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    const suffix = shift === 'evening' ? 'E' : shift === 'morning' ? 'M' : '';
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}${suffix ? `-${suffix}` : ''}`;
}

// Display only one decimal, dropping later digits rather than rounding. Work
// from the decimal string (including scientific notation) so floating point
// multiplication cannot accidentally turn 23.96 into 23.8. Saved values and
// settlement calculations are not changed.
export function milkEntryDisplayNumber(value: number | null | undefined, showWholeDecimal = true): string {
    if (value == null || !Number.isFinite(Number(value))) return '-';
    const text = String(Number(value));
    const sign = text.startsWith('-') ? '-' : '';
    const [coefficient, exponentText] = text.replace(/^-/, '').toLowerCase().split('e');
    const [whole, fraction = ''] = coefficient.split('.');
    const digits = whole + fraction;
    const point = whole.length + (exponentText ? Number(exponentText) : 0);
    const integerPart = point <= 0 ? '0' : digits.slice(0, point).padEnd(point, '0');
    const decimalPart = point < 0 ? '0' : (digits[point] || '0');
    const isWhole = Number.isInteger(Number(value));
    return sign + integerPart + (showWholeDecimal || !isWhole ? `.${decimalPart}` : '');
}

export function collectionPaymentValues(row: CollectionPaymentRow): string[] {
    return [dateShift(row.date, row.shift), milkEntryDisplayNumber(row.quantity), milkEntryDisplayNumber(row.fat),
        milkEntryDisplayNumber(row.snf), milkEntryDisplayNumber(row.rate),
        row.bonusAmount != null && Number(row.bonusAmount) !== 0 ? milkEntryDisplayNumber(row.bonusAmount, false) : '', milkEntryDisplayNumber(row.amount)];
}

// Approximate condensed-font advances at 21 dots, with a safety margin.
// Android's real onTextLayout measurement is the final authority: when needed,
// the complete entries table retries at smaller sizes without dropping values.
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

/** Calculate shared proportional column widths for the entries table. */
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

/** Keep all seven columns together, shrinking only this table if needed. */
export function collectionPaymentTable(rows: CollectionPaymentRow[]): string {
    const values = rows.map(collectionPaymentValues);
    // Pick the largest size that the estimator expects to fit every row. Very
    // wide values are still measured on-device; if even 16 dots cannot fit,
    // the joint print fails safely rather than silently changing its format.
    const fitsAt = (fontDots: number) => LABELS.map((label, i) => values.reduce(
        (width, row) => Math.max(width, estimatedWidth(row[i] || '', fontDots)), estimatedWidth(label, fontDots)))
        .reduce((sum, width) => sum + width, 0) <= CELL_BUDGET;
    let fontDots = 21;
    while (fontDots > 16 && !fitsAt(fontDots)) fontDots--;
    const widths = collectionPaymentWidths(values, fontDots);
    const headerFallback = left('Date/S Qty FAT SNF Rate') + left('Bonus Amt');
    const encodedRow = (cells: string[], fallbackPayload: string) =>
        compactPrintRow(cells.join(' | '), fallbackPayload, true, { cells, widths, fontDots });
    let payload = encodedRow(LABELS, headerFallback);
    for (const row of values) {
        payload += encodedRow(row, fallback(row));
    }
    return payload;
}

/** Keep the complete native-size equation on one line where possible,
 * otherwise use multiple safe lines without dropping any saved values. */
export function collectionPaymentMilkEquation(label: string, equation: string): string {
    const defaultRow = twoCol(label, equation);
    if (/[^\x20-\x7E]/.test(label + equation)) return defaultRow;
    let value = equation;
    if (label.length + value.length + 1 > 32) value = value.replace(/\s*([+=])\s*/g, '$1');
    if (label.length + value.length + 1 > 32) return defaultRow;
    return left(label + ' '.repeat(32 - label.length - value.length) + value);
}
