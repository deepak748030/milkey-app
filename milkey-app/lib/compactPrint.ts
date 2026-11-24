/** Bitmap rows retain a native-text fallback containing the same values. */
export interface CompactCellLayout {
    cells: string[];
    /** Physical dot widths at 58mm; scaled to the selected printer width. */
    widths: number[];
    alignments?: ('L' | 'C' | 'R')[];
    /** Optional 58mm table text size in physical dots. */
    fontDots?: number;
}

export function compactPrintRow(text: string, fallback: string, bold = false, layout?: CompactCellLayout): string {
    const data = encodeURIComponent(JSON.stringify({ text, fallback, bold, layout }));
    return `[L]<compact>${data}</compact>\n`;
}

const UNIFORM_SLIP = '[L]<uniform-slip>\n';
const NATIVE_JOINT_ROWS = '[L]<native-joint-rows>\n';
export const COMPACT_SECTION_START = '[L]<compact-section-start>\n';
export const COMPACT_SECTION_END = '[L]<compact-section-end>\n';

/** Mark the joint receipt so an unrenderable table stops the print safely. */
export function uniformPaymentSlip(payload: string): string {
    return UNIFORM_SLIP + payload;
}

/** Preserve joint-print safety while keeping every ASCII row in native text. */
export function nativePaymentSlip(payload: string): string {
    return UNIFORM_SLIP + NATIVE_JOINT_ROWS + payload;
}

/** Convert only the marked entries section to measured bitmap cells.
 * The header, farmer details and payment section keep native printer text. */
function uniformRows(payload: string): string {
    let inSection = false;
    return payload.split('\n').flatMap(line => {
        if (line === COMPACT_SECTION_START.trimEnd()) { inSection = true; return []; }
        if (line === COMPACT_SECTION_END.trimEnd()) { inSection = false; return []; }
        if (!inSection || !line || line.startsWith('[L]<compact>') || /^\[L\]\.{2,}$/.test(line)) return [line];
        const matches: RegExpExecArray[] = [];
        const matcher = /\[([LCR])\]([^\[]*)/g;
        let match: RegExpExecArray | null;
        while ((match = matcher.exec(line)) !== null) matches.push(match);
        if (!matches.length || matches.map(part => part[0]).join('') !== line || matches.length > 3) return line;
        const cells = matches.map(match => match[2].replace(/<\/?b>/gi, ''));
        let alignments = matches.map(match => match[1] as 'L' | 'C' | 'R');
        let widths: number[] | undefined;
        if (cells.length === 3 && /\sL$/.test(cells[0])) {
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
    if (uniform) {
        const body = payload.slice(UNIFORM_SLIP.length);
        payload = body.startsWith(NATIVE_JOINT_ROWS)
            ? body.slice(NATIVE_JOINT_ROWS.length)
            : uniformRows(body);
    }
    if (!payload.includes('<compact>')) return payload;
    type Row = { text: string; fallback: string; bold?: boolean; layout?: CompactCellLayout };
    const lines = payload.split('\n');
    const rows: (Row | null)[] = lines.map(line => {
        const match = /^\[L\]<compact>([^<]*)<\/compact>$/.exec(line);
        if (!match) return null;
        try {
            const row: Row = JSON.parse(decodeURIComponent(match[1]));
            if (typeof row.text !== 'string' || typeof row.fallback !== 'string') return null;
            return row;
        } catch { return null; }
    });
    const renderRow = async (row: Row, layout = row.layout) => {
        const uri = await render(row.text, !!row.bold, layout);
        if (!uri.startsWith('data:image/')) throw new Error('Invalid image');
        return `[L]<img>${uri}</img>`;
    };
    let tableImages: Map<number, string> | undefined;
    const renderTable = async () => {
        const indexes: number[] = [];
        rows.forEach((row, index) => { if (row?.layout?.cells.length === 7) indexes.push(index); });
        const preferred = rows[indexes[0]]?.layout?.fontDots ?? 20;
        // All entries and headings use one size. Retry the complete table at
        // smaller sizes if the device's actual font metrics require it.
        for (let fontDots = preferred; fontDots >= 16; fontDots--) {
            const images = new Map<number, string>();
            try {
                for (const index of indexes) {
                    const row = rows[index]!;
                    images.set(index, await renderRow(row, { ...row.layout!, fontDots }));
                }
                return images;
            } catch { /* Try the smaller size for the complete table. */ }
        }
        // Never silently turn an otherwise ordinary table into a very long
        // labelled receipt. The caller must report failure before printing.
        throw new Error('Unable to prepare the milk entries table. Please retry the print.');
    };
    const output: string[] = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index], row = rows[index];
        if (!row) {
            output.push(line.includes('<compact>') ? '[L]Unable to print row' : line);
            continue;
        }
        if (uniform && row.layout?.cells.length === 7) {
            if (!tableImages) tableImages = await renderTable();
            output.push(tableImages.get(index)!);
            continue;
        }
        try { output.push(await renderRow(row)); }
        catch {
            // A long name/equation or an individual non-table capture failure
            // must not force every entry into the labelled fallback format.
            output.push(row.fallback.replace(/\n$/, ''));
        }
    }
    return output.join('\n');
}
