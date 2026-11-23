import { twoCol } from './printFormat';

/** One numbered customer and their balance, using the report's existing
 * signed, whole-rupee display. Long names or amounts wrap without truncation. */
export function sellingBalanceReportRow(index: number, name: string, totalBalance: number): string {
    const balance = Number(totalBalance || 0);
    const amount = `${balance < 0 ? '-' : balance > 0 ? '+' : ''}Rs ${Math.abs(balance).toFixed(0)}`;
    return twoCol(`${index + 1}. ${name}`, amount);
}
