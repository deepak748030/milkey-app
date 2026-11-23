const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const modules = {};
const labels = {shift:'Shift', morningShort:'M', eveningShort:'E', fullSummary:'Full Summary', shortSummary:'Short Summary'};
function load(name) {
    if (name === './printTranslations') return {getThermalSlipLabels: () => labels};
    if (modules[name]) return modules[name];
    const file = path.join(__dirname, '../lib', `${name.replace('./', '')}.ts`);
    const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {fileName:file, compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const mod = {exports:{}}; modules[name] = mod.exports;
    vm.runInNewContext(js, {module:mod, exports:mod.exports, require:load, String, Array, Number, Math, Date});
    return mod.exports;
}
const table = load('./purchaseFullSummaryTable');
const heading = load('./purchaseSummaryPrint');
function cells(payload, widths) {
    const row = payload.replace(/^\[L\]/, '').replace(/<\/?b>/g, '').replace(/\n$/, '');
    assert.equal(row.length, 32);
    let offset = 0;
    return Array.from(widths, width => { const value = row.slice(offset, offset + width).trim(); offset += width + 1; return value; });
}
function sample(code, time, quantity, fat, snf, rate, amount, shift = 'evening', day = 22) {
    return {farmerCode:String(code), createdAt:`2026-11-22T${time}:00`, date:`2026-11-${String(day).padStart(2, '0')}T12:00:00`, shift, quantity, fat, snf, rate, amount};
}

test('Purchase Full Summary: shift is labelled and photographed rows fit under each column', () => {
    const headingPayload = heading.buildPurchaseFullSummaryHeading('22/11/2026', 'evening');
    assert.match(headingPayload, /^\[L\]22\/11\/2026\[R\]Shift: E\n\[L\]<img>.*<\/img>\n\[C\]Full Summary\n\[L\]<img>.*<\/img>\n$/);
    assert.match(heading.buildPurchaseFullSummaryHeading('22/11/2026', 'morning'), /Shift: M/);
    const entries = [sample(4,'16:54',5,0,0,50,275), sample(3,'14:33',1,9.8,6.5,56.53,56.53), sample(2,'14:33',3,5.2,0,52,156), sample(1,'14:33',5,0,0,70,350)];
    const original = JSON.stringify(entries);
    const rows = entries.map(table.purchaseSummaryValues);
    const widths = table.purchaseSummaryWidths(rows);
    assert.equal([...widths].reduce((a,b) => a+b, 0) + 6, 32);
    const header = cells(table.purchaseSummaryHeader(widths), widths);
    assert.equal(header.length, 7); assert.equal(header[1], 'Time'); assert.equal(header[5], 'Rate'); assert.equal(header[6], 'Amt');
    rows.forEach(row => assert.deepEqual(cells(table.purchaseSummaryRow(row,widths), widths), [...row]));
    assert.equal(JSON.stringify(entries), original);
    assert.match(table.purchaseSummaryLegend(widths), /Cd=Code/);
});

test('Collection single-code report: pictured decimal values line up under Date/S, Qty, Fat, SNF, Rate, Amt', () => {
    const entries = [sample(11,'14:33',8.5,2.8,7.1,33.15,281.77,'evening',16), sample(11,'14:33',2,6.5,9,55,110,'morning',15), sample(11,'14:33',3.5,8.5,0,85,297.5,'morning',13), sample(11,'14:33',6.5,0,0,65,422.5,'evening',12)];
    const rows = entries.map(table.collectionReportValues);
    const widths = table.collectionReportWidths(rows);
    assert.equal([...widths].reduce((a,b) => a+b, 0) + 5, 32);
    assert.deepEqual(cells(table.collectionReportHeader(widths),widths), ['Date/S','Qty','Fat','SNF','Rate','Amt']);
    rows.forEach(row => assert.deepEqual(cells(table.collectionReportRow(row,widths),widths), [...row]));
    assert.equal(rows[0][0], '16/11-E'); assert.equal(rows[0][5], '281.77'); assert.equal(rows[1][0], '15/11-M');
});

test('large or unusually precise saved values are not silently truncated', () => {
    const entries = [sample(12345,'18:54',1234.5,12.34,10.21,123.456,123456.78), sample(9,'09:30',2,3,4,5,10)];
    for (const [makeValues, makeWidths, printRow] of [[table.purchaseSummaryValues, table.purchaseSummaryWidths, table.purchaseSummaryRow], [table.collectionReportValues, table.collectionReportWidths, table.collectionReportRow]]) {
        const rows = entries.map(makeValues), widths = makeWidths(rows);
        assert.ok([...widths].reduce((a,b) => a+b, 0) + widths.length - 1 <= 32);
        const payload = printRow(rows[0], widths);
        assert.match(payload, /1234\.5/); assert.match(payload, /12\.34/); assert.match(payload, /10\.21/);
        assert.match(payload, /123\.456/); assert.match(payload, /123456\.78/);
        assert.match(payload, /Qty:/); assert.match(payload, /Amt:/);
    }
});

test('Full Summary print paths use the new layouts without changing the summaries or bonus values', () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/(tabs)/purchase.tsx'), 'utf8');
    const full = src.slice(src.indexOf('    const handleFullSummaryPrint'), src.indexOf('    const handleShortSummaryPrint'));
    assert.match(full, /buildPurchaseFullSummaryHeading/);
    assert.match(full, /data\.map\(collectionReportValues\)/);
    assert.match(full, /collectionReportHeader\(reportWidths\)/);
    assert.match(full, /collectionReportRow\(reportRows\[index\], reportWidths\)/);
    assert.match(full, /purchaseSummaryRow\(purchaseRows\[index\], purchaseWidths\)/);
    assert.match(full, /bonusLine\(Number\(\(c as any\)\.bonusAmount\)/);
    assert.match(full, /totals\.amount\.toFixed\(2\)/);
    assert.match(full, /M=सुबह E=शाम/);
});

test('actual Full Summary handler emits the correct layout for both purchase and report', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../app/(tabs)/purchase.tsx'), 'utf8');
    const segment = source.slice(source.indexOf('    const handleFullSummaryPrint'), source.indexOf('    const handleShortSummaryPrint'))
        .replace('const handleFullSummaryPrint =', 'module.exports =');
    const js = ts.transpileModule(segment, {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const fmt = load('./printFormat');
    const fullLabels = {...labels, from:'From', to:'to', code:'Code', name:'Name', morning:'Morning', evening:'Evening', averageFatSnf:'Average FAT/SNF', samples:'Samples', totalQty:'Total Qty', avgRate:'Avg Rate', totalAmount:'Total Amount'};
    // Same four rows and bonus placement as the physical Slip With Bonus photo.
    const entries = [sample(11,'14:33',5,6.5,9,55,300,'morning',21), sample(11,'14:33',8.5,2.8,7.1,33.15,281.77,'evening',16), sample(11,'14:33',2,6.5,9,55,110,'morning',15), sample(11,'14:33',5,4.2,8.7,44,220,'evening',15)];
    entries[0].bonusAmount = 25; entries[0].bonusType = 'perLitre'; entries[0].bonusRate = 5;
    const original = JSON.stringify(entries);
    const totals = {quantity:20.5, amount:911.77};
    let sent = '';
    const mod = {exports:{}};
    vm.runInNewContext(js, {
        module:mod, exports:mod.exports, useCallback:fn => fn, setShowPrintTypeModal:()=>{},
        printSource:'purchase', filteredReportCollections:entries, collections:entries,
        filteredReportTotals:totals, historyTotals:totals, entryDate:new Date('2026-11-22T12:00:00'), entryShift:'evening',
        reportStartDate:'2026-11-11', reportEndDate:'2026-11-20', selectedReportFarmer:{code:'11',name:'Prem Singh'},
        getThermalSlipLabels:()=>fullLabels, formatDateStr:value=>value, formatDate:()=>'22 Nov 2026',
        receiptHeader:()=>fmt.brandedHeader({dairyName:'Madhusudan'}), receiptFooter:()=>fmt.brandedFooter('Yes !'),
        fmtLeft:fmt.left, fmtLine:fmt.line, twoCol:fmt.twoCol, ...table, ...heading,
        printText:async payload => {sent = payload; return true;}, showAlert:()=>{},
        Date, Number, String, Array, Math,
    });
    assert.equal(await mod.exports('report', {silent:true}), true);
    const reportRows = entries.map(table.collectionReportValues), reportWidths = table.collectionReportWidths(reportRows);
    assert.match(sent, /Code : 11/); assert.match(sent, /Prem Singh/);
    assert.doesNotMatch(sent, /<img>data:image\/png;base64,/); // report layout is unchanged
    assert.ok(sent.includes(table.collectionReportHeader(reportWidths) + table.collectionReportRow(reportRows[0], reportWidths)), JSON.stringify(sent));
    const bonus = fmt.twoCol('Bonus 5/L:', '+25.00', {bold:true});
    assert.ok(sent.includes(table.collectionReportRow(reportRows[0], reportWidths) + bonus + table.collectionReportRow(reportRows[1], reportWidths)));
    reportRows.forEach(row => assert.deepEqual(cells(table.collectionReportRow(row, reportWidths), reportWidths), [...row]));
    assert.match(sent, /Bonus 5\/L:/); assert.match(sent, /\+25\.00/); assert.match(sent, /911\.77/);
    assert.equal(JSON.stringify(entries), original);
    assert.equal(await mod.exports('purchase', {silent:true}), true);
    const purchaseRows = entries.map(table.purchaseSummaryValues), purchaseWidths = table.purchaseSummaryWidths(purchaseRows);
    assert.match(sent, /Shift: E/); assert.match(sent, /Full Summary/);
    assert.ok(sent.includes(heading.buildPurchaseFullSummaryHeading('2026-11-22', 'evening') + fmt.line()));
    assert.ok(sent.includes(table.purchaseSummaryHeader(purchaseWidths) + table.purchaseSummaryRow(purchaseRows[0], purchaseWidths)));
    assert.ok(sent.includes(table.purchaseSummaryRow(purchaseRows[1], purchaseWidths)));
    assert.match(sent, /Bonus 5\/L:/); assert.match(sent, /911\.77/);
    assert.equal(JSON.stringify(entries), original);

    // Full eleven-row non-bonus photograph, including all three problem rows.
    const photo = [
        sample(11,'14:33',8.5,2.8,7.1,33.15,281.77,'evening',16),
        sample(11,'14:33',2,6.5,9,55,110,'morning',15),
        sample(11,'14:33',5,4.2,8.7,44,220,'evening',15),
        sample(11,'14:33',5.1,12,0,120,612,'morning',14),
        sample(11,'14:33',1,6.5,0,65,65,'evening',14),
        sample(11,'14:33',3.5,8.5,0,85,297.5,'morning',13),
        sample(11,'14:33',5.2,10,0,100,520,'evening',13),
        sample(11,'14:33',5.2,0,0,50,260,'morning',12),
        sample(11,'14:33',6.5,0,0,65,422.5,'evening',12),
        sample(11,'14:33',5,0,0,65,325,'morning',11),
        sample(11,'14:33',5,0,0,8.5,42.5,'evening',11),
    ];
    const beforePhoto = JSON.stringify(photo), photoRows = photo.map(table.collectionReportValues);
    const photoWidths = table.collectionReportWidths(photoRows);
    assert.deepEqual(cells(table.collectionReportHeader(photoWidths),photoWidths), ['Date/S','Qty','Fat','SNF','Rate','Amt']);
    photoRows.forEach(row => assert.deepEqual(cells(table.collectionReportRow(row, photoWidths),photoWidths), [...row]));
    assert.equal(await mod.exports('report', {silent:true, data:photo, totals:{quantity:52, amount:3156.27}, farmer:{code:'11',name:'Prem Singh'}}), true);
    assert.ok(sent.includes(table.collectionReportHeader(photoWidths) + photoRows.map(row => table.collectionReportRow(row,photoWidths)).join('')));
    assert.match(sent, /Samples :\[R\]11/); assert.match(sent, /Total Qty :\[R\]52\.00 L/);
    assert.match(sent, /Total Amount :\[R\]Rs 3156\.27/);
    assert.doesNotMatch(sent, /Bonus/);
    assert.equal(JSON.stringify(photo), beforePhoto);
});

test('photographed Purchase Full Summary preserves heading position, data and bonus in both shifts', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../app/(tabs)/purchase.tsx'), 'utf8');
    const segment = source.slice(source.indexOf('    const handleFullSummaryPrint'), source.indexOf('    const handleShortSummaryPrint'))
        .replace('const handleFullSummaryPrint =', 'module.exports =');
    const js = ts.transpileModule(segment, {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const fmt = load('./printFormat');
    const t = {...labels, from:'From', to:'to', code:'Code', name:'Name', morning:'Morning', evening:'Evening', averageFatSnf:'Average FAT/SNF', samples:'Samples', totalQty:'Total Qty', avgRate:'Avg Rate', totalAmount:'Total Amount'};
    const entries = [sample(4,'14:39',1,0,0,23,28), sample(3,'14:36',1,6.3,9,49.2,49.2), sample(2,'14:36',2,9.8,0,98,196), sample(1,'14:35',5,0,0,60,300)];
    entries[0].bonusAmount = 5; entries[0].bonusType = 'perLitre'; entries[0].bonusRate = 5;
    const saved = JSON.stringify(entries), rows = entries.map(table.purchaseSummaryValues), widths = table.purchaseSummaryWidths(rows);
    for (const [entryShift, letter] of [['morning','M'], ['evening','E']]) {
        const mod = {exports:{}}; let sent = '';
        vm.runInNewContext(js, {module:mod, exports:mod.exports, useCallback:fn=>fn, setShowPrintTypeModal:()=>{}, printSource:'purchase', filteredReportCollections:entries, collections:entries,
            filteredReportTotals:{quantity:9,amount:573.2}, historyTotals:{quantity:9,amount:573.2}, entryDate:new Date('2026-11-23T12:00:00'), entryShift, reportStartDate:'', reportEndDate:'', selectedReportFarmer:null,
            getThermalSlipLabels:()=>t, formatDateStr:()=> '23/11/2026', formatDate:()=> '23 Nov 2026', receiptHeader:()=>fmt.brandedHeader({dairyName:'Madhusudan'}), receiptFooter:()=>fmt.brandedFooter('Yes !'), fmtLeft:fmt.left, fmtLine:fmt.line, twoCol:fmt.twoCol, ...table, ...heading,
            printText:async payload=>{sent=payload;return true;}, showAlert:()=>{}, Date, Number, String, Array, Math});
        assert.equal(await mod.exports('purchase', {silent:true}), true);
        const expected = heading.buildPurchaseFullSummaryHeading('23/11/2026', entryShift);
        assert.ok(sent.includes(expected + fmt.line() + table.purchaseSummaryLegend(widths) + table.purchaseSummaryHeader(widths)));
        assert.match(sent, new RegExp(`Shift: ${letter}`));
        for (const row of rows) assert.ok(sent.includes(table.purchaseSummaryRow(row,widths)));
        assert.match(sent, /Bonus 5\/L:/); assert.match(sent, /\+5\.00/);
        assert.match(sent, /Total Qty :\[R\]9\.00 L/); assert.match(sent, /Total Amount :\[R\]Rs 573\.20/);
        assert.equal(JSON.stringify(entries), saved);
    }
});
