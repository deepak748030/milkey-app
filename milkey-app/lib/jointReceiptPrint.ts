/**
 * Split an already-rendered Collection Payment receipt after complete bitmap
 * lines. DantSu immediately sends image commands, but with zero feed it does
 * not flush a trailing text-only line: never split anywhere except an image.
 * The final batch retains the entire payment/footer section and normal feed.
 */
export function jointReceiptBatches(payload: string, maxImages = 4): string[] {
    if (!Number.isInteger(maxImages) || maxImages < 1) throw new Error('Invalid image batch size');
    const lines = payload.split('\n');
    const batches: string[] = [];
    let start = 0;
    let images = 0;
    for (let i = 0; i < lines.length; i++) {
        if (/^\[L\]<img>[^\n]+<\/img>$/.test(lines[i])) images++;
        if (images >= maxImages && lines.slice(i + 1).some(line => line.length > 0)) {
            batches.push(lines.slice(start, i + 1).join('\n') + '\n');
            start = i + 1;
            images = 0;
        }
    }
    batches.push(lines.slice(start).join('\n'));
    return batches;
}

/** Send bounded batches sequentially; never repeat an already printed part. */
export async function printJointReceiptBatches(
    payload: string,
    send: (payload: string, isLast: boolean) => Promise<void>,
    wait: (ms: number) => Promise<void>,
): Promise<void> {
    const batches = jointReceiptBatches(payload);
    for (let i = 0; i < batches.length; i++) {
        await send(batches[i], i === batches.length - 1);
        // Allow a small Bluetooth printer to drain its image buffer before the
        // next native connection resets it. This is not a printer-side ACK.
        if (i < batches.length - 1) await wait(1000);
    }
}
