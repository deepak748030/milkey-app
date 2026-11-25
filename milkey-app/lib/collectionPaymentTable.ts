import { left, twoCol, COLUMN_WIDTH_58 } from './printFormat';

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

const LABELS = ['Date/S', 'Qty', 'Rate', 'Bonus', 'Amt'];

export const COLLECTION_TABLE_TOO_WIDE = 'Milk entries do not fit at the normal printer font size. No slip was printed.';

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
    return [dateShift(row.date, row.shift), milkEntryDisplayNumber(row.quantity), milkEntryDisplayNumber(row.rate),
        row.bonusAmount != null && Number(row.bonusAmount) !== 0 ? milkEntryDisplayNumber(row.bonusAmount, false) : '', milkEntryDisplayNumber(row.amount)];
}

/** Widths are measured in native printer character columns, not bitmap dots. */
type CollectionTotals = { qty: string; bonus: string; amount: string };

export function collectionPaymentWidths(rows: string[][], totals?: CollectionTotals): number[] {
    const widths = LABELS.map((label, i) => Math.max(label.length, ...rows.map(row => (row[i] || '').length)));
    if (totals) {
        widths[3] = Math.max(widths[3], totals.bonus.length);
        widths[4] = Math.max(widths[4], totals.amount.length);
    }
    if (widths.reduce((sum, width) => sum + width, 0) + widths.length - 1 > COLUMN_WIDTH_58) {
        throw new Error(COLLECTION_TABLE_TOO_WIDE);
    }
    return widths;
}

function tableLine(cells: string[], widths: number[]): string {
    return cells.map((value, i) => i === 0 ? value.padEnd(widths[i]) : value.padStart(widths[i])).join(' ');
}

/** Print the five aligned columns in the same native font as Payment Slip. */
export function collectionPaymentTable(rows: CollectionPaymentRow[], totals?: CollectionTotals): string {
    const values = rows.map(collectionPaymentValues);
    const widths = collectionPaymentWidths(values, totals);
    return [LABELS, ...values].map(cells => left(tableLine(cells, widths))).join('');
}

/** Place totals under Qty, Bonus and Amt using the same native column edges. */
export function collectionPaymentTotals(rows: CollectionPaymentRow[], qty: string, bonus: string, amount: string): string {
    const widths = collectionPaymentWidths(rows.map(collectionPaymentValues), { qty, bonus, amount });
    const qtyEnd = widths[0] + 1 + widths[1];
    const bonusEnd = qtyEnd + 1 + widths[2] + 1 + widths[3];
    const amountEnd = widths.reduce((sum, width) => sum + width, 0) + widths.length - 1;
    const bonusStart = bonusEnd - bonus.length;
    const amountStart = amountEnd - amount.length;
    if (qty.length > qtyEnd || bonusStart < qtyEnd + 1 || amountStart < bonusEnd + 1) {
        throw new Error(COLLECTION_TABLE_TOO_WIDE);
    }
    const line = ' '.repeat(qtyEnd - qty.length) + qty
        + ' '.repeat(bonusStart - qtyEnd) + bonus
        + ' '.repeat(amountStart - bonusEnd) + amount;
    return left(line);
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
