const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const modules = {};
const labels = {paymentSlip:'Payment Slip', milkEntries:'Milk Entries', code:'Code', name:'Name', date:'Date', lastPayment:'Last Payment', milkAmount:'Milk Amount', advanceProduct:'Advance / Product', totalPayable:'Total Payable', paidAmount:'Paid Amount', closingBal:'Closing Bal', totalQty:'Total Qty', averageRate:'Average Rate', totalAmount:'Total Amount', thankYou:'Thank You'};
function load(name) {
    if (name === './printTranslations') return {getThermalSlipLabels:()=>labels};
    if (modules[name]) return modules[name];
    const file = path.join(__dirname, '../lib', `${name.replace('./','')}.ts`);
    const js = ts.transpileModule(fs.readFileSync(file,'utf8'), {fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const mod={exports:{}}; modules[name]=mod.exports;
    vm.runInNewContext(js, {module:mod,exports:mod.exports,require:load,Number,String,Array,Math,Date,encodeURIComponent,decodeURIComponent,JSON});
    return mod.exports;
}
const {collectionPaymentValues, collectionPaymentWidths, collectionPaymentTable} = load('./collectionPaymentTable');
const {buildJointCollectionPaymentSlipPayload} = load('./slipPrint');
const {expandCompactPrintRows} = load('./compactPrint');
function encodedRows(payload) {return [...payload.matchAll(/\[L\]<compact>([^<]+)<\/compact>/g)].map(m=>JSON.parse(decodeURIComponent(m[1])));}
function cells(text, widths) {let i=0;return Array.from(widths, w=>{const v=text.slice(i,i+w).trim(); i+=w+1; return v;});}
const data = [
    {date:'2026-11-13T12:00:00',shift:'morning',quantity:3.5,fat:8.5,snf:0,rate:85,amount:297.5,bonusAmount:0},
    {date:'2026-11-13T12:00:00',shift:'evening',quantity:5.2,fat:10,snf:0,rate:100,amount:520,bonusAmount:0},
    {date:'2026-11-14T12:00:00',shift:'evening',quantity:1,fat:6.5,snf:0,rate:65,amount:65,bonusAmount:0},
    {date:'2026-11-14T12:00:00',shift:'morning',quantity:5.1,fat:12,snf:0,rate:120,amount:612,bonusAmount:0},
];
const payment = {farmer:{code:'11',name:'Prem Singh'}, date:'2026-11-14T12:00:00', periodStart:'2026-11-13T12:00:00', periodEnd:'2026-11-14T12:00:00', previousBalance:-50, entriesAmount:1494.5, extraMilkAmount:505.5, totalMilkAmount:2000, totalAdvanceDeduction:500, netPayable:1450, amount:1500, closingBalance:-50};

test('photo entries and bonus remain under the same seven complete headings', () => {
    const rows = [...data, {...data[0], bonusAmount:25, amount:322.5}], before=JSON.stringify(rows);
    const values = rows.map(collectionPaymentValues), widths=collectionPaymentWidths(values);
    const payload=collectionPaymentTable(rows), compact=encodedRows(payload);
    assert.equal(compact.length, 6); assert.equal(compact[0].bold,false);
    assert.deepEqual(cells(compact[0].text,widths), ['Date/S','Qty','FAT','SNF','Rate','Bonus','Amount']);
    values.forEach((row,i)=>assert.deepEqual(cells(compact[i+1].text,widths),[...row]));
    assert.ok(compact.every(row=>row.text.length<=42));
    assert.match(compact[2].text,/13\/11-E/); assert.match(compact[4].text,/14\/11-M/);
    assert.equal(cells(compact[5].text,widths)[5], '25');
    assert.equal(JSON.stringify(rows),before);
});

test('photo settlement has all rows, compact milk equation and unchanged saved payment values', () => {
    const before=JSON.stringify({data,payment});
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{dairyName:'Madhusudan',address:'Jhalmuri',extraInfo:'Yes !'});
    const rows=encodedRows(payload);
    assert.equal(rows.length,6); // header + four entries + long milk equation
    assert.match(rows[5].text,/^Milk Amount\s*: +1494\.5 \+ 505\.5 = 2000$/);
    assert.match(payload,/14\.80 L\[C\]100\.98\[R\]1494\.50/);
    for (const fragment of ['-50','1450','1500']) assert.ok(payload.includes(fragment));
    assert.ok(payload.includes('Advance / Product :[R]500'));
    assert.equal(JSON.stringify({data,payment}),before);
});

test('oversized records use complete labelled rows without losing values', () => {
    const enormous={...data[0],quantity:12345678.123,fat:12.3456,rate:1234567.89,bonusAmount:90000.25,amount:12345678901.25};
    const payload=collectionPaymentTable([enormous]);
    assert.equal(encodedRows(payload).length,1); // only heading
    for (const value of ['12345678.123','12.3456','1234567.89','90000.25','12345678901.25']) assert.ok(payload.includes(value));
    assert.match(payload,/Amount:/);
});

test('bitmap renderer expands compact rows and falls back without losing values', async () => {
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{}), captured=[];
    const rendered=await expandCompactPrintRows(payload,async (text,bold)=>{captured.push({text,bold});return 'data:image/png;base64,dGVzdA==';});
    assert.equal(captured.length,6); assert.equal(captured[0].bold,false);
    assert.doesNotMatch(rendered,/<compact>/); assert.equal((rendered.match(/<img>/g)||[]).length,6);
    const fallback=await expandCompactPrintRows(payload,async()=>{throw Error('capture failed');});
    assert.doesNotMatch(fallback,/<compact>/);
    for(const value of ['13/11-M','13/11-E','14/11-E','14/11-M','297.5','520','65','612','1494.5 + 505.5 = 2000']) assert.ok(fallback.includes(value),value);
});

test('real Bluetooth preprocessing renders English compact rows and safely falls back without host', async () => {
    const file=path.join(__dirname,'../lib/hindiPrintRenderer.tsx');
    const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText + '\nmodule.exports.setTestPush = fn => { pushJob = fn; };';
    const mod={exports:{}}, captured=[];
    const requireMock=name=>name==='./compactPrint'?load(name):name==='react-native'?{Platform:{OS:'android'},View:'View',Text:'Text',PixelRatio:{get:()=>2}}:name==='react'?{}:{};
    vm.runInNewContext(js,{module:mod,exports:mod.exports,require:requireMock,console:{warn:()=>{}},Promise,JSON,String,RegExp,Map,Error});
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{});
    mod.exports.setTestPush(job=>{captured.push(job);job.resolve('data:image/png;base64,dGVzdA==');});
    const rendered=await mod.exports.preprocessPayloadForDevanagari(payload,58);
    assert.equal(captured.length,6); assert.ok(captured.every(job=>job.compact && job.widthDots===384));
    assert.doesNotMatch(rendered,/<compact>/); assert.equal((rendered.match(/<img>/g)||[]).length,6);
    mod.exports.setTestPush(null);
    // Different values avoid the renderer cache, exercising capture failure.
    const missing=await mod.exports.preprocessPayloadForDevanagari(collectionPaymentTable([{...data[0],quantity:7.33}]),58);
    assert.doesNotMatch(missing,/<compact>/); assert.match(missing,/7\.33/);
});

test('both Collection payment print routes use the shared builder with bonus snapshots', () => {
    const register=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const screen=fs.readFileSync(path.join(__dirname,'../app/register-payment-slip.tsx'),'utf8');
    assert.match(register,/buildJointCollectionPaymentSlipPayload\(p, collections, printSettings\)/);
    assert.match(screen,/buildJointCollectionPaymentSlipPayload\(payment, collections as any, printSettings\)/);
    assert.match(screen,/bonusAmount: row\.bonusAmount/);
});

test('reference receipt columns, blank bonus, totals and payment section stay in order', () => {
    const photoRows = [
        {date:'2026-10-06T12:00:00',shift:'morning',quantity:2,fat:2,snf:2,rate:2,bonusAmount:25,amount:150},
        {date:'2026-10-06T12:00:00',shift:'morning',quantity:2,fat:2,snf:2,rate:2,bonusAmount:0,amount:30},
        {date:'2026-10-06T12:00:00',shift:'morning',quantity:2,fat:2,snf:2,rate:2,bonusAmount:36,amount:145.31},
    ];
    const p={farmer:{code:'01',name:'Premveer Singh'},date:'2026-10-10T12:00:00',periodStart:'2026-10-01T12:00:00',periodEnd:'2026-10-10T12:00:00',previousBalance:0,entriesAmount:2605,extraMilkAmount:0,totalMilkAmount:-3921,totalAdvanceDeduction:500,netPayable:500,amount:-374,closingBalance:-126.5};
    const payload=buildJointCollectionPaymentSlipPayload(p,photoRows,{dairyName:'Madhusudan',address:'Aligarh (U.P)',mobileNumber:'9027599139'});
    const widths=collectionPaymentWidths(photoRows.map(collectionPaymentValues));
    const rows=encodedRows(payload);
    assert.equal(rows.length,4);
    assert.deepEqual(cells(rows[0].text,widths),['Date/S','Qty','FAT','SNF','Rate','Bonus','Amount']);
    assert.deepEqual(cells(rows[1].text,widths),['06/10-M','2.0','2.0','2.0','2.0','25','150.00']);
    assert.deepEqual(cells(rows[2].text,widths),['06/10-M','2.0','2.0','2.0','2.0','','30.00']);
    assert.deepEqual(cells(rows[3].text,widths),['06/10-M','2.0','2.0','2.0','2.0','36','145.31']);
    assert.ok(rows.every(row=>row.text.length===42));
    assert.match(payload,/Date :  01\/10\/26 - 10\/10\/26/);
    assert.match(payload,/<\/compact>\n\n\[L\]6\.00 L\[C\]54\.22\[R\]325\.31\n\[L\]\.\.+\n\[C\]<b>Payment Slip/);
    const order=['Last Payment :[R]0','Milk Amount :[R]2605 + 0 = -3921','Advance / Product :[R]500','Total Payable :[R]500','Paid Amount :[R]-374','Closing Bal :</b>[R]<b>-126.50'];
    let position=0; for(const part of order){position=payload.indexOf(part,position);assert.notEqual(position,-1,part);position+=part.length;}
    assert.deepEqual([...collectionPaymentValues({...photoRows[0],quantity:2.345,fat:2.125,amount:150.456})].slice(1,4), ['2.345','2.125','2.0']);
    assert.equal(collectionPaymentValues({...photoRows[0],amount:150.456})[6], '150.456');
});
