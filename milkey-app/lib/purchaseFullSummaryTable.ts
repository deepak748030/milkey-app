import { COLUMN_WIDTH_58, left } from './printFormat';
import { thermalNumber, thermalTableRow } from './thermalTable';
import type { MilkCollection } from './milkeyApi';

/** One saved Purchase entry as the seven printed table cells. */
export function purchaseSummaryValues(entry: MilkCollection): string[] {
    let time = entry.shift === 'morning' ? '6:00' : '18:00';
    const createdAt = (entry as any).createdAt;
    if (createdAt) {
        const date = new Date(createdAt);
        if (!Number.isNaN(date.getTime())) time = `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
    return [
        String(entry.farmerCode || entry.purchaseFarmer?.code || '-'),
        time, thermalNumber(entry.quantity), thermalNumber(entry.fat),
        thermalNumber(entry.snf), thermalNumber(entry.rate), thermalNumber(entry.amount),
    ];
}

const MIN_WIDTHS = [2, 5, 1, 1, 1, 1, 1];
const MAX_WIDTHS = [6, 5, 5, 5, 5, 8, 10];
const PREFERRED_WIDTHS = [4, 5, 3, 3, 3, 4, 3];
const DETAIL_LABELS = ['Code', 'Time', 'Qty', 'Fat', 'SNF', 'Rate', 'Amt'];

/** Pick a consistent layout for a 32-column 58mm printer. */
function chooseWidths(rows: string[][], minWidths: number[], maxWidths: number[], preferredWidths: number[], preferredOrder: number[]): number[] {
    const lengths = rows.map(row => row.map(value => Array.from(value || '').length));
    const widths = minWidths.map((min, i) => Math.min(maxWidths[i],
        lengths.reduce((max, row) => Math.max(max, row[i] || 0), min),
    ));
    const budget = COLUMN_WIDTH_58 - (widths.length - 1);
    const sum = () => widths.reduce((a, b) => a + b, 0);
    while (sum() > budget) {
        let best = -1;
        let leastNewOverflows = Infinity;
        for (let i = 0; i < widths.length; i++) {
            if (widths[i] <= minWidths[i]) continue;
            const newOverflows = lengths.reduce((n, row) => n + (row[i] === widths[i] ? 1 : 0), 0);
            if (newOverflows < leastNewOverflows) { best = i; leastNewOverflows = newOverflows; }
        }
        if (best < 0) break;
        widths[best]--;
    }
    for (const i of preferredOrder) {
        while (sum() < budget && widths[i] < preferredWidths[i]) widths[i]++;
    }
    return widths;
}

/** Common values fit one row; exceptional values print fully labelled. */
export function purchaseSummaryWidths(rows: string[][]): number[] {
    return chooseWidths(rows, MIN_WIDTHS, MAX_WIDTHS, PREFERRED_WIDTHS, [2, 3, 4, 5, 6, 0]);
}

export function purchaseSummaryHeader(widths: number[]): string {
    const labels = [
        widths[0] >= 4 ? 'Code' : 'Cd', 'Time', widths[2] >= 3 ? 'Qty' : 'Q',
        widths[3] >= 3 ? 'Fat' : 'F', widths[4] >= 3 ? 'SNF' : 'S',
        widths[5] >= 4 ? 'Rate' : (widths[5] >= 2 ? 'Rt' : 'R'),
        widths[6] >= 3 ? 'Amt' : 'A',
    ];
    return thermalTableRow(labels.map((value, i) => ({
        label: DETAIL_LABELS[i], value, width: widths[i], align: i < 2 ? 'left' as const : 'right' as const,
    })), { bold: true });
}

/** Short legend only when a compact header needs single-letter abbreviations. */
export function purchaseSummaryLegend(widths: number[]): string {
    const parts = [
        widths[0] < 4 ? 'Cd=Code' : '', widths[2] < 3 ? 'Q=Qty' : '',
        widths[3] < 3 ? 'F=Fat' : '', widths[4] < 3 ? 'S=SNF' : '',
        widths[5] < 4 ? `${widths[5] >= 2 ? 'Rt' : 'R'}=Rate` : '',
        widths[6] < 3 ? 'A=Amt' : '',
    ].filter(Boolean);
    return parts.length ? left(parts.join('  ')) : '';
}

export function purchaseSummaryRow(values: string[], widths: number[]): string {
    return thermalTableRow(values.map((value, i) => ({
        label: DETAIL_LABELS[i], value, width: widths[i], align: i < 2 ? 'left' as const : 'right' as const,
    })));
}


const REPORT_DETAIL_LABELS = ['Date/S', 'Qty', 'Fat', 'SNF', 'Rate', 'Amt'];

/** Report dates use native M/E so Hindi and English rows keep column alignment. */
export function collectionReportValues(entry: MilkCollection): string[] {
    const date = new Date(entry.date);
    const dayMonth = String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    const shift = entry.shift === 'morning' ? 'M' : 'E';
    return [`${dayMonth}-${shift}`, thermalNumber(entry.quantity), thermalNumber(entry.fat),
        thermalNumber(entry.snf), thermalNumber(entry.rate), thermalNumber(entry.amount)];
}

export function collectionReportWidths(rows: string[][]): number[] {
    return chooseWidths(rows, [7, 1, 1, 1, 1, 1], [7, 5, 5, 5, 8, 10], [7, 3, 3, 3, 4, 3], [1, 2, 3, 4, 5]);
}

export function collectionReportHeader(widths: number[]): string {
    const labels = ['Date/S', widths[1] >= 3 ? 'Qty' : 'Q', widths[2] >= 3 ? 'Fat' : 'F',
        widths[3] >= 3 ? 'SNF' : 'S', widths[4] >= 4 ? 'Rate' : (widths[4] >= 2 ? 'Rt' : 'R'),
        widths[5] >= 3 ? 'Amt' : 'A'];
    return thermalTableRow(labels.map((value, i) => ({
        label: REPORT_DETAIL_LABELS[i], value, width: widths[i], align: i ? 'right' as const : 'left' as const,
    })), { bold: true });
}

export function collectionReportLegend(widths: number[]): string {
    const parts = [widths[1] < 3 ? 'Q=Qty' : '', widths[2] < 3 ? 'F=Fat' : '',
        widths[3] < 3 ? 'S=SNF' : '', widths[4] < 4 ? `${widths[4] >= 2 ? 'Rt' : 'R'}=Rate` : '',
        widths[5] < 3 ? 'A=Amt' : ''].filter(Boolean);
    return parts.length ? left(parts.join('  ')) : '';
}

export function collectionReportRow(values: string[], widths: number[]): string {
    return thermalTableRow(values.map((value, i) => ({
        label: REPORT_DETAIL_LABELS[i], value, width: widths[i], align: i ? 'right' as const : 'left' as const,
    })));
}
