/** Compact text is rendered as a bitmap before printing. The fallback is a
 * normal DantSu payload containing the same values, used if capture fails. */
export function compactPrintRow(text: string, fallback: string, bold = false): string {
    const data = encodeURIComponent(JSON.stringify({ text, fallback, bold }));
    return `[L]<compact>${data}</compact>\n`;
}

export async function expandCompactPrintRows(
    payload: string,
    render: (text: string, bold: boolean) => Promise<string>,
): Promise<string> {
    if (!payload.includes('<compact>')) return payload;
    const output: string[] = [];
    for (const line of payload.split('\n')) {
        const match = /^\[L\]<compact>([^<]*)<\/compact>$/.exec(line);
        if (!match) { output.push(line); continue; }
        let row: { text: string; fallback: string; bold?: boolean };
        try {
            row = JSON.parse(decodeURIComponent(match[1]));
            if (typeof row.text !== 'string' || typeof row.fallback !== 'string') throw new Error('Invalid compact row');
        } catch {
            output.push('[L]Unable to print row');
            continue;
        }
        try {
            const uri = await render(row.text, !!row.bold);
            if (!uri.startsWith('data:image/')) throw new Error('Invalid image');
            output.push(`[L]<img>${uri}</img>`);
        } catch {
            // Keep all data, even on devices that cannot capture compact text.
            output.push(row.fallback.replace(/\n$/, ''));
        }
    }
    return output.join('\n');
}
