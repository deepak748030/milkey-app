import { thermalTableRow, thermalNumber } from './thermalTable';
/**
 * Shared thermal-printer payload builders for register & selling payment slips.
 *
 * Labels are localized via `getSlipLabels()` which reads the current app
 * language from `languageStore`.
 */
import { brandedFooter, brandedHeader, twoCol, threeCol, line as fmtLine, feed } from './printFormat';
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

/** Thermal payload for a register (farmer) payment slip. */
export function buildRegisterPaymentSlipPayload(
    p: Payment,
    printSettings: PrintSettings | null | undefined,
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
    payload += twoCol(`${t.milkAmount}:`, (p.totalMilkAmount || 0).toFixed(2));
    payload += twoCol(`${t.advanceProduct}:`, (p.totalAdvanceDeduction || 0).toFixed(2));
    payload += twoCol(`${t.totalPayable}:`, (p.netPayable || 0).toFixed(2));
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
function formatDateShortDMShift(dateStr?: string, shift?: string): string {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const s = shift === 'evening' ? 'E' : shift === 'morning' ? 'M' : '';
    return s ? `${dd}/${mm}-${s}` : `${dd}/${mm}`;
}

/** Joint Collection + Register payment slip - exactly like image: collection entries + payment slip */
export function buildJointCollectionPaymentSlipPayload(
    p: Payment,
    collections: { date: string; shift?: string; quantity: number; fat?: number; snf?: number; rate: number; amount: number }[],
    printSettings: PrintSettings | null | undefined,
): string {
    const t = getSlipLabels();
    let payload = '';
    // Dairy header - normal native font, address, PH
    payload += header(printSettings, printSettings?.dairyName || 'YOUR DAIRY NAME');
    // Farmer info - Code, Name, Date period, Address
    payload += fmtLeft(`${t.code} :  ${p.farmer?.code || '-'}`);
    payload += fmtLeft(`${t.name} :  ${p.farmer?.name || '-'}`);
    const ds = formatDateShortYY(p.periodStart || p.date);
    const de = formatDateShortYY(p.periodEnd || p.date);
    payload += fmtLeft(`${t.date} :  ${ds} -${de}`);
    const addr = (printSettings?.address || '').trim();
    if (addr) payload += fmtLeft(`Address :  ${addr}`);
    payload += fmtLine();
    // Collection Entries header
    payload += fmtCenter(`: ${t.milkEntries || 'Collection Entries'} :`, { bold: true });
    // 31-character table on 58mm. Rows that do not fit are printed as
    // labelled details; never cut off a saved quantity, rate or amount.
    const specs = [
        { label: 'Date/S', width: 7 }, { label: 'Qty', width: 4 },
        { label: 'FAT', width: 3 }, { label: 'SNF', width: 3 },
        { label: 'Rate', width: 4 }, { label: 'Amt', width: 5 },
    ];
    payload += thermalTableRow(specs.map(col => ({ ...col, value: col.label, align: 'left' as const })), { bold: true });
    if (collections.length === 0) {
        payload += fmtCenter('- No entries -');
    } else {
        for (const c of collections) {
            const values = [formatDateShortDMShift(c.date, c.shift), thermalNumber(c.quantity, 1), thermalNumber(c.fat, 1), thermalNumber(c.snf, 1), thermalNumber(c.rate, 1), thermalNumber(c.amount, 1)];
            payload += thermalTableRow(specs.map((col, i) => ({ ...col, value: values[i], align: i === 0 ? 'left' as const : 'right' as const })));
        }
    }
    // Totals
    const totalQty = collections.reduce((s, c) => s + (c.quantity || 0), 0);
    const totalAmt = collections.reduce((s, c) => s + (c.amount || 0), 0);
    const avgRate = totalQty > 0 ? totalAmt / totalQty : 0;
    // Use same values as payment's total if collections empty? fallback to payment total
    const displayQty = collections.length ? totalQty : (0);
    const displayAmt = collections.length ? totalAmt : (p.entriesAmount ?? p.totalMilkAmount ?? 0);
    const displayAvg = collections.length ? avgRate : 0;
    // Keep the previously displayed two-decimal precision, omitting only
    // unnecessary .00 for rate/amount as in the requested compact summary.
    const qtyText = displayQty.toFixed(2);
    const rateText = displayAvg.toFixed(2).replace(/\.00$/, '');
    const amountText = displayAmt.toFixed(2).replace(/\.00$/, '');
    if ([qtyText, rateText, amountText].every(value => value.length <= 10)) {
        payload += threeCol(qtyText, rateText, amountText);
    } else {
        // Oversized values must not overlap or lose digits on a 58mm printer.
        payload += twoCol(`${t.totalQty} :`, qtyText);
        payload += twoCol(`${t.averageRate} :`, rateText);
        payload += twoCol(`${t.totalAmount} :`, amountText);
    }
    payload += feed(1);
    payload += fmtLine();
    // Payment Slip section
    payload += fmtCenter(`${t.paymentSlip} :`, { bold: true });
    payload += twoCol(`${t.lastPayment} :`, (p.previousBalance || 0).toFixed(2));
    // Only show a split when it was actually saved with the payment.
    const hasSavedSplit = p.entriesAmount != null && p.extraMilkAmount != null;
    const milkAmountValue = p.totalMilkAmount ?? 0;
    const milkEquation = hasSavedSplit
        ? `${thermalNumber(p.entriesAmount)} + ${thermalNumber(p.extraMilkAmount)} = ${thermalNumber(milkAmountValue)}`
        : milkAmountValue.toFixed(2);
    payload += twoCol(`${t.milkAmount} :`, milkEquation);
    // Advance / Total payable exactly like the Payment screen; if an older payment has
    // no stored advance value, the settled advances of the payment are summed instead.
    const settledAdvances: any[] = Array.isArray((p as any).settledAdvances) ? (p as any).settledAdvances : [];
    const advanceFromRows = settledAdvances.reduce(
        (sum, a: any) => sum + (Number(a?.settledAmount) || Number(a?.amount) || 0),
        0,
    );
    // Preserve the existing legacy display fallback: older API records may
    // contain schema-default zeros rather than a recorded settlement value.
    const advanceValue = (p.totalAdvanceDeduction || 0) > 0 ? (p.totalAdvanceDeduction || 0) : advanceFromRows;
    const payableValue = (p.netPayable || 0) !== 0
        ? (p.netPayable || 0)
        : milkAmountValue - advanceValue + (p.previousBalance || 0);
    payload += twoCol(`${t.advanceProduct} :`, advanceValue.toFixed(2));
    payload += twoCol(`${t.totalPayable} :`, payableValue.toFixed(2));
    payload += twoCol(`${t.paidAmount} :`, (p.amount || 0).toFixed(2));
    payload += fmtLine();
    payload += twoCol(`${t.closingBal} :`, (p.closingBalance || 0).toFixed(2), { bold: true });
    // This slip has no extra blank row between closing balance and footer.
    payload += brandedFooter(printSettings?.extraInfo?.trim() || t.thankYou).slice(1);
    return payload;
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
