import { center, feed, twoCol } from './printFormat';
import { getThermalSlipLabels } from './printTranslations';

function purchaseHeading(date: string, shift: 'morning' | 'evening', title: string): string {
    const t = getThermalSlipLabels();
    const shiftValue = shift === 'morning' ? t.morningShort : t.eveningShort;
    // The old three-line heading occupied an extra row; retain its height
    // without leaving the shift on a line by itself.
    return twoCol(date, `${t.shift}: ${shiftValue}`) + center(title) + feed(1);
}

/** Purchase short-summary heading: show the shift explicitly next to the date. */
export function buildPurchaseShortSummaryHeading(date: string, shift: 'morning' | 'evening'): string {
    return purchaseHeading(date, shift, getThermalSlipLabels().shortSummary);
}

/** Use the same clear date and shift treatment on the Purchase full summary. */
export function buildPurchaseFullSummaryHeading(date: string, shift: 'morning' | 'evening'): string {
    return purchaseHeading(date, shift, getThermalSlipLabels().fullSummary);
}
