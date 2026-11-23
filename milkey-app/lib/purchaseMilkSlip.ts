import { center, feed, headerTitle, left, twoCol } from './printFormat';
import { getThermalSlipLabels } from './printTranslations';
import type { MilkCollection, PrintSettings } from './milkeyApi';

// Tiny white raster strips, 8 dots wide and 10/12 dots high. DantSu prints
// images without adding a text newline, so they make a small, consistent gap
// between both native-text and Hindi bitmap rows without changing text size.
// The strips replace roughly the paper height of the two removed text dividers
// on a typical 203-dpi printer (six 10-dot gaps or five 12-dot gaps).
const WHITE_GAP_10 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAKCAAAAACsrEBcAAAAD0lEQVR4nGP4DwUM1GYAAAMcT7H8baffAAAAAElFTkSuQmCC';
const WHITE_GAP_12 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAMCAAAAAB69aNBAAAAD0lEQVR4nGP4DwUMtGcAAC1YX6Hq+vP0AAAAAElFTkSuQmCC';

/** Single Collection > Purchase milk entry slip, for both save and reprint. */
export function buildPurchaseMilkSlipPayload(entry: MilkCollection, settings: PrintSettings | null | undefined): string {
    const t = getThermalSlipLabels();
    const d = new Date(entry.date);
    const date = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getFullYear()).slice(-2)}`;
    let payload = headerTitle(settings?.dairyName || 'MILKEY DAIRY');
    if (settings?.address) payload += center(settings.address);
    if (settings?.showMobileOnReceipt !== false && settings?.mobileNumber) payload += center('PH: ' + settings.mobileNumber);
    payload += feed(1);

    const rows = [
        left(`${t.code} : ${entry.farmerCode || '-'}`),
        left(`${t.name} : ${entry.purchaseFarmer?.name || '-'}`),
        twoCol(`${t.date} : ${date}`, `${t.shift} : ${entry.shift === 'morning' ? t.morningShort : t.eveningShort}`),
        twoCol(`${t.fat} : ${(entry.fat || 0).toFixed(1)}`, `${t.snf} : ${((entry as any).snf || 0).toFixed(1)}`),
        twoCol(`${t.qty} : ${Number(entry.quantity).toFixed(2)}`, `${t.rate} : ${Number(entry.rate).toFixed(1)}`),
    ];
    const bonus = Number(entry.bonusAmount) || 0;
    if (bonus > 0) {
        const rate = Number(entry.bonusRate) || 0;
        const rateLabel = entry.bonusType === 'percent' ? `${rate}%` : `${rate}`;
        rows.push(twoCol(`Bonus : ${rateLabel}`, `+${bonus.toFixed(2)}`));
    }
    rows.push(twoCol(`${t.amount} :`, Number(entry.amount).toFixed(2)));

    const strip = bonus > 0 ? WHITE_GAP_10 : WHITE_GAP_12;
    const rowGap = `[L]<img>data:image/png;base64,${strip}</img>\n`;
    payload += rows.join(rowGap);
    payload += feed(1);
    payload += center(settings?.extraInfo?.trim() || 'Thank You !');
    payload += feed(4);
    return payload;
}
