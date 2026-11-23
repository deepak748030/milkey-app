const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const modules = {};
function load(name) {
    if (name === './printTranslations') return {getThermalSlipLabels: () => ({})};
    if (modules[name]) return modules[name];
    const file = path.join(__dirname, '../lib', `${name.replace('./','')}.ts`);
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {fileName:file, compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const mod = {exports:{}}; modules[name] = mod.exports;
    vm.runInNewContext(js, {module:mod, exports:mod.exports, require:load, String, Number, Math, Array});
    return mod.exports;
}
const {sellingBalanceReportRow} = load('./sellingBalanceReportPrint');
const fmt = load('./printFormat');

test('number, customer and signed balance appear on the same row without a Balance label', () => {
    const records = [['Doo',900], ['Chayan',1299], ['Prem Singh',1050], ['Ram Kumar',340]];
    const result = records.map(([name, balance], i) => sellingBalanceReportRow(i, name, balance)).join('');
    assert.equal(result, '[L]1. Doo[R]+Rs 900\n[L]2. Chayan[R]+Rs 1299\n[L]3. Prem Singh[R]+Rs 1050\n[L]4. Ram Kumar[R]+Rs 340\n');
    assert.equal(sellingBalanceReportRow(9, 'Name', -42), '[L]10. Name[R]-Rs 42\n');
    assert.equal(sellingBalanceReportRow(0, 'Name', 0), '[L]1. Name[R]Rs 0\n');
    assert.equal(sellingBalanceReportRow(0, 'Name', 1.75), '[L]1. Name[R]+Rs 2\n'); // existing rounding is unchanged
    assert.equal(sellingBalanceReportRow(0, 'प्रेम सिंह', 250), '[L]1. प्रेम सिंह[R]+Rs 250\n');
});

test('long customer names and very large balances are not truncated', () => {
    const row = sellingBalanceReportRow(99, 'A very long customer name with several words', 123456789012345);
    assert.match(row, /100\. A very long customer/);
    assert.match(row, /customer name/);
    assert.match(row, /with several words/);
    assert.match(row, /\+Rs 123456789012345/);
    assert.doesNotMatch(row, /Balance:/);
});

test('actual selling report handler prints all rows and retains original summary', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../app/(tabs)/selling.tsx'), 'utf8');
    const segment = source.slice(source.indexOf('    const handleReportPrint = async () => {'), source.indexOf('    // Download milk entries PDF for selected payment member'))
        .replace('const handleReportPrint =', 'module.exports =');
    const js = ts.transpileModule(segment, {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const data = [{_id:'1', name:'Doo', totalBalance:900}, {_id:'2', name:'Prem Singh', totalBalance:1050}];
    const copy = JSON.stringify(data), mod = {exports:{}}; let payload = '';
    const labels = {memberBalanceReport:'Member Balance Report', member:'Member', totalMembers:'Total Members', netBalance:'Net Balance'};
    vm.runInNewContext(js, {module:mod, exports:mod.exports, balanceReportData:data, reportMemberFilter:'', balanceReportSummary:{netBalance:1950}, topPrintSettings:{}, isPrinterConnected:true,
        getThermalSlipLabels:()=>labels, brandedHeader:fmt.brandedHeader, brandedFooter:fmt.brandedFooter, fmtCenter:fmt.center, fmtLeft:fmt.left, fmtLine:fmt.line, twoCol:fmt.twoCol, sellingBalanceReportRow,
        printText:async value=>{payload=value;return true;}, notifyPrinterDisconnected:()=>{}, showAlert:()=>{throw new Error('unexpected alert')}, Number, String, Math});
    await mod.exports();
    assert.ok(payload.includes('[L]1. Doo[R]+Rs 900\n[L]2. Prem Singh[R]+Rs 1050\n'));
    assert.doesNotMatch(payload, /\[L\]Balance:/);
    assert.match(payload, /Total Members:\[R\]2/);
    assert.match(payload, /Net Balance:<\/b>\[R\]<b>Rs 1950/);
    assert.equal(JSON.stringify(data), copy);
});
