import { left, twoCol, COLUMN_WIDTH_58 } from './printFormat';

export interface ThermalColumn {
    label: string;
    value: string;
    width: number;
    align?: 'left' | 'right';
}

/**
 * 58mm native printer text is normally 32 columns. If a saved value is too
 * wide, print a labelled detail block instead of truncating financial data.
 */
export function thermalTableRow(columns: ThermalColumn[], options: { bold?: boolean } = {}): string {
    const total = columns.reduce((n, col) => n + col.width, 0) + Math.max(0, columns.length - 1);
    const fits = total <= COLUMN_WIDTH_58 && columns.every(col => Array.from(col.value).length <= col.width);
    if (!fits) {
        let payload = '';
        for (let i = 0; i < columns.length; i += 2) {
            const a = columns[i];
            const b = columns[i + 1];
            payload += b
                ? twoCol(`${a.label}: ${a.value}`, `${b.label}: ${b.value}`, options)
                : twoCol(`${a.label}:`, a.value, options);
        }
        return payload;
    }
    const row = columns.map(col => {
        const value = col.value;
        const pad = ' '.repeat(col.width - Array.from(value).length);
        return col.align === 'right' ? pad + value : value + pad;
    }).join(' ');
    return left(row, options);
}

/** Preserve all recorded digits; missing values are not printed as zero. */
export function thermalNumber(value: number | null | undefined, minDecimals = 0): string {
    if (value == null || !Number.isFinite(Number(value))) return '-';
    const result = String(value);
    return minDecimals > 0 && Number.isInteger(Number(value)) ? `${result}.${'0'.repeat(minDecimals)}` : result;
}
