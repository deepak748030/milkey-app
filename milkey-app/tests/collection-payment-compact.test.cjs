const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const modules = {};
const labels = {paymentSlip:'Payment Slip', milkEntries:'Milk Entries', code:'Code', name:'Name', date:'Date', from:'From', till:'Till', lastPayment:'Last Payment', milkAmount:'Milk Amount', advanceProduct:'Advance / Product', totalPayable:'Total Payable', paidAmount:'Paid Amount', closingBal:'Closing Bal', totalQty:'Total Qty', averageRate:'Average Rate', totalAmount:'Total Amount', thankYou:'Thank You'};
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
const data = [
    {date:'2026-11-13T12:00:00',shift:'morning',quantity:3.5,fat:8.5,snf:0,rate:85,amount:297.5,bonusAmount:0},
    {date:'2026-11-13T12:00:00',shift:'evening',quantity:5.2,fat:10,snf:0,rate:100,amount:520,bonusAmount:0},
    {date:'2026-11-14T12:00:00',shift:'evening',quantity:1,fat:6.5,snf:0,rate:65,amount:65,bonusAmount:0},
    {date:'2026-11-14T12:00:00',shift:'morning',quantity:5.1,fat:12,snf:0,rate:120,amount:612,bonusAmount:0},
];
const payment = {farmer:{code:'11',name:'Prem Singh'}, date:'2026-11-14T12:00:00', periodStart:'2026-11-13T12:00:00', periodEnd:'2026-11-14T12:00:00', previousBalance:-50, entriesAmount:1494.5, extraMilkAmount:505.5, totalMilkAmount:2000, totalAdvanceDeduction:500, netPayable:1450, amount:1500, closingBalance:-50};

test('without-entry payment uses the simple layout and normal-size dairy heading in both paths', () => {
    const p={farmer:{code:'46',name:'Ajab singh'},date:'2026-10-31T12:00:00',periodStart:'2026-10-21T12:00:00',periodEnd:'2026-10-31T12:00:00',previousBalance:-5191,totalMilkAmount:2070,totalAdvanceDeduction:700,netPayable:-3821,amount:0,closingBalance:-3821,collectionSnapshots:[]};
    const builder=load('./slipPrint').buildRegisterPaymentSlipPayload;
    const out=builder(p,{dairyName:'Khem Singh Dairy',address:'Alampur Kayasthan',extraInfo:'Thanks you !'});
    assert.match(out,/\[C\]<b>KHEM SINGH DAIRY<\/b>\n/);
    assert.doesNotMatch(out,/<font size=['"](?:big|tall|wide)|Milk Entries|<uniform-slip>/);
    for(const s of ['From:', 'Till:', 'Code:', 'Name:', '-5191.00','2070.00','700.00','-3821.00','Closing Bal:']) assert.ok(out.includes(s),s);
    const screen=builder(p,{dairyName:'Khem Singh Dairy'},{milkAmount:'2070.00',advance:700,payable:-3821});
    for(const s of ['2070.00','700.00','-3821.00']) assert.ok(screen.includes(s));
    const legacy={...p,entriesAmount:10,extraMilkAmount:0,totalMilkAmount:10,totalAdvanceDeduction:0,settledAdvances:[{amount:7}],previousBalance:20,netPayable:0};
    const display=load('./slipPrint').collectionPaymentDisplay(legacy);
    assert.equal(display.milkAmount,'10 + 0 = 10'); assert.equal(display.advance,7); assert.equal(display.payable,23);
    const legacyOut=builder(legacy,{},display);
    assert.match(legacyOut,/Milk Amount:\[R\]10 \+ 0 = 10/);
    assert.match(legacyOut,/Advance \/ Product:\[R\]7\.00/);
    assert.match(legacyOut,/Total Payable:\[R\]23\.00/);
    const register=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const screenSource=fs.readFileSync(path.join(__dirname,'../app/register-payment-slip.tsx'),'utf8');
    assert.match(register,/const payload = collections\.length > 0\s*\? buildJointCollectionPaymentSlipPayload/);
    assert.match(register,/hasSnapshots \? collectionPaymentDisplay\(p\) : undefined/);
    assert.match(screenSource,/return buildRegisterPaymentSlipPayload\(payment, printSettings,/);
});

test('empty receipts omit the whole entries section and have one detail-to-payment divider', () => {
    const {buildRegisterPaymentSlipPayload, collectionPaymentDisplay}=load('./slipPrint');
    const settings={dairyName:'Example Dairy'};
    const direct=buildRegisterPaymentSlipPayload(payment,settings,collectionPaymentDisplay(payment));
    const jointEmpty=buildJointCollectionPaymentSlipPayload(payment,[],settings);
    assert.equal(jointEmpty,direct);
    const rule='[L]'+'.'.repeat(32)+'\n';
    for(const out of [direct,jointEmpty,buildRegisterPaymentSlipPayload(payment,settings)]) {
        assert.doesNotMatch(out,/Milk Entries|Collection Entries|No entries|Date\/S|Total Qty|Average Rate|Total Amount|<compact>|<uniform-slip>/i);
        const between=out.slice(out.indexOf('Name:'),out.indexOf('Last Payment:'));
        assert.equal(between.split(rule).length-1,1);
        assert.match(out,/Closing Bal:/);
        assert.ok(out.split(rule).length-1 >= 2, 'other dividers are retained');
    }
    const withEntry=buildJointCollectionPaymentSlipPayload(payment,[data[0]],settings);
    assert.match(withEntry,/Milk Entries/);
    assert.match(withEntry,/\[L\]Date\/S +Qty +Rate +Bonus +Amt/);
    assert.match(withEntry,/3\.5 L +0\.0 +297\.5/);
});

test('entry lookup failures do not print a falsely empty payment slip', async () => {
    const register=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const text=register.slice(register.indexOf('    const handlePrintPaymentSlip ='),register.indexOf('\n\n    const loadMorePayments'));
    const js=ts.transpileModule(text.replace('const handlePrintPaymentSlip =','module.exports ='),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const run=async(p,detail,unpaid,all)=>{
        const mod={exports:{}},alerts=[],printed=[];
        vm.runInNewContext(js,{module:mod,exports:mod.exports,Array,Number,console,isPrinterConnected:true,
            paymentsApi:{getById:async()=>detail},milkCollectionsApi:{getAll:async params=>params.isPaid===false?unpaid:all},
            localDateKey:d=>d,TZ_OFFSET_MINUTES:330,printSettings:{},showAlert:(...x)=>alerts.push(x),
            printText:async x=>(printed.push(x),true),buildJointCollectionPaymentSlipPayload:()=> 'joint',
            buildRegisterPaymentSlipPayload:()=> 'simple',collectionPaymentDisplay:()=>({})});
        await mod.exports(p);
        return {alerts,printed};
    };
    const noSnapshot={...payment,_id:'p'};
    const fail={success:false};
    assert.deepEqual((await run(noSnapshot,fail,fail,fail)).printed,[]);
    assert.equal((await run(noSnapshot,fail,fail,fail)).alerts[0][0],'Milk entries unavailable');
    assert.deepEqual((await run(noSnapshot,fail,{success:true,response:{data:[]}},fail)).printed,[]);
    assert.deepEqual((await run(noSnapshot,fail,fail,{success:true,response:{data:[],count:1}})).printed,[]);
    assert.deepEqual((await run(noSnapshot,fail,fail,{success:true,response:{data:[],count:0}})).printed,['simple']);
    assert.deepEqual((await run({...noSnapshot,collectionSnapshots:[]},fail,fail,fail)).printed,['simple']);
    assert.deepEqual((await run(noSnapshot,fail,{success:true,response:{data:[data[0]]}},fail)).printed,['joint']);
});

test('slip screen distinguishes empty snapshots and successful lookups from errors', async () => {
    const source=fs.readFileSync(path.join(__dirname,'../app/register-payment-slip.tsx'),'utf8');
    const text=source.slice(source.indexOf('    const fetchData ='),source.indexOf('\n    // Helpers for dotted date'));
    const js=ts.transpileModule(text.replace('const fetchData =','module.exports ='),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const run=async(p,unpaid,all)=>{
        const mod={exports:{}},states=[];
        vm.runInNewContext(js,{module:mod,exports:mod.exports,Array,Number,String,Date,Promise,console,paymentId:'p',
            paymentsApi:{getById:async()=>({success:true,response:p})},printSettingsApi:{get:async()=>({success:true,response:{}})},
            milkCollectionsApi:{getAll:async params=>params.isPaid===false?unpaid:all},localDateKey:d=>d,TZ_OFFSET_MINUTES:330,
            setLoading:()=>{},setEntriesStatus:x=>states.push(x),setCollections:()=>{},setPeriodTotals:()=>{},setPayment:()=>{},setPrintSettings:()=>{}});
        await mod.exports(); return states.at(-1);
    };
    const fail={success:false};
    assert.equal(await run(payment,fail,fail),'error');
    assert.equal(await run(payment,{success:true,response:{data:[]}},fail),'error');
    assert.equal(await run(payment,fail,{success:true,response:{data:[],count:1}}),'error');
    assert.equal(await run(payment,fail,{success:true,response:{data:[],count:0}}),'ready');
    assert.equal(await run({...payment,collectionSnapshots:[]},fail,fail),'ready');
    assert.equal(await run(payment,{success:true,response:{data:[data[0]]}},fail),'ready');
    assert.match(source,/if \(!payment \|\| !canOutputSlip\(\)\) return;/);
    assert.match(source,/entriesStatus === 'error'[\s\S]*?onPress=\{fetchData\}/);
});


test('five native columns and totals retain values, alignment, and one-decimal truncation', async () => {
    const rows = [
        {date:'2026-11-28T12:00:00',shift:'evening',quantity:25.3,rate:50,bonusAmount:0,amount:1265},
        {date:'2026-11-28T12:00:00',shift:'morning',quantity:5.2,rate:50,bonusAmount:26,amount:286},
        {date:'2026-11-29T12:00:00',shift:'evening',quantity:2,rate:50,bonusAmount:10,amount:110},
        {date:'2026-11-29T12:00:00',shift:'morning',quantity:9.4,rate:50,bonusAmount:47.19,amount:518.65},
    ];
    const p={...payment,entriesAmount:2179.65,extraMilkAmount:200,totalMilkAmount:2379.65,netPayable:5627.87,closingBalance:627.87};
    const original=JSON.stringify({p,rows});
    const payload=buildJointCollectionPaymentSlipPayload(p,rows,{dairyName:'Madhusudan'});
    let calls=0;
    const out=await expandCompactPrintRows(payload,async()=>{calls++; throw Error('must not render English as image');});
    assert.equal(calls,0);
    assert.doesNotMatch(out,/<compact>|<img>|<uniform-slip>|<native-joint-rows>|FAT|SNF/);
    assert.match(out,/\[C\]<b>: Milk Entries :<\/b>\n/);
    assert.match(out,/\[C\]<b>Payment Slip :<\/b>\n\[L\]Last Payment :/);
    const lines=out.split('\n');
    const header=lines.findIndex(x=>x.includes('Date/S'));
    const table=lines.slice(header,header+5).map(x=>x.slice(3));
    assert.deepEqual(table[0].trim().split(/\s+/),['Date/S','Qty','Rate','Bonus','Amt']);
    assert.deepEqual(table[4].trim().split(/\s+/),['29/11-M','9.4','50.0','47.1','518.6']);
    assert.ok(table.every(line=>line.length<=32));
    const widths=collectionPaymentWidths(rows.map(collectionPaymentValues),{qty:'41.9 L',bonus:'83.1',amount:'2179.6'});
    const ends=[]; widths.reduce((n,w,i)=>{ends.push(n+w);return n+w+1;},0);
    table.slice(1).forEach((line,i)=>collectionPaymentValues(rows[i]).forEach((value,j)=>{
        if(value) assert.equal(line.slice(ends[j]-value.length,ends[j]),value);
    }));
    const totals=lines[header+6].slice(3);
    for(const [i,value] of [[1,'41.9 L'],[3,'83.1'],[4,'2179.6']]) assert.equal(totals.slice(ends[i]-value.length,ends[i]),value);
    assert.match(out,/\[L\]Milk Amount : +2179\.6\+200=2379\.6\n/);
    assert.match(out,/Total Payable :\[R\]5627\.8/);
    assert.match(out,/Closing Bal :<\/b>\[R\]<b>627\.8/);
    assert.equal(JSON.stringify({p,rows}),original);
});

test('photo-style receipt prints the sum of entry bonuses under Bonus instead of average rate', () => {
    const amounts = [500, 275, 410, 247.5, 225, 1380.5, 620, 504.9, 116.5, 1045];
    const bonuses = [0, 25, 0, 22.5, 0, 125.5, 0, 45.9, 0, 95];
    const quantities = [10, 5, 8.2, 4.5, 4.5, 25.1, 12.4, 9.18, 2.33, 19];
    const rows = amounts.map((amount, i) => ({date:'2026-11-25T12:00:00', shift:'morning', quantity:quantities[i], rate:50, bonusAmount:bonuses[i], amount}));
    const before = JSON.stringify(rows);
    const out = buildJointCollectionPaymentSlipPayload(payment, rows, {});
    const lines = out.split('\n');
    const header = lines.findIndex(line => line.includes('Date/S'));
    const widths = collectionPaymentWidths(rows.map(collectionPaymentValues), {qty:'100.2 L', bonus:'313.9', amount:'5324.4'});
    const ends = []; widths.reduce((n, w) => { ends.push(n + w); return n + w + 1; }, 0);
    const total = lines[header + rows.length + 2].slice(3);
    for (const [column, value] of [[1, '100.2 L'], [3, '313.9'], [4, '5324.4']]) {
        assert.equal(total.slice(ends[column] - value.length, ends[column]), value);
    }
    assert.doesNotMatch(total, /53\.1/);
    assert.ok(total.length <= 32);
    assert.equal(JSON.stringify(rows), before);
});

test('bonus total sums full precision, handles missing bonuses and widens the column when needed', () => {
    const rows = [
        {...data[0], bonusAmount:0.06}, {...data[1], bonusAmount:0.06},
        {...data[2], bonusAmount:null}, {...data[3], bonusAmount:undefined},
    ];
    const out = buildJointCollectionPaymentSlipPayload(payment, rows, {});
    const lines = out.split('\n');
    const header = lines.findIndex(line => line.includes('Date/S'));
    const totals = lines[header + rows.length + 2];
    assert.match(totals, /0\.1/);
    const many = Array.from({length:10}, () => ({...data[0], bonusAmount:999.9}));
    const wide = buildJointCollectionPaymentSlipPayload(payment, many, {});
    const widths = collectionPaymentWidths(many.map(collectionPaymentValues), {qty:'35.0 L', bonus:'9999.0', amount:'2975.0'});
    const ends = []; widths.reduce((n, w) => { ends.push(n + w); return n + w + 1; }, 0);
    const wideLines = wide.split('\n');
    const wideHeader = wideLines.findIndex(line => line.includes('Date/S'));
    const wideTotals = wideLines[wideHeader + many.length + 2].slice(3);
    assert.equal(wideTotals.slice(ends[3] - 6, ends[3]), '9999.0');
    assert.ok(wideTotals.length <= 32);
});

test('real preprocessing leaves English joint slip as native printer text', async () => {
    const file=path.join(__dirname,'../lib/hindiPrintRenderer.tsx');
    const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText+'\nmodule.exports.setTestPush = fn => { pushJob = fn; };';
    const mod={exports:{}}, jobs=[];
    const requireMock=name=>name==='./compactPrint'?load(name):name==='react-native'?{Platform:{OS:'android'},View:'View',Text:'Text',PixelRatio:{get:()=>2}}:name==='react'?{}:{};
    vm.runInNewContext(js,{module:mod,exports:mod.exports,require:requireMock,console,Promise,JSON,String,RegExp,Map,Error});
    mod.exports.setTestPush(job=>{jobs.push(job);job.resolve('data:image/png;base64,dGVzdA==');});
    const payload=buildJointCollectionPaymentSlipPayload(payment,data,{});
    const out=await mod.exports.preprocessPayloadForDevanagari(payload,58);
    assert.equal(jobs.length,0);
    assert.doesNotMatch(out,/<img>|<compact>|<native-joint-rows>|<uniform-slip>/);
    assert.match(out,/\[L\]13\/11-M +3\.5 +85\.0 +297\.5/);
    const hindi=await mod.exports.preprocessPayloadForDevanagari(payload.replace('Prem Singh','प्रेम सिंह'),58);
    assert.equal(jobs.length,1);
    assert.match(hindi,/<img>/);
    assert.match(hindi,/\[L\]13\/11-M/);
});

test('wide rows or totals fail before printing rather than shrink, wrap or lose values', () => {
    const enormous={...data[0],quantity:12345678.123,rate:1234567.89,bonusAmount:90000.25,amount:12345678901.25};
    assert.throws(()=>buildJointCollectionPaymentSlipPayload(payment,[enormous],{}),/Milk entries do not fit/);
    assert.throws(()=>buildJointCollectionPaymentSlipPayload(payment,[{...data[0],quantity:12345678901234567890}],{}),/Milk entries do not fit/);
    const register=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const screen=fs.readFileSync(path.join(__dirname,'../app/register-payment-slip.tsx'),'utf8');
    for(const source of [register,screen]) {
        assert.match(source,/COLLECTION_TABLE_TOO_WIDE/);
        assert.match(source,/Slip too wide[\s\S]*?Nothing was printed/);
    }
    assert.match(screen,/payload = generateThermalPayload\(\);[\s\S]*?catch \(error\)[\s\S]*?return;[\s\S]*?printText\(payload\)/);
});

test('truncation retains source values, and empty joint slip uses unchanged simple format', () => {
    const {milkEntryDisplayNumber}=load('./collectionPaymentTable');
    for(const [num,expected] of [[23.96,'23.9'],[-23.96,'-23.9'],[5,'5.0'],[1e-7,'0.0'],[1e21,'1000000000000000000000.0']]) assert.equal(milkEntryDisplayNumber(num),expected);
    assert.equal(milkEntryDisplayNumber(25,false),'25');
    const p={...payment,previousBalance:23.96,entriesAmount:23.96,extraMilkAmount:0.09,totalMilkAmount:24.05,totalAdvanceDeduction:1.99,netPayable:45.67,amount:30.55,closingBalance:15.12};
    const entry={date:'2026-11-28T12:00:00',quantity:1.23,rate:23.96,bonusAmount:1.99,amount:23.96};
    const original=JSON.stringify({p,entry});
    const out=buildJointCollectionPaymentSlipPayload(p,[entry],{});
    for(const value of ['23.9','24.0','1.9','45.6','30.5','15.1']) assert.ok(out.includes(value));
    assert.equal(JSON.stringify({p,entry}),original);
    const simple=buildJointCollectionPaymentSlipPayload(p,[],{});
    assert.match(simple,/Last Payment:\[R\]23\.96/);
    assert.match(simple,/Total Payable:\[R\]45\.67/);
    assert.doesNotMatch(simple,/Milk Entries|native-joint-rows/);
});

test('both Bluetooth routes show width error and send nothing on builder failure', async () => {
    const {COLLECTION_TABLE_TOO_WIDE}=load('./collectionPaymentTable');
    const source=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const text=source.slice(source.indexOf('    const handlePrintPaymentSlip ='),source.indexOf('\n\n    const loadMorePayments'));
    const js=ts.transpileModule(text.replace('const handlePrintPaymentSlip =','module.exports ='),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const mod={exports:{}},alerts=[],printed=[];
    vm.runInNewContext(js,{module:mod,exports:mod.exports,Array,Number,Error,console:{error:()=>{}},isPrinterConnected:true,
        COLLECTION_TABLE_TOO_WIDE,printSettings:{},showAlert:(...x)=>alerts.push(x),
        printText:async x=>(printed.push(x),true),
        buildJointCollectionPaymentSlipPayload:()=>{throw new Error(COLLECTION_TABLE_TOO_WIDE);},
        buildRegisterPaymentSlipPayload:()=> 'simple',collectionPaymentDisplay:()=>({}),
        paymentsApi:{},milkCollectionsApi:{},localDateKey:d=>d,TZ_OFFSET_MINUTES:330});
    await mod.exports({...payment,collectionSnapshots:[data[0]]});
    assert.deepEqual(printed,[]); assert.equal(alerts[0][0],'Slip too wide');

    const screen=fs.readFileSync(path.join(__dirname,'../app/register-payment-slip.tsx'),'utf8');
    const handler=screen.slice(screen.indexOf('    const handlePrint ='),screen.indexOf('\n    // Manual print'));
    const screenJs=ts.transpileModule(handler.replace('const handlePrint =','module.exports ='),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const mod2={exports:{}}, screenAlerts=[], screenPrinted=[];
    vm.runInNewContext(screenJs,{module:mod2,exports:mod2.exports,Error,console,collectionPaymentDisplay:()=>({}),COLLECTION_TABLE_TOO_WIDE,
        payment,canOutputSlip:()=>true,isPrinterConnected:true,showToast:()=>{},collections:data,
        generateThermalPayload:()=>{throw new Error(COLLECTION_TABLE_TOO_WIDE);},
        printText:async x=>(screenPrinted.push(x),true),Alert:{alert:(...x)=>screenAlerts.push(x)}});
    await mod2.exports();
    assert.deepEqual(screenPrinted,[]); assert.equal(screenAlerts[0][0],'Slip too wide');
});
