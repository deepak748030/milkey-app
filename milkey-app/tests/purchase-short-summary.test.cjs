const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const zlib = require('node:zlib');

let labels = {shift:'Shift', morningShort:'M', eveningShort:'E', shortSummary:'Short Summary'};
const modules = {};
function load(name) {
    if (name === './printTranslations') return {getThermalSlipLabels: () => labels};
    if (modules[name]) return modules[name];
    const file = path.join(__dirname, '../lib', `${name.replace('./', '')}.ts`);
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {fileName:file, compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const mod = {exports:{}}; modules[name] = mod.exports;
    vm.runInNewContext(js, {module:mod, exports:mod.exports, require:load, String, Array, Number, Math});
    return mod.exports;
}
const {buildPurchaseShortSummaryHeading, buildPurchaseFullSummaryHeading} = load('./purchaseSummaryPrint');
const gapPattern = /\[L\]<img>data:image\/png;base64,([^<]+)<\/img>\n/g;
function checkCenteredGaps(result, dateLine, title) {
    const gaps = [...result.matchAll(gapPattern)];
    assert.equal(gaps.length, 2);
    assert.equal(gaps[0][1], gaps[1][1]);
    const png = Buffer.from(gaps[0][1], 'base64');
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 8);
    assert.equal(png.readUInt32BE(20), 15);
    assert.equal(png[24], 8); assert.equal(png[25], 0);
    const n = png.readUInt32BE(33);
    const raw = zlib.inflateSync(png.subarray(41, 41 + n));
    assert.equal(raw.length, 15 * 9);
    for (let y = 0; y < 15; y++) {
        assert.equal(raw[y * 9], 0);
        assert.deepEqual([...raw.subarray(y * 9 + 1, y * 9 + 9)], Array(8).fill(255));
    }
    const gap = gaps[0][0];
    assert.equal(result, `${dateLine}\n${gap}[C]${title}\n${gap}`);
}

test('short summary labels morning and evening shift beside the date on 58mm', () => {
    for (const [shift, letter] of [['morning','M'], ['evening','E']]) {
        const result = buildPurchaseShortSummaryHeading('22/11/2026', shift);
        checkCenteredGaps(result, `[L]22/11/2026[R]Shift: ${letter}`, 'Short Summary');
        assert.ok(Math.max(16, '22/11/2026'.length) + `Shift: ${letter}`.length <= 32);
    }
});

test('Hindi labels stay together and long shift labels do not lose text', () => {
    labels = {shift:'पाली', morningShort:'सु', eveningShort:'शा', shortSummary:'संक्षिप्त सारांश'};
    checkCenteredGaps(buildPurchaseShortSummaryHeading('22/11/2026', 'evening'), '[L]22/11/2026[R]पाली: शा', 'संक्षिप्त सारांश');
    labels = {shift:'An exceptionally long shift label', morningShort:'M', eveningShort:'E', shortSummary:'Short Summary'};
    const result = buildPurchaseShortSummaryHeading('22/11/2026', 'evening');
    assert.match(result, /exceptionally long/); assert.match(result, /label: E/); assert.match(result, /Short Summary/);
});

test('heading applies to purchase short summary only, not reports or full summary', () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/(tabs)/purchase.tsx'), 'utf8');
    const full = src.slice(src.indexOf('    const handleFullSummaryPrint'), src.indexOf('    const handleShortSummaryPrint'));
    const short = src.slice(src.indexOf('    const handleShortSummaryPrint'), src.indexOf('    // Batch print state'));
    assert.doesNotMatch(full, /buildPurchaseShortSummaryHeading/);
    assert.match(short, /if \(isReport\) \{[\s\S]*?\} else \{\s*payload \+= buildPurchaseShortSummaryHeading/);
    assert.match(short, /payload \+= twoCol\(`\$\{tShort\.totalAmount\}/);
});

test('actual purchase short-summary handler prints both shifts and keeps bonus and totals', async () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/(tabs)/purchase.tsx'), 'utf8');
    const segment = src.slice(src.indexOf('    const handleShortSummaryPrint'), src.indexOf('    // Batch print state')).replace('const handleShortSummaryPrint =', 'module.exports =');
    const js = ts.transpileModule(segment, {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const fmt = load('./printFormat');
    labels = {shift:'Shift', morningShort:'M', eveningShort:'E', shortSummary:'Short Summary'};
    const t = {...labels, to:'to', code:'Code', name:'Name', samples:'Samples', averageFatSnf:'Average FAT/SNF', averageRate:'Average Rate', totalQty:'Total Qty', totalAmount:'Total Amount', farmers:'Farmers'};
    const entries = [{farmerCode:'11',quantity:5,fat:6.5,snf:9,bonusAmount:25,amount:300}];
    const snapshot = JSON.stringify(entries);
    for (const [entryShift, expectedShift] of [['morning','M'], ['evening','E']]) {
        const mod = {exports:{}}; let payload = '';
        vm.runInNewContext(js, {module:mod, exports:mod.exports, useCallback:fn=>fn, setShowPrintTypeModal:()=>{}, printSource:'purchase', filteredReportCollections:entries, collections:entries, filteredReportTotals:{quantity:5,amount:300}, historyTotals:{quantity:5,amount:300}, selectedReportFarmer:null, entryDate:new Date('2026-11-22T12:00:00'), entryShift, reportStartDate:'', reportEndDate:'',
            getThermalSlipLabels:()=>t, formatDateStr:()=> '22/11/2026', formatDate:()=> '22/11/2026', receiptHeader:()=>fmt.brandedHeader({dairyName:'Dairy'}), receiptFooter:()=>fmt.brandedFooter('Yes !'), fmtLeft:fmt.left, fmtLine:fmt.line, twoCol:fmt.twoCol, buildPurchaseShortSummaryHeading, printText:async value=>{payload=value;return true;}, showAlert:()=>{}, Date, Number, String, Array, Math, Set});
        assert.equal(await mod.exports('purchase', {silent:true}),true);
        const heading = buildPurchaseShortSummaryHeading('22/11/2026', entryShift);
        assert.ok(payload.includes(heading + fmt.line()));
        checkCenteredGaps(heading, `[L]22/11/2026[R]Shift: ${expectedShift}`, 'Short Summary');
        assert.match(payload, /Bonus :\[R\]25\.00/); assert.match(payload, /Total Amount :\[R\]Rs 300\.00/);
        assert.equal(JSON.stringify(entries), snapshot);
    }
});


test('full and short headings have equal half-line gaps for both shifts without changing text', () => {
    labels = {shift:'Shift', morningShort:'M', eveningShort:'E', shortSummary:'Short Summary', fullSummary:'Full Summary'};
    for (const [shift, letter] of [['morning','M'], ['evening','E']]) {
        checkCenteredGaps(buildPurchaseFullSummaryHeading('23/11/2026', shift), `[L]23/11/2026[R]Shift: ${letter}`, 'Full Summary');
        checkCenteredGaps(buildPurchaseShortSummaryHeading('23/11/2026', shift), `[L]23/11/2026[R]Shift: ${letter}`, 'Short Summary');
    }
    labels = {shift:'पाली', morningShort:'सु', eveningShort:'शा', shortSummary:'संक्षिप्त सारांश', fullSummary:'पूर्ण सारांश'};
    checkCenteredGaps(buildPurchaseFullSummaryHeading('23/11/2026', 'evening'), '[L]23/11/2026[R]पाली: शा', 'पूर्ण सारांश');
    labels = {shift:'Shift', morningShort:'M', eveningShort:'E', shortSummary:'Short Summary'};
});
