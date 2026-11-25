import { thermalNumber } from './thermalTable';
import { collectionPaymentTable, collectionPaymentTotals, collectionPaymentMilkEquation, milkEntryDisplayNumber, CollectionPaymentRow } from './collectionPaymentTable';
import { nativePaymentSlip } from './compactPrint';
/**
 * Shared thermal-printer payload builders for register & selling payment slips.
 *
 * Labels are localized via `getSlipLabels()` which reads the current app
 * language from `languageStore`.
 */
import { brandedFooter, brandedHeader, twoCol, line as fmtLine, feed } from './printFormat';
import { left as fmtLeft, center as fmtCenter } from './printFormat';
import type { Payment, MemberPayment, PrintSettings, Farmer, Member } from './milkeyApi';
import { formatSellingAdvance } from './sellingPayment';
import { getThermalSlipLabels as getSlipLabels } from './printTranslations';

const formatDateDDMMYYYY = (dateStr?: string): string => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
};

function header(printSettings: PrintSettings | null | undefined, fallback: string): string {
    return brandedHeader({
        dairyName: printSettings?.dairyName || fallback,
        address: printSettings?.address || '',
        mobileNumber: printSettings?.mobileNumber || '',
        showMobileOnReceipt: printSettings?.showMobileOnReceipt !== false,
    });
}

/** Preserve the joint slip's existing legacy settlement-display fallbacks. */
export function collectionPaymentDisplay(p: Payment): { milkAmount: string; advance: number; payable: number } {
    const milk = p.totalMilkAmount ?? 0;
    const milkAmount = p.entriesAmount != null && p.extraMilkAmount != null
        ? `${thermalNumber(p.entriesAmount)} + ${thermalNumber(p.extraMilkAmount)} = ${thermalNumber(milk)}`
        : milk.toFixed(2);
    const settled: any[] = Array.isArray((p as any).settledAdvances) ? (p as any).settledAdvances : [];
    const fromRows = settled.reduce((sum, a: any) => sum + (Number(a?.settledAmount) || Number(a?.amount) || 0), 0);
    const advance = (p.totalAdvanceDeduction || 0) > 0 ? (p.totalAdvanceDeduction || 0) : fromRows;
    const payable = (p.netPayable || 0) !== 0 ? (p.netPayable || 0) : milk - advance + (p.previousBalance || 0);
    return { milkAmount, advance, payable };
}

/** Thermal payload for a register (farmer) payment slip. */
export function buildRegisterPaymentSlipPayload(
    p: Payment,
    printSettings: PrintSettings | null | undefined,
    display?: { milkAmount?: string; advance?: number; payable?: number },
): string {
    const t = getSlipLabels();
    let payload = '';
    payload += header(printSettings, t.paymentSlip);
    payload += fmtLeft(`${t.from}:  ${formatDateDDMMYYYY(p.periodStart || p.date)}`);
    payload += fmtLeft(`${t.till}:  ${formatDateDDMMYYYY(p.periodEnd || p.date)}`);
    payload += fmtLeft(`${t.code}:  ${p.farmer?.code || '-'}`);
    payload += fmtLeft(`${t.name}:  ${p.farmer?.name || '-'}`);
    payload += fmtLine();
    payload += twoCol(`${t.lastPayment}:`, (p.previousBalance || 0).toFixed(2));
    payload += twoCol(`${t.milkAmount}:`, display?.milkAmount ?? (p.totalMilkAmount || 0).toFixed(2));
    payload += twoCol(`${t.advanceProduct}:`, (display?.advance ?? (p.totalAdvanceDeduction || 0)).toFixed(2));
    payload += twoCol(`${t.totalPayable}:`, (display?.payable ?? (p.netPayable || 0)).toFixed(2));
    payload += twoCol(`${t.paidAmount}:`, (p.amount || 0).toFixed(2));
    payload += fmtLine();
    payload += twoCol(`${t.closingBal}:`, (p.closingBalance || 0).toFixed(2), { bold: true });
    payload += brandedFooter(printSettings?.extraInfo?.trim() || t.thankYou);
    return payload;
}

/** Helper short date DD/MM/YY for joint slip matching image */
function formatDateShortYY(dateStr?: string): string {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = String(d.getFullYear()).slice(-2);
    return `${dd}/${mm}/${yy}`;
}
/** Joint Collection + Register payment slip - exactly like image: collection entries + payment slip */
export function buildJointCollectionPaymentSlipPayload(
    p: Payment,
    collections: CollectionPaymentRow[],
    printSettings: PrintSettings | null | undefined,
): string {
    // A confirmed empty collection has no Milk Entries section or totals.
    // Reuse the simple payment slip so only one divider separates its details
    // from the payment rows, and preserve the existing settlement fallbacks.
    if (collections.length === 0) {
        return buildRegisterPaymentSlipPayload(p, printSettings, collectionPaymentDisplay(p));
    }
    const t = getSlipLabels();
    let payload = '';
    // On this receipt the farmer details follow the header divider without
    // the generic extra blank line, as in the reference.
    payload += header(printSettings, printSettings?.dairyName || 'YOUR DAIRY NAME').replace(/\n\n$/, '\n');
    // Farmer info - Code, Name, Date period, Address
    payload += fmtLeft(`${t.code} :  ${p.farmer?.code || '-'}`);
    payload += fmtLeft(`${t.name} :  ${p.farmer?.name || '-'}`);
    const ds = formatDateShortYY(p.periodStart || p.date);
    const de = formatDateShortYY(p.periodEnd || p.date);
    payload += fmtLeft(`${t.date} :  ${ds} - ${de}`);
    const addr = (printSettings?.address || '').trim();
    if (addr) {
        // Use the printer's normal text for farmer information, like Part 1
        // in the reference. Long addresses wrap instead of losing content.
        payload += fmtLeft(`Address :  ${addr}`);
    }
    payload += fmtLine();
    // The whole entries section uses the same native printer font and size
    // as Payment Slip; five fixed-width columns stay aligned on 58mm paper.
    payload += fmtCenter(`: ${t.milkEntries || 'Collection Entries'} :`, { bold: true });
    const totalQty = collections.reduce((s, c) => s + (c.quantity || 0), 0);
    const totalAmt = collections.reduce((s, c) => s + (c.amount || 0), 0);
    const totalBonus = collections.reduce((s, c) => s + (Number(c.bonusAmount) || 0), 0);
    // One displayed decimal in Part 2, without changing the source values or
    // the quantity, bonus and amount used for these totals.
    // Suppress floating-point summation noise (e.g. 0.6 + 0.7) before
    // truncating the display; calculations themselves retain their values.
    const displayTotal = (value: number) => milkEntryDisplayNumber(Number(value.toPrecision(15)));
    const qtyText = `${displayTotal(totalQty)} L`;
    const bonusText = displayTotal(totalBonus);
    const amountText = displayTotal(totalAmt);
    payload += collectionPaymentTable(collections, { qty: qtyText, bonus: bonusText, amount: amountText });
    payload += feed(1);
    payload += collectionPaymentTotals(collections, qtyText, bonusText, amountText);
    payload += fmtLine();
    // Payment Slip section
    payload += fmtCenter(`${t.paymentSlip} :`, { bold: true });
    // Only this joint slip displays at most one decimal. Keep the unmodified
    // saved values and settlement calculation underneath the presentation.
    const paymentAmount = (value: number) => milkEntryDisplayNumber(value, false);
    payload += twoCol(`${t.lastPayment} :`, paymentAmount(p.previousBalance || 0));
    const settlement = collectionPaymentDisplay(p);
    const milkEquation = p.entriesAmount != null && p.extraMilkAmount != null
        ? `${paymentAmount(p.entriesAmount)} + ${paymentAmount(p.extraMilkAmount)} = ${paymentAmount(p.totalMilkAmount ?? 0)}`
        : paymentAmount(p.totalMilkAmount ?? 0);
    payload += collectionPaymentMilkEquation(`${t.milkAmount} :`, milkEquation);
    payload += twoCol(`${t.advanceProduct} :`, paymentAmount(settlement.advance));
    payload += twoCol(`${t.totalPayable} :`, paymentAmount(settlement.payable));
    payload += twoCol(`${t.paidAmount} :`, paymentAmount(p.amount || 0));
    payload += fmtLine();
    payload += twoCol(`${t.closingBal} :`, paymentAmount(p.closingBalance || 0), { bold: true });
    // This slip has no extra blank row between closing balance and footer.
    payload += brandedFooter(printSettings?.extraInfo?.trim() || t.thankYou).slice(1);
    return nativePaymentSlip(payload);
}

/** Thermal payload for a selling (member) payment slip. */
export function buildSellingPaymentSlipPayload(
    p: MemberPayment,
    printSettings: PrintSettings | null | undefined,
): string {
    const t = getSlipLabels();
    const milkQty = (Number(p.totalQuantity) || 0).toFixed(1);
    const milkRate = (Number(p.milkRate) || 0).toFixed(2);

    let payload = '';
    payload += header(printSettings, t.paymentSlip);
    payload += fmtLeft(`${t.from}:    ${formatDateDDMMYYYY(p.periodStart || p.date)}`);
    payload += fmtLeft(`${t.till}:    ${formatDateDDMMYYYY(p.periodEnd || p.date)}`);
    payload += fmtLeft(`${t.member}:  ${p.member?.name || '-'}`);
    payload += fmtLine();
    payload += twoCol(`${t.lastPayment}:`, (p.previousBalance || 0).toFixed(2));
    payload += twoCol(`${t.qty}:`, milkQty + ' L');
    payload += twoCol(`${t.rate}:`, 'Rs ' + milkRate + '/L');
    payload += twoCol(`${t.milkAmount}:`, (p.totalSellAmount || 0).toFixed(2));
    payload += twoCol(`${t.advanceProduct}:`, formatSellingAdvance(p, 2));
    payload += twoCol(`${t.totalPayable}:`, (p.netPayable || 0).toFixed(2));
    payload += twoCol(`${t.paidAmount}:`, (p.amount || 0).toFixed(2));
    payload += fmtLine();
    payload += twoCol(`${t.closingBal}:`, (p.closingBalance || 0).toFixed(2), { bold: true });
    payload += brandedFooter(printSettings?.extraInfo?.trim() || t.thankYou).slice(1);
    return payload;
}

/** Thermal payload for the farmers list (Farmer tab Print button). */
export function buildFarmersListPayload(
    farmers: Farmer[],
    printSettings: PrintSettings | null | undefined,
): string {
    const t = getSlipLabels();
    let payload = '';
    payload += header(printSettings, t.paymentSlip);
    payload += fmtCenter(t.farmersList, { bold: true });
    payload += fmtLine();
    payload += twoCol(`${t.code}  ${t.name}`, t.mobile, { bold: true });
    payload += fmtLine();
    farmers.forEach((f) => {
        const code = String(f.code ?? '-');
        const name = String(f.name ?? '-');
        const mobile = String(f.mobile ?? '-');
        payload += twoCol(`${code}  ${name}`, mobile);
    });
    payload += fmtLine();
    payload += twoCol(`${t.total}:`, String(farmers.length), { bold: true });
    payload += brandedFooter(printSettings?.extraInfo?.trim() || t.thankYou);
    return payload;
}

/** Thermal payload for the members list (Selling Member tab Print button). */
export function buildMembersListPayload(
    members: Member[],
    printSettings: PrintSettings | null | undefined,
): string {
    const t = getSlipLabels();
    let payload = '';
    payload += header(printSettings, t.paymentSlip);
    payload += fmtCenter(t.membersList, { bold: true });
    payload += fmtLine();
    members.forEach((m, idx) => {
        payload += twoCol(`${idx + 1}. ${m.name ?? '-'}`, `Rs ${Number(m.ratePerLiter || 0).toFixed(2)}/L`);
        if (m.mobile) payload += fmtLeft(`   ${t.mobile}: ${m.mobile}`);
    });
    payload += fmtLine();
    payload += twoCol(`${t.total}:`, String(members.length), { bold: true });
    payload += brandedFooter(printSettings?.extraInfo?.trim() || t.thankYou);
    return payload;
}
