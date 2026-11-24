/** Bitmap rows retain a native-text fallback containing the same values. */
export interface CompactCellLayout {
    cells: string[];
    /** Physical dot widths at 58mm; scaled to the selected printer width. */
    widths: number[];
    alignments?: ('L' | 'C' | 'R')[];
}

export function compactPrintRow(text: string, fallback: string, bold = false, layout?: CompactCellLayout): string {
    const data = encodeURIComponent(JSON.stringify({ text, fallback, bold, layout }));
    return `[L]<compact>${data}</compact>\n`;
}

const UNIFORM_SLIP = '[L]<uniform-slip>\n';

/** Mark only the joint payment slip for consistent-size text rendering. */
export function uniformPaymentSlip(payload: string): string {
    return UNIFORM_SLIP + payload;
}

/** Convert regular DantSu text rows to the same measured bitmap cells used by
 * the payment table. Dotted rules and paper feeds remain native. */
function uniformRows(payload: string): string {
    return payload.split('\n').map(line => {
        if (!line || line.startsWith('[L]<compact>') || /^\[L\]\.{2,}$/.test(line)) return line;
        const matches: RegExpExecArray[] = [];
        const matcher = /\[([LCR])\]([^\[]*)/g;
        let match: RegExpExecArray | null;
        while ((match = matcher.exec(line)) !== null) matches.push(match);
        if (!matches.length || matches.map(part => part[0]).join('') !== line || matches.length > 3) return line;
        let cells = matches.map(match => match[2].replace(/<\/?b>/gi, ''));
        let alignments = matches.map(match => match[1] as 'L' | 'C' | 'R');
        let widths: number[] | undefined;
        if (cells.length === 1 && alignments[0] === 'L') {
            const info = /^(Code|Name|Date|Address)\s*:\s*(.*)$/i.exec(cells[0]);
            const equation = /^(Milk Amount\s*:)\s*(.*?)\s*=\s*(\S+)\s*$/i.exec(cells[0]);
            if (info) {
                // The reference starts all four farmer values in one column.
                cells = [`${info[1]} :`, info[2]];
                alignments = ['L', 'L'];
                widths = [90, 283];
            } else if (equation) {
                // Keep the final milk amount flush with the other amounts.
                cells = [equation[1], `${equation[2].replace(/\s*\+\s*/g, ' + ')} =`, equation[3]];
                alignments = ['L', 'R', 'R'];
                widths = [130, 164, 76];
            }
        } else if (cells.length === 3 && /\sL$/.test(cells[0])) {
            // Align quantity under Qty and both monetary totals near the right,
            // as in the reference, rather than at the far left/centre.
            alignments = ['R', 'R', 'R'];
            widths = [126, 174, 70];
        }
        const available = 376 - (cells.length - 1) * 3;
        if (widths) {
            // Explicit reference layout above.
        } else if (cells.length === 2) {
            // DantSu permits a long left label to borrow unused right space.
            const leftShare = Math.min(0.75, Math.max(0.5, (Array.from(cells[0]).length + 1) / 32));
            const leftWidth = Math.round(available * leftShare);
            widths = [leftWidth, available - leftWidth];
        } else {
            const base = Math.floor(available / cells.length);
            widths = cells.map((_, i) => base + (i < available % cells.length ? 1 : 0));
        }
        return compactPrintRow(cells.join(' '), line + '\n', true, { cells, widths, alignments }).slice(0, -1);
    }).join('\n');
}

export async function expandCompactPrintRows(
    payload: string,
    render: (text: string, bold: boolean, layout?: CompactCellLayout) => Promise<string>,
): Promise<string> {
    const uniform = payload.startsWith(UNIFORM_SLIP);
    if (uniform) payload = uniformRows(payload.slice(UNIFORM_SLIP.length));
    if (!payload.includes('<compact>')) return payload;
    const output: string[] = [];
    const nativeFallback: string[] = [];
    let failed = false;
    for (const line of payload.split('\n')) {
        const match = /^\[L\]<compact>([^<]*)<\/compact>$/.exec(line);
        if (!match) { output.push(line); nativeFallback.push(line); continue; }
        let row: { text: string; fallback: string; bold?: boolean; layout?: CompactCellLayout };
        try {
            row = JSON.parse(decodeURIComponent(match[1]));
            if (typeof row.text !== 'string' || typeof row.fallback !== 'string') throw new Error('Invalid compact row');
        } catch {
            output.push('[L]Unable to print row');
            nativeFallback.push('[L]Unable to print row');
            failed = true;
            continue;
        }
        const fallback = row.fallback.replace(/\n$/, '');
        nativeFallback.push(fallback);
        if (uniform && failed) { output.push(fallback); continue; }
        try {
            const uri = await render(row.text, !!row.bold, row.layout);
            if (!uri.startsWith('data:image/')) throw new Error('Invalid image');
            output.push(`[L]<img>${uri}</img>`);
        } catch {
            failed = true;
            output.push(fallback);
        }
    }
    // If any row cannot be measured/captured, do not mix tiny bitmap rows and
    // native-sized text. Print all values using the native labelled fallback.
    return (uniform && failed ? nativeFallback : output).join('\n');
}
