const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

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
const {buildPurchaseShortSummaryHeading} = load('./purchaseSummaryPrint');

test('short summary labels morning and evening shift beside the date on 58mm', () => {
    for (const [shift, letter] of [['morning','M'], ['evening','E']]) {
        const result = buildPurchaseShortSummaryHeading('22/11/2026', shift);
        assert.equal(result, `[L]22/11/2026[R]Shift: ${letter}\n[C]Short Summary\n\n`);
        assert.ok(Math.max(16, '22/11/2026'.length) + `Shift: ${letter}`.length <= 32);
    }
});

test('Hindi labels stay together and long shift labels do not lose text', () => {
    labels = {shift:'पाली', morningShort:'सु', eveningShort:'शा', shortSummary:'संक्षिप्त सारांश'};
    assert.equal(buildPurchaseShortSummaryHeading('22/11/2026', 'evening'), '[L]22/11/2026[R]पाली: शा\n[C]संक्षिप्त सारांश\n\n');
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
        assert.ok(payload.includes(`[L]22/11/2026[R]Shift: ${expectedShift}\n[C]Short Summary\n`));
        assert.match(payload, /Bonus :\[R\]25\.00/); assert.match(payload, /Total Amount :\[R\]Rs 300\.00/);
        assert.equal(JSON.stringify(entries), snapshot);
    }
});
