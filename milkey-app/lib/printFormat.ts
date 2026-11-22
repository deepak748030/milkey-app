/**
 * Print payload helpers for `react-native-thermal-printer` (DantSu engine).
 *
 * The library accepts a string payload using a tag-based formatting language:
 *   [L] left aligned
 *   [C] centered
 *   [R] right aligned
 *   <b>...</b>     bold
 *   <u>...</u>     underline
 *   <font size='big'|'tall'|'wide'|'normal'>...</font>
 *
 * Designed primarily for 58mm thermal printers (e.g. Shreyans SR588 / SR58B,
 * MTP-2, TVS, XPrinter, Rongta, Sunmi). 58mm prints with ~32 chars per line
 * in the default font.
 */

export const COLUMN_WIDTH_58 = 32;
export const COLUMN_WIDTH_80 = 48;

const NEW_LINE = '\n';

/** Sanitise text so DantSu tag parser doesn't get confused by stray brackets. */
function safe(text: string | number | undefined | null): string {
    if (text === undefined || text === null) return '';
    return String(text).replace(/[\[\]]/g, '');
}

/** Single horizontal separator line. */
export function line(width: number = COLUMN_WIDTH_58, char: string = '.', command: string = ''): string {
    return `[L]${command}${char.repeat(width)}` + NEW_LINE;
}

/**
 * ESC/POS raw-command passthrough helpers.
 *
 * The DantSu payload syntax has no line-spacing tag, but raw ESC/POS
 * command bytes embedded in a line's text are forwarded to the printer
 * unchanged. They count toward the column's character width, so only
 * attach them to full-width separator lines (padding there is already 0).
 */

/** ESC 3 n — set line spacing to `dots` (e.g. 48 ≈ 1.5x of the default 32-dot pitch). */
export function setLineSpacing(dots: number): string {
    return '\x1B\x33' + String.fromCharCode(Math.max(0, Math.min(255, Math.round(dots))));
}

/** ESC 2 — restore the printer's default line spacing. */
export function resetLineSpacing(): string {
    return '\x1B\x32';
}

/** Bold double separator line. */
export function doubleLine(width: number = COLUMN_WIDTH_58): string {
    return `[L]${'='.repeat(width)}` + NEW_LINE;
}

/** Centered title row, supports bold + double height via `big`. */
export function title(text: string, opts: { big?: boolean; bold?: boolean } = {}): string {
    const { big = true, bold = true } = opts;
    let inner = safe(text);
    if (bold) inner = `<b>${inner}</b>`;
    if (big) inner = `<font size='big'>${inner}</font>`;
    return `[C]${inner}` + NEW_LINE;
}

/** Use the printer's normal native font for legible, consistent 58mm headers. */
export function headerTitle(text: string, width: number = COLUMN_WIDTH_58): string {
    const value = safe(text).trim().toUpperCase();
    if (!value) return '';
    return wrapText(value, width).map(part => `[C]<b>${part}</b>`).join(NEW_LINE) + NEW_LINE;
}

/** Wrap at words where possible, never discard a long name or number. */
function wrapText(text: string, width: number): string[] {
    const chars = Array.from(text.replace(/[\r\n]+/g, ' ').trim());
    if (!chars.length) return [''];
    const lines: string[] = [];
    const limit = Math.max(1, width);
    while (chars.length > limit) {
        let split = -1;
        for (let i = limit; i > 0; i--) if (chars[i] === ' ') { split = i; break; }
        if (split <= 0) split = limit;
        lines.push(chars.splice(0, split).join('').trimEnd());
        while (chars[0] === ' ') chars.shift();
    }
    if (chars.length) lines.push(chars.join('').trimEnd());
    return lines;
}

export interface ReceiptBrandingOptions {
    dairyName?: string;
    mobileNumber?: string;
    address?: string;
    showMobileOnReceipt?: boolean;
    width?: number;
    /**
     * Raw ESC/POS command bytes placed on the closing divider line
     * (e.g. `setLineSpacing(n)`), so everything below prints with that
     * line pitch. Use ASCII-only commands — Devanagari preprocessing
     * keeps these lines as native text.
     */
    lineCommand?: string;
}

/** Common thermal receipt top: Dairy name + optional address + mobile. */
export function brandedHeader(opts: ReceiptBrandingOptions = {}): string {
    const w = opts.width ?? COLUMN_WIDTH_58;
    let p = '';
    p += headerTitle(opts.dairyName || 'MILKEY DAIRY', w);
    if (opts.address) p += center(opts.address);
    if (opts.showMobileOnReceipt !== false && opts.mobileNumber) p += center('PH: ' + opts.mobileNumber);
    p += line(w, '.', opts.lineCommand || '');
    // One blank line separates branding from the receipt body. Item rows
    // themselves retain the printer's normal, consistent line pitch.
    p += feed(1);
    return p;
}

/**
 * Common thermal receipt bottom: a single closing note line.
 * The user-configured `extraInfo` is treated as the footer text and falls
 * back to "Thank You !" when empty, matching the Print Settings default.
 * `lineCommand` places raw ESC/POS bytes on the opening divider line
 * (e.g. `resetLineSpacing()` to restore the default pitch for the footer).
 */
export function brandedFooter(extraInfo?: string, width: number = COLUMN_WIDTH_58, lineCommand: string = ''): string {
    // Keep the closing note visually separate from the last body row.
    let p = feed(1) + line(width, '.', lineCommand);
    const note = safe(extraInfo).trim() || 'Thank You !';
    p += center(note);
    p += feed(4);
    return p;
}

/** Centered normal-size line; long text continues without truncation. */
export function center(text: string, opts: { bold?: boolean } = {}): string {
    const raw = safe(text);
    const parts = Array.from(raw).length <= COLUMN_WIDTH_58 ? [raw] : wrapText(raw, COLUMN_WIDTH_58);
    return parts.map(part => `[C]${opts.bold ? `<b>${part}</b>` : part}`).join(NEW_LINE) + NEW_LINE;
}

/** Left aligned line. Short fixed-column rows retain their exact spacing. */
export function left(text: string, opts: { bold?: boolean } = {}): string {
    const raw = safe(text);
    const parts = Array.from(raw).length <= COLUMN_WIDTH_58 ? [raw] : wrapText(raw, COLUMN_WIDTH_58);
    return parts.map(part => `[L]${opts.bold ? `<b>${part}</b>` : part}`).join(NEW_LINE) + NEW_LINE;
}

/**
 * Two-column row with a safe 58mm fallback. Keep normal rows right-aligned;
 * long labels/values move to separate complete rows rather than overlap or
 * wrap unpredictably in the printer's firmware. Never truncate amounts.
 */
export function twoCol(left: string, right: string, opts: { bold?: boolean; width?: number } = {}): string {
    const width = opts.width ?? COLUMN_WIDTH_58;
    const l = safe(left).replace(/[\r\n]+/g, ' ').trim();
    const r = safe(right).replace(/[\r\n]+/g, ' ').trim();
    const style = (value: string) => opts.bold ? `<b>${value}</b>` : value;
    const leftLength = Array.from(l).length;
    const rightLength = Array.from(r).length;
    // DantSu reserves half of the line for the left column. A long right
    // value cannot borrow its unused space and would wrap on real paper.
    const rightFits = rightLength <= Math.floor(width / 2);
    if (rightFits && leftLength + rightLength + 1 <= width) {
        return `[L]${style(l)}[R]${style(r)}` + NEW_LINE;
    }
    const labelLines = wrapText(l, width).map(part => `[L]${style(part)}`);
    const valueLines = wrapText(r, width).map(part => `[R]${style(part)}`);
    return [...labelLines, ...valueLines].join(NEW_LINE) + NEW_LINE;
}

/** Label + value row for names: uses the full line before wrapping continuation under the value. */
export function labelValueWrap(label: string, value: string, width: number = COLUMN_WIDTH_58): string {
    const safeLabel = safe(label).replace(/[\r\n]+/g, ' ').trim();
    const text = safe(value).replace(/[\r\n]+/g, ' ').trim() || '-';
    const prefix = `${safeLabel} `;
    const prefixLength = Array.from(prefix).length;
    // Very long labels need their own rows; indentation must never consume
    // the whole paper width or split surrogate pairs in the value.
    if (prefixLength >= width) {
        return wrapText(safeLabel, width).map(part => `[L]${part}`).join(NEW_LINE) + NEW_LINE
            + wrapText(text, width).map(part => `[L]${part}`).join(NEW_LINE) + NEW_LINE;
    }
    const chars = Array.from(text);
    const lines: string[] = [];
    let first = true;
    while (chars.length) {
        const lead = first ? prefix : ' '.repeat(prefixLength);
        const available = Math.max(1, width - prefixLength);
        let count = Math.min(available, chars.length);
        if (chars.length > available) {
            for (let i = available; i > 0; i--) {
                if (chars[i] === ' ') { count = i; break; }
            }
        }
        lines.push(`[L]${lead}${chars.splice(0, count).join('').trimEnd()}`);
        while (chars[0] === ' ') chars.shift();
        first = false;
    }
    return lines.join(NEW_LINE) + NEW_LINE;
}

/** Three-column row: left + center + right. */
export function threeCol(c1: string, c2: string, c3: string, opts: { bold?: boolean } = {}): string {
    const values = [safe(c1), safe(c2), safe(c3)];
    // Each DantSu column receives approximately a third of the line.
    // Hindi bitmap preprocessing only understands one or two aligned fields.
    if (values.some(value => /[\u0900-\u097F]/.test(value) || Array.from(value).length > Math.floor(COLUMN_WIDTH_58 / 3))) {
        return values.map(value => left(value, opts)).join('');
    }
    const [a, b, c] = values.map(value => opts.bold ? `<b>${value}</b>` : value);
    return `[L]${a}[C]${b}[R]${c}` + NEW_LINE;
}

/** Append empty feed lines (for tear-off space). */
export function feed(lines: number = 3): string {
    return NEW_LINE.repeat(Math.max(0, lines));
}

/** ---------------------------------------------------------------- */
/** High-level builders                                                */
/** ---------------------------------------------------------------- */

export interface ReceiptOptions {
    dairyName?: string;
    ownerName?: string;
    mobile?: string;
    address?: string;
    farmerCode?: string;
    farmerName?: string;
    date?: string;
    shift?: string;
    quantity?: string | number;
    fat?: string | number;
    snf?: string | number;
    rate?: string | number;
    amount?: string | number;
    extraInfo?: string;
    width?: number;
}

/** Build a milk-collection receipt payload. */
export function buildReceiptPayload(opts: ReceiptOptions): string {
    const w = opts.width ?? COLUMN_WIDTH_58;
    // Lazy require to avoid circular import (printTranslations -> languageStore).
    const { getThermalSlipLabels } = require('./printTranslations') as typeof import('./printTranslations');
    const t = getThermalSlipLabels();
    let p = '';

    p += brandedHeader({ dairyName: opts.dairyName, address: opts.address, mobileNumber: opts.mobile, width: w });
    if (opts.ownerName) p += center(opts.ownerName);

    if (opts.farmerCode) p += twoCol(`${t.code}:`, String(opts.farmerCode));
    if (opts.farmerName) p += twoCol(`${t.name}:`, String(opts.farmerName));
    if (opts.date) p += twoCol(`${t.date}:`, String(opts.date));
    if (opts.shift) p += twoCol(`${t.shift}:`, String(opts.shift));

    p += line(w);

    if (opts.quantity !== undefined) p += twoCol(`${t.qty} (L):`, String(opts.quantity));
    if (opts.fat !== undefined) p += twoCol(`${t.fat}:`, String(opts.fat));
    if (opts.snf !== undefined) p += twoCol(`${t.snf}:`, String(opts.snf));
    if (opts.rate !== undefined) p += twoCol(`${t.rate}:`, String(opts.rate));

    p += line(w);

    if (opts.amount !== undefined) {
        p += twoCol(`${t.total}:`, 'Rs ' + String(opts.amount), { bold: true });
    }

    p += doubleLine(w);

    if (opts.extraInfo) p += center(opts.extraInfo);
    p += center(t.thankYou);
    p += feed(4);
    return p;
}

/** ---------------------------------------------------------------- */
/** HTML helpers (used by PDF / WebView slips/reports)                 */
/** ---------------------------------------------------------------- */

export interface HtmlBrandingSettings {
    dairyName?: string;
    address?: string;
    mobileNumber?: string;
    showMobileOnReceipt?: boolean;
    extraInfo?: string;
}

function escapeHtml(value: string | undefined | null): string {
    if (value === undefined || value === null) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * HTML branded header block (dairy name, address, mobile if enabled).
 * Use inside the <body> at the top of any printable HTML/PDF document.
 */
export function brandedHeaderHtml(settings: HtmlBrandingSettings | null | undefined, opts: { compact?: boolean } = {}): string {
    if (!settings) return '';
    const dairyName = escapeHtml((settings.dairyName || '').trim());
    const address = escapeHtml((settings.address || '').trim());
    const mobile = escapeHtml((settings.mobileNumber || '').trim());
    const showMobile = settings.showMobileOnReceipt !== false;
    const parts: string[] = [];
    if (dairyName) {
        parts.push(`<div style="text-align:center;font-weight:700;font-size:${opts.compact ? '14px' : '18px'};text-transform:uppercase;margin-bottom:4px;color:#22c55e;">${dairyName}</div>`);
    }
    if (address) {
        parts.push(`<div style="text-align:center;font-size:12px;color:#555;margin-bottom:2px;">${address}</div>`);
    }
    if (showMobile && mobile) {
        parts.push(`<div style="text-align:center;font-size:12px;color:#555;margin-bottom:6px;">📞 ${mobile}</div>`);
    }
    return parts.join('');
}

/**
 * HTML branded footer block (extra note + Thank You).
 * Use inside the <body> at the bottom of any printable HTML/PDF document.
 */
export function brandedFooterHtml(settings: HtmlBrandingSettings | null | undefined): string {
    if (!settings) return '';
    const note = escapeHtml((settings.extraInfo || '').trim() || 'Thank You !');
    const parts: string[] = [];
    if (note) {
        parts.push(`<div style="text-align:center;font-size:12px;color:#444;margin-top:14px;padding:8px;border-top:1px dashed #ccc;font-style:italic;">${note}</div>`);
    }
    return parts.join('');
}

/** Build a printer self-test payload. */
export function buildTestPayload(): string {
    const { getThermalSlipLabels } = require('./printTranslations') as typeof import('./printTranslations');
    const t = getThermalSlipLabels();
    let p = '';
    p += title('MILKEY');
    p += center(`${t.print} ${t.test}`, { bold: true });
    p += line();
    p += twoCol(`${t.status}:`, t.connected);
    p += twoCol('Width:', '58mm');
    p += twoCol('Protocol:', 'ESC/POS');
    p += line();
    p += center(t.thankYou);
    p += feed(3);
    return p;
}
