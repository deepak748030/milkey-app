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
function encodedRows(payload) {return [...payload.matchAll(/\[L\]<compact>([^<]+)<\/compact>/g)].map(m=>JSON.parse(decodeURIComponent(m[1]))).filter(row=>row.layout.cells.length===7);}
function cells(row) {return row.layout.cells;}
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
    assert.equal(compact.length, 6); assert.equal(compact[0].bold,true);
    assert.deepEqual(cells(compact[0]), ['Date/S','Qty','FAT','SNF','Rate','Bonus','Amount']);
    values.forEach((row,i)=>assert.deepEqual(cells(compact[i+1]),[...row]));
    assert.ok(compact.every(row=>row.layout.widths.reduce((sum, w)=>sum+w, 0)===358));
    assert.match(compact[2].text,/13\/11-E/); assert.match(compact[4].text,/14\/11-M/);
    assert.equal(cells(compact[5])[5], '25');
    assert.equal(JSON.stringify(rows),before);
});

test('photo settlement has all rows, compact milk equation and unchanged saved payment values', () => {
    const before=JSON.stringify({data,payment});
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{dairyName:'Madhusudan',address:'Jhalmuri',extraInfo:'Yes !'});
    const rows=encodedRows(payload);
    assert.equal(rows.length,5); // table header + four entries
    assert.match(payload,/\[L\]Milk Amount\s*: +1494\.5\+505\.5=2000\n/);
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

test('whole joint slip uses uniform bitmap rows and falls back without losing values', async () => {
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{}), captured=[];
    const rendered=await expandCompactPrintRows(payload,async (text,bold,layout)=>{captured.push({text,bold,layout});return 'data:image/png;base64,dGVzdA==';});
    assert.equal(captured.length,19); assert.ok(captured.every(row=>row.bold && row.layout));
    assert.ok(captured.some(row=>row.layout.cells.join(' ').includes('Milk Amount')));
    assert.ok(captured.some(row=>row.layout.cells.join(' ').includes('Prem Singh')));
    assert.ok(captured.some(row=>row.layout.cells.length===7));
    assert.doesNotMatch(rendered,/<compact>|<uniform-slip>/); assert.equal((rendered.match(/<img>/g)||[]).length,19);
    const fallback=await expandCompactPrintRows(payload,async()=>{throw Error('capture failed');});
    assert.doesNotMatch(fallback,/<compact>/);
    for(const value of ['13/11-M','13/11-E','14/11-E','14/11-M','297.5','520','65','612','1494.5+505.5=2000']) assert.ok(fallback.includes(value),value);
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
    assert.equal(captured.length,19); assert.ok(captured.every(job=>job.compact && job.cellLayout && job.widthDots===384 && job.bold));
    assert.doesNotMatch(rendered,/<compact>|<uniform-slip>/); assert.equal((rendered.match(/<img>/g)||[]).length,19);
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
    assert.deepEqual(cells(rows[0]),['Date/S','Qty','FAT','SNF','Rate','Bonus','Amount']);
    assert.deepEqual(cells(rows[1]),['06/10-M','2.0','2.0','2.0','2.0','25','150.00']);
    assert.deepEqual(cells(rows[2]),['06/10-M','2.0','2.0','2.0','2.0','','30.00']);
    assert.deepEqual(cells(rows[3]),['06/10-M','2.0','2.0','2.0','2.0','36','145.31']);
    assert.ok(rows.every(row=>row.layout.widths.reduce((sum,w)=>sum+w,0)===358));
    assert.match(payload,/Date :  01\/10\/26 - 10\/10\/26/);
    assert.match(payload,/<\/compact>\n\n\[L\]6\.00 L\[C\]54\.22\[R\]325\.31\n\[L\]\.\.+\n\[C\]<b>Payment Slip/);
    const order=['Last Payment :[R]0','2605 + 0 = -3921','Advance / Product :[R]500','Total Payable :[R]500','Paid Amount :[R]-374','Closing Bal :</b>[R]<b>-126.50'];
    let position=0; for(const part of order){position=payload.indexOf(part,position);assert.notEqual(position,-1,part);position+=part.length;}
    assert.deepEqual([...collectionPaymentValues({...photoRows[0],quantity:2.345,fat:2.125,amount:150.456})].slice(1,4), ['2.345','2.125','2.0']);
    assert.equal(collectionPaymentValues({...photoRows[0],amount:150.456})[6], '150.456');
});

test('actual reported print values fit the seven enlarged cells and milk equation uses native text', () => {
    const photo = [
        {date:'2026-11-15T12:00:00',shift:'evening',quantity:5,fat:4.2,snf:8.7,rate:44,amount:220},
        {date:'2026-11-15T12:00:00',shift:'morning',quantity:2,fat:6.5,snf:9,rate:55,amount:110},
        {date:'2026-11-16T12:00:00',shift:'evening',quantity:8.5,fat:2.8,snf:7.1,rate:33.15,amount:281.77},
        {date:'2026-11-21T12:00:00',shift:'morning',quantity:5,fat:6.5,snf:9,rate:55,bonusAmount:25,amount:300},
    ];
    const p={farmer:{code:'11',name:'Prem Singh'},date:'2026-11-21',entriesAmount:911.77,extraMilkAmount:0,totalMilkAmount:911.77,previousBalance:-50,netPayable:861.77,amount:1000,closingBalance:-138.23};
    const original=JSON.stringify({p,photo});
    const payload=buildJointCollectionPaymentSlipPayload(p,photo,{dairyName:'Madhusudan',address:'Jhalmuri'});
    const rows=encodedRows(payload);
    assert.equal(rows.length,5);
    assert.deepEqual(rows[0].layout.cells,['Date/S','Qty','FAT','SNF','Rate','Bonus','Amount']);
    photo.forEach((row,i)=>assert.deepEqual(rows[i+1].layout.cells,[...collectionPaymentValues(row)]));
    assert.ok(rows.every(row=>row.bold && row.layout.widths.reduce((a,b)=>a+b,0)===358));
    assert.match(payload,/\[L\]Milk Amount\s*: +911\.77\+0=911\.77\n/);
    assert.match(payload,/20\.50 L\[C\]44\.48\[R\]911\.77/);
    assert.match(payload,/Closing Bal :<\/b>\[R\]<b>-138\.23/);
    assert.equal(JSON.stringify({p,photo}),original);
});

test('long milk equations use complete native lines rather than tiny bitmap text', () => {
    const {collectionPaymentMilkEquation}=load('./collectionPaymentTable');
    const sample=collectionPaymentMilkEquation('Milk Amount :','911.77 + 0 = 911.77');
    assert.match(sample,/^\[L\]Milk Amount\s*: +911\.77\+0=911\.77\n$/);
    assert.ok(sample.trimEnd().replace(/^\[L\]/,'').length<=32);
    const long=collectionPaymentMilkEquation('Milk Amount :','123456789.22 + 1234.56 = 123458023.78');
    assert.doesNotMatch(long,/<compact>|<img>/);
    for (const value of ['123456789.22','1234.56','123458023.78']) assert.ok(long.includes(value));
    assert.ok(long.split('\n').filter(Boolean).length>=2);
});

test('cell canvas uses larger 20-dot bold condensed font and reports wrapped text', () => {
    const file=path.join(__dirname,'../lib/hindiPrintRenderer.tsx');
    const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText + '\nmodule.exports.testCanvas = HindiLineCanvas;';
    const mod={exports:{}}, react={createElement:(type,props,...children)=>({type,props:props||{},children})};
    const requireMock=name=>name==='./compactPrint'?load(name):name==='react-native'?{Platform:{OS:'android'},View:'View',Text:'Text',PixelRatio:{get:()=>2}}:name==='react'?react:{};
    vm.runInNewContext(js,{module:mod,exports:mod.exports,require:requireMock,console,Promise,JSON,String,RegExp,Map,Error});
    const row=encodedRows(collectionPaymentTable(data))[0];
    const measurements=[];
    const view=mod.exports.testCanvas({job:{widthDots:384,cellLayout:row.layout},onCellLayout:(i,ok)=>measurements.push([i,ok])});
    const elements=view.children[0];
    assert.equal(view.props.style.width,192);
    assert.equal(elements.length,7);
    assert.ok(elements.every(e=>e.props.style.fontSize*2===20 && e.props.style.fontWeight==='700' && e.props.style.fontFamily==='sans-serif-condensed' && e.props.allowFontScaling===false));
    elements[0].props.onTextLayout({nativeEvent:{lines:[{width:elements[0].props.style.width}]}});
    elements[1].props.onTextLayout({nativeEvent:{lines:[{width:8},{width:8}]}});
    elements[2].props.onTextLayout({nativeEvent:{lines:[{width:elements[2].props.style.width+1}]}});
    assert.deepEqual(measurements,[[0,true],[1,false],[2,false]]);
});

test('uniform joint slip never mixes bitmap and native text after a capture failure', async () => {
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{dairyName:'Madhusudan',address:'Jhalmuri'});
    assert.ok(payload.startsWith('[L]<uniform-slip>\n'));
    let calls=0;
    const out=await expandCompactPrintRows(payload,async()=>{
        calls++;
        if(calls===4) throw new Error('cannot capture line');
        return 'data:image/png;base64,dGVzdA==';
    });
    assert.equal(calls,4);
    assert.doesNotMatch(out,/<img>|<compact>|<uniform-slip>/);
    for(const value of ['MADHUSUDAN','Prem Singh','Date/S','13/11-M','297.50','1494.5+505.5=2000','1450','-50']) assert.ok(out.includes(value),value);
});

test('all text in the joint slip has the same 20-dot canvas style and preserves column alignment', async () => {
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{dairyName:'Madhusudan',address:'Jhalmuri'});
    const layouts=[];
    await expandCompactPrintRows(payload,async (_text,_bold,layout)=>{layouts.push(layout);return 'data:image/png;base64,dGVzdA==';});
    const file=path.join(__dirname,'../lib/hindiPrintRenderer.tsx');
    const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText + '\nmodule.exports.testCanvas = HindiLineCanvas;';
    const mod={exports:{}},react={createElement:(type,props,...children)=>({type,props:props||{},children})};
    const req=name=>name==='./compactPrint'?load(name):name==='react-native'?{Platform:{OS:'android'},View:'View',Text:'Text',PixelRatio:{get:()=>2}}:name==='react'?react:{};
    vm.runInNewContext(js,{module:mod,exports:mod.exports,require:req,console,Promise,JSON,String,RegExp,Map,Error});
    assert.ok(layouts.some(x=>x.cells.length===1));
    assert.ok(layouts.some(x=>x.cells.length===2));
    assert.ok(layouts.some(x=>x.cells.length===3));
    assert.ok(layouts.some(x=>x.cells.length===7));
    for(const layout of layouts){
        const canvas=mod.exports.testCanvas({job:{widthDots:384,cellLayout:layout},onCellLayout:()=>{}});
        assert.equal(canvas.props.style.width,192);
        for(const cell of canvas.children[0]) {
            assert.equal(cell.props.style.fontSize*2,20);
            assert.equal(cell.props.style.fontWeight,'700');
            assert.equal(cell.props.style.fontFamily,'sans-serif-condensed');
            assert.equal(cell.props.allowFontScaling,false);
        }
    }
    const summary=layouts.find(x=>x.cells.length===3 && x.cells[0].includes('14.80'));
    assert.deepEqual(summary.alignments,['R','R','R']);
    assert.deepEqual(summary.widths,[126,174,70]);
    const paid=layouts.find(x=>x.cells[0].includes('Paid Amount'));
    assert.deepEqual(paid.alignments,['L','R']);
});

test('Hindi payment text also uses shared cells and other slip types remain unchanged', async () => {
    const p={...payment,farmer:{code:'11',name:'प्रेम सिंह'}};
    const payload=buildJointCollectionPaymentSlipPayload(p,data,{dairyName:'दुग्ध डेयरी'});
    const jobs=[];
    const result=await expandCompactPrintRows(payload,async (_text,bold,layout)=>{jobs.push({bold,layout});return 'data:image/png;base64,dGVzdA==';});
    assert.ok(jobs.some(job=>job.bold && job.layout.cells.some(cell=>cell.includes('प्रेम सिंह'))));
    assert.ok(jobs.some(job=>job.bold && job.layout.cells.some(cell=>cell.includes('दुग्ध डेयरी'))));
    assert.doesNotMatch(result,/प्रेम|दुग्ध|<uniform-slip>/);
    const selling=load('./slipPrint').buildSellingPaymentSlipPayload({date:'2026-11-14',member:{name:'Prem'},totalSellAmount:10,amount:5},{});
    assert.doesNotMatch(selling,/<uniform-slip>/);
    assert.equal(await expandCompactPrintRows(selling,async()=>{throw Error('not expected');}),selling);
});

test('reference positions farmer values, totals and milk calculation without changing data', async () => {
    const p={farmer:{code:'01',name:'Premveer Singh'},date:'2026-10-10T12:00:00',periodStart:'2026-10-01T12:00:00',periodEnd:'2026-10-10T12:00:00',previousBalance:0,entriesAmount:2605,extraMilkAmount:0,totalMilkAmount:-3921,totalAdvanceDeduction:500,netPayable:500,amount:-374,closingBalance:-126.5};
    const photoRows=[
        {date:'2026-10-06T12:00:00',shift:'morning',quantity:2,fat:2,snf:2,rate:2,bonusAmount:25,amount:150},
        {date:'2026-10-06T12:00:00',shift:'morning',quantity:2,fat:2,snf:2,rate:2,bonusAmount:0,amount:30},
        {date:'2026-10-06T12:00:00',shift:'morning',quantity:2,fat:2,snf:2,rate:2,bonusAmount:36,amount:145.31},
    ];
    const original=JSON.stringify({p,photoRows});
    const payload=buildJointCollectionPaymentSlipPayload(p,photoRows,{dairyName:'Madhusudan',address:'Aligarh , Utter Predesh , India',mobileNumber:'9027599139'});
    const layouts=[];
    await expandCompactPrintRows(payload,async (_text,_bold,layout)=>{layouts.push(layout); return 'data:image/png;base64,dGVzdA==';});
    for(const [label,value] of [['Code :','01'],['Name :','Premveer Singh'],['Date :','01/10/26 - 10/10/26'],['Address :','Aligarh , Utter Predesh , India']]) {
        const row=layouts.find(x=>x.cells[0]===label);
        assert.ok(row,label); assert.deepEqual(row.cells,[label,value]); assert.deepEqual(row.widths,[90,283]); assert.deepEqual(row.alignments,['L','L']);
    }
    const summary=layouts.find(x=>x.cells[0]==='6.00 L');
    assert.deepEqual(summary.cells,['6.00 L','54.22','325.31']);
    assert.deepEqual(summary.widths,[126,174,70]); assert.deepEqual(summary.alignments,['R','R','R']);
    const equation=layouts.find(x=>x.cells[0]==='Milk Amount :');
    assert.deepEqual(equation.cells,['Milk Amount :','2605 + 0 =','-3921']);
    assert.deepEqual(equation.widths,[130,164,76]); assert.deepEqual(equation.alignments,['L','R','R']);
    const indexes=['Last Payment :','Milk Amount :','Advance / Product :','Total Payable :','Paid Amount :','Closing Bal :'].map(label=>layouts.findIndex(row=>row.cells[0]===label));
    assert.ok(indexes.every(index=>index>=0)); assert.deepEqual(indexes,[...indexes].sort((a,b)=>a-b));
    assert.equal(JSON.stringify({p,photoRows}),original);
});

test('six-row reference receipt preserves every section, separator and recorded value', async () => {
    const rows=Array.from({length:6},(_,i)=>({date:'2026-10-06T12:00:00',shift:'morning',quantity:2,fat:2,snf:2,rate:2,bonusAmount:[25,0,36][i%3],amount:[150,30,145.31][i%3]}));
    const p={farmer:{code:'01',name:'Premveer Singh'},date:'2026-10-10T12:00:00',periodStart:'2026-10-01T12:00:00',periodEnd:'2026-10-10T12:00:00',previousBalance:0,entriesAmount:2605,extraMilkAmount:0,totalMilkAmount:-3921,totalAdvanceDeduction:500,netPayable:500,amount:-374,closingBalance:-126.5};
    const payload=buildJointCollectionPaymentSlipPayload(p,rows,{dairyName:'Madhusudan',address:'Aligarh , Utter Predesh , India',mobileNumber:'9027599139',extraInfo:'Thank You !'});
    const jobs=[];
    const out=await expandCompactPrintRows(payload,async (_text,bold,layout)=>{jobs.push({bold,layout});return `data:image/png;base64,row${jobs.length}`;});
    const ordered=out.split('\n').filter(Boolean).map(line=>{
        const id=/^\[L\]<img>data:image\/png;base64,row(\d+)<\/img>$/.exec(line);
        return id ? jobs[Number(id[1])-1].layout.cells : line;
    });
    const rule='[L]'+'.'.repeat(32);
    assert.ok(payload.includes(rule+'\n[L]Code :  01\n'));
    assert.equal(ordered.filter(row=>row===rule).length,5);
    assert.deepEqual(ordered.slice(0,5),[['MADHUSUDAN'],['Aligarh , Utter Predesh , India'],['PH: 9027599139'],rule,['Code :','01']]);
    const tableHeader=ordered.findIndex(row=>Array.isArray(row) && row[0]==='Date/S');
    const entryHeading=ordered.findIndex(row=>Array.isArray(row) && row[0]===': Milk Entries :');
    const paymentHeading=ordered.findIndex(row=>Array.isArray(row) && row[0]==='Payment Slip :');
    assert.ok(entryHeading<tableHeader && tableHeader<paymentHeading);
    assert.deepEqual(ordered[tableHeader],['Date/S','Qty','FAT','SNF','Rate','Bonus','Amount']);
    rows.forEach((row,i)=>assert.deepEqual(ordered[tableHeader+1+i],[...collectionPaymentValues(row)]));
    // The pictured totals do not add up to its six rows. Do not copy them:
    // the receipt must show the actual totals from the saved entries.
    assert.deepEqual(ordered[tableHeader+7],['12.00 L','54.22','650.62']);
    assert.equal(ordered[tableHeader+8],rule);
    assert.deepEqual(ordered.slice(paymentHeading+1,paymentHeading+6),[
        ['Last Payment :','0'],['Milk Amount :','2605 + 0 =','-3921'],['Advance / Product :','500'],['Total Payable :','500'],['Paid Amount :','-374'],
    ]);
    assert.equal(ordered[paymentHeading+6],rule);
    assert.deepEqual(ordered[paymentHeading+7],['Closing Bal :','-126.50']);
    assert.equal(ordered[paymentHeading+8],rule);
    assert.deepEqual(ordered[paymentHeading+9],['Thank You !']);
    assert.ok(jobs.every(job=>job.bold && job.layout.cells.length===job.layout.widths.length));
});
