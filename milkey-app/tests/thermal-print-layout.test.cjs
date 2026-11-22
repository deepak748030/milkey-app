const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

const labels = {
    paymentSlip:'Payment Slip', milkEntries:'Milk Entries', code:'Code', name:'Name', date:'Date',
    from:'From', till:'Till', member:'Customer', lastPayment:'Last Payment', milkAmount:'Milk Amount',
    advanceProduct:'Advance / Product', totalPayable:'Total Payable', paidAmount:'Paid Amount', closingBal:'Closing Bal',
    totalQty:'Total Qty', averageRate:'Average Rate', totalAmount:'Total Amount', thankYou:'Thank You',
    sellingAdvance:'Selling Advance', qty:'Qty', rate:'Rate', total:'Total'
};
const modules = {};
function load(name) {
    if (modules[name]) return modules[name];
    if (name === './printTranslations') return { getThermalSlipLabels: () => labels };
    const file = path.join(__dirname, '../lib', `${name.replace('./','')}.ts`);
    const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName:file, compilerOptions: { module:ts.ModuleKind.CommonJS } }).outputText;
    const mod = { exports:{} }; modules[name] = mod.exports;
    vm.runInNewContext(output, { module:mod, exports:mod.exports, require:load, console, Date, Number, Math, Array, String, Set });
    return mod.exports;
}
const fmt = load('./printFormat');
const table = load('./thermalTable');
const builders = load('./slipPrint');
// A simple ASCII/DantSu layout checker that accounts for equal-width columns.
function printedWidth(line) {
    const columns = line.split(/\[(?:L|C|R)\]/).filter(Boolean).map(s => s.replace(/<[^>]*>/g, ''));
    if (columns.length === 1) return columns[0].length;
    if (columns.length === 2) return Math.max(16, columns[0].length) + columns[1].length;
    return columns.reduce((n, c) => n + Math.max(10, c.length), 0);
}
function checkWidths(payload) {
    for (const line of payload.split('\n').filter(Boolean)) {
        assert.ok(printedWidth(line) <= 32, `overflow ${printedWidth(line)}: ${JSON.stringify(line)}`);
    }
}

test('short two-column lines fit real DantSu halves; long values continue intact', () => {
    const simple = fmt.twoCol('Milk Amount :', '690 + 53 = 743');
    assert.equal(simple.split('\n').filter(Boolean).length, 1);
    checkWidths(simple);
    const long = fmt.twoCol('Milk Amount :', '690.55 + 53000.27 = 53690.82');
    assert.equal(long.split('\n').filter(Boolean).length, 2);
    assert.ok(long.includes('690.55 + 53000.27 = 53690.82'));
    checkWidths(long);
    // Total length fits 32, but DantSu reserves 16 characters for the left.
    const overRightHalf = fmt.twoCol('Qty:', '12345678901234567');
    assert.equal(overRightHalf.split('\n').filter(Boolean).length, 2);
    checkWidths(overRightHalf);
});

test('headers and names wrap safely using the normal native font', () => {
    const header = fmt.headerTitle('A REALLY LONG DAIRY NAME FOR THE FARMERS OF INDIA');
    assert.doesNotMatch(header, /size=['\"](?:big|wide)/);
    assert.match(header, /FARMERS/); assert.match(header, /INDIA/); checkWidths(header);
    const name = fmt.left('Name: An Exceptionally Long Customer Name That Must Remain Visible');
    assert.match(name, /Exceptionally/); assert.match(name, /Visible/); checkWidths(name);
});

test('compact table keeps decimals, and oversized values use labelled rows without loss', () => {
    const specs = [
        { label:'Date/S', value:'23/11-E', width:7 }, { label:'Qty', value:'6.5', width:4 },
        { label:'FAT', value:'0.0', width:3 }, { label:'SNF', value:'0.0', width:3 },
        { label:'Rate', value:'60.0', width:4 }, { label:'Amt', value:'390.0', width:5 },
    ];
    const row = table.thermalTableRow(specs); assert.equal(row.split('\n').filter(Boolean).length, 1); checkWidths(row);
    const large = table.thermalTableRow(specs.map(s => s.label === 'Amt' ? { ...s, value:'123456.78' } : s));
    assert.match(large, /123456\.78/); assert.match(large, /6\.5/); assert.match(large, /Rate/); checkWidths(large);
    assert.equal(table.thermalNumber(null), '-'); assert.equal(table.thermalNumber(0, 1), '0.0');
    assert.equal(table.thermalNumber(6.525, 1), '6.525');
});

test('joint settlement slip fits 58mm and prints the saved payment values', () => {
    const payment = { farmer:{code:'1',name:'Deepak chauhan'}, date:'2026-11-23T12:00:00Z', periodStart:'2026-11-23T12:00:00Z', periodEnd:'2026-11-23T12:00:00Z', previousBalance:-376, entriesAmount:690, extraMilkAmount:53, totalMilkAmount:743, totalAdvanceDeduction:767, netPayable:-400, amount:500, closingBalance:-900 };
    const rows = [{date:payment.date,shift:'evening',quantity:5,fat:0,snf:0,rate:60,amount:300}, {date:payment.date,shift:'morning',quantity:6.5,fat:0,snf:0,rate:60,amount:390}];
    const payload = builders.buildJointCollectionPaymentSlipPayload(payment, rows, {dairyName:'Madhusudan',address:'Jhalmuri',mobileNumber:'7489301982'});
    checkWidths(payload);
    assert.match(payload, /Date\/S\s+Qty\s+FAT\s+SNF\s+Rate\s+Amt/);
    assert.match(payload, /23\/11-E\s+5\.0\s+0\.0\s+0\.0\s+60\.0\s+300\.0/);
    assert.match(payload, /690 \+ 53 = 743/); assert.match(payload, /-400\.00/); assert.match(payload, /-900\.00/);
    assert.equal(payment.netPayable, -400); assert.equal(rows[0].amount, 300);
});

test('legacy payment display fallback remains unchanged', () => {
    const p = { farmer:{name:'A'},date:'2026-11-23',entriesAmount:10,extraMilkAmount:0,totalMilkAmount:10,totalAdvanceDeduction:0,settledAdvances:[{amount:7}],previousBalance:20,netPayable:0,amount:0,closingBalance:0 };
    const payload = builders.buildJointCollectionPaymentSlipPayload(p, [], {});
    assert.match(payload, /Advance \/ Product :\[R\]7\.00/);
    assert.match(payload, /Total Payable :\[R\]23\.00/);
    checkWidths(payload);
});

test('selling payment uses stored signed advance and includes paise', () => {
    const p = {member:{name:'Prem'}, date:'2026-11-23', previousBalance:-10.25, totalSellAmount:350.5, advanceApplied:600, advanceEffect:'add', netPayable:940.25, amount:100.25, closingBalance:840 };
    const payload = builders.buildSellingPaymentSlipPayload(p, {});
    assert.match(payload, /\+600\.00/); assert.match(payload, /940\.25/); assert.match(payload, /100\.25/);
    checkWidths(payload);
});

test('long labels and Hindi three-column lines remain complete and bounded', () => {
    const long = fmt.labelValueWrap('A label which is more than thirty two characters long:', 'A customer with a long name');
    assert.match(long, /characters/); assert.match(long, /customer/); assert.match(long, /name/); checkWidths(long);
    const hindi = fmt.threeCol('23/11/2026', 'पूरी सूची', 'सुबह');
    assert.equal(hindi.split('\n').filter(Boolean).length, 3);
    assert.doesNotMatch(hindi, /\[C\]|\[R\]/);
});

test('receipt sections have intentional gaps while adjacent item rows stay evenly spaced', () => {
    const header = fmt.brandedHeader({dairyName:'Dairy'});
    assert.ok(header.endsWith('[L]' + '.'.repeat(32) + '\n\n'));
    assert.ok(fmt.brandedFooter('Thank you').startsWith('\n[L]' + '.'.repeat(32) + '\n'));
    const p = {farmer:{name:'A'},date:'2026-11-23',totalMilkAmount:100,totalAdvanceDeduction:0,netPayable:100};
    const rows = [
        {date:p.date,shift:'evening',quantity:5,rate:10,amount:50},
        {date:p.date,shift:'morning',quantity:5,rate:10,amount:50},
    ];
    const payload = builders.buildJointCollectionPaymentSlipPayload(p, rows, {});
    assert.match(payload, /23\/11-E[^\n]*\n\[L\]23\/11-M/);
    assert.match(payload, /23\/11-M[^\n]*\n\n\[L\]\.\.+\n\[L\]Total Qty/);
    assert.match(payload, /Total Amount[^\n]*\n\n\[L\]\.\.+\n\[C\]<b>Payment Slip/);
    checkWidths(payload);
});

test('selling customer advance prints visible records, full values, and the partial-list scope', () => {
    const advancePrint = load('./sellingAdvancePrint');
    const rows = [{name:'Prem Singh with a very long customer name that wraps', note:'A long advance note that must not be cut off anywhere', amount:12345.67, remaining:2345.45, date:'2026-11-23T12:00:00Z', status:'Partial'}];
    const before = JSON.stringify(rows);
    const payload = advancePrint.buildSellingAdvanceReportPayload(rows, {dairyName:'Sample Dairy', address:'Test Village', mobileNumber:'1234567890'}, 25);
    checkWidths(payload);
    assert.match(payload, /SAMPLE DAIRY/);
    assert.match(payload, /Showing 1 of 25 records/);
    assert.match(payload, /customer name/); assert.match(payload, /wraps/);
    assert.match(payload, /advance note/); assert.match(payload, /anywhere/);
    assert.match(payload, /12345\.67/); assert.match(payload, /2345\.45/); assert.match(payload, /Partial/);
    assert.equal(JSON.stringify(rows), before);
    assert.doesNotMatch(advancePrint.buildSellingAdvanceReportPayload(rows, null, 1), /Showing 1 of/);
});

test('selling advance uses Bluetooth, and handles disconnected, empty and false/rejected prints', async () => {
    const { printSellingAdvanceReport } = load('./sellingAdvancePrint');
    const rows = [{name:'Customer', note:'-', amount:100, remaining:50, date:'2026-11-23', status:'Partial'}];
    let calls = 0, sent = '';
    const printer = async payload => { calls++; sent = payload; return true; };
    assert.equal(await printSellingAdvanceReport([], null, 0, true, printer), 'empty');
    assert.equal(await printSellingAdvanceReport(rows, null, 1, false, printer), 'disconnected');
    assert.equal(calls, 0);
    assert.equal(await printSellingAdvanceReport(rows, null, 1, true, printer), 'printed');
    assert.equal(calls, 1); assert.match(sent, /Customer/); assert.match(sent, /50\.00/);
    assert.equal(await printSellingAdvanceReport(rows, null, 1, true, async () => false), 'failed');
    assert.equal(await printSellingAdvanceReport(rows, null, 1, true, async () => { throw Error('printer'); }), 'failed');
    const screen = fs.readFileSync(path.join(__dirname, '../app/selling-advance.tsx'), 'utf8');
    assert.match(screen, /useBluetoothPrinter\(\)/);
    assert.match(screen, /printSellingAdvanceReport\(rows, printSettings, totalCount, isPrinterConnected, printText\)/);
    assert.match(screen, /loadedQuery !== queryKey/);
    assert.doesNotMatch(screen, /Print\.printAsync\(/);
    assert.match(screen, /Print\.printToFileAsync\(/); // PDF still works independently
});
