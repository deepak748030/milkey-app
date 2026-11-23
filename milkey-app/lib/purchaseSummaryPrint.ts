import { center, twoCol } from './printFormat';
import { getThermalSlipLabels } from './printTranslations';

// White 8x15-dot PNG. Image rows advance by their height rather than a full
// text line, including when adjacent Hindi text is rendered as a bitmap.
// Two equal gaps replace the old blank line (about 30 dots) without adding
// another full line to the slip. Actual printer line pitch can vary.
const HEADING_GAP = '[L]<img>data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAPCAAAAAD8YdHvAAAAD0lEQVR4nGP4DwUMA8oAAIa0d4lCzy90AAAAAElFTkSuQmCC</img>\n';

function purchaseHeading(date: string, shift: 'morning' | 'evening', title: string): string {
    const t = getThermalSlipLabels();
    const shiftValue = shift === 'morning' ? t.morningShort : t.eveningShort;
    return twoCol(date, `${t.shift}: ${shiftValue}`) + HEADING_GAP + center(title) + HEADING_GAP;
}

/** Purchase short-summary heading: show the shift explicitly next to the date. */
export function buildPurchaseShortSummaryHeading(date: string, shift: 'morning' | 'evening'): string {
    return purchaseHeading(date, shift, getThermalSlipLabels().shortSummary);
}

/** Use the same clear date and shift treatment on the Purchase full summary. */
export function buildPurchaseFullSummaryHeading(date: string, shift: 'morning' | 'evening'): string {
    return purchaseHeading(date, shift, getThermalSlipLabels().fullSummary);
}
