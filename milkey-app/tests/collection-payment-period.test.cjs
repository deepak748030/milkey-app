const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks) {
    const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), {fileName:file, reportDiagnostics:true, compilerOptions:{module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.React, esModuleInterop:true}});
    assert.deepEqual(result.diagnostics, []);
    const mod = {exports:{}};
    vm.runInNewContext(result.outputText, {module:mod,exports:mod.exports,require:name=>{if (!(name in mocks)) throw Error(name); return mocks[name];}, Date, String, Number, JSON, Promise, Error});
    return mod.exports;
}
const data = new Map();
const storage = {getItem:async key=>data.get(key) ?? null,setItem:async (key,val)=>{data.set(key,val);}};
const period = load(path.join(__dirname,'../lib/collectionPaymentPeriod.ts'), {'@react-native-async-storage/async-storage':storage});

test('date ranges are valid local calendar dates and never reversed', () => {
    for(const range of [{start:'2026-11-30',end:'2026-11-29'},{start:'2026-02-30',end:'2026-03-01'},{start:'',end:'2026-01-01'}]) assert.equal(period.validCollectionPaymentPeriod(range),false);
    assert.equal(period.validCollectionPaymentPeriod({start:'2024-02-29',end:'2024-02-29'}),true);
    assert.equal(JSON.stringify(period.defaultCollectionPaymentPeriod(new Date(2026,10,25,0,5))), JSON.stringify({start:'2026-11-01',end:'2026-11-25'}));
});

test('one last complete choice is remembered for all codes, isolated by account and survives reload', async () => {
    data.clear();
    const first = {start:'2026-11-21',end:'2026-11-30'};
    const next = {start:'2026-12-01',end:'2026-12-10'};
    await period.saveCollectionPaymentPeriod('dairy-A',first);
    assert.equal(JSON.stringify(await period.loadCollectionPaymentPeriod('dairy-A')),JSON.stringify(first));
    assert.equal(await period.loadCollectionPaymentPeriod('dairy-B'),null);
    await period.saveCollectionPaymentPeriod('dairy-A',next);
    assert.equal(JSON.stringify(await period.loadCollectionPaymentPeriod('dairy-A')),JSON.stringify(next));
    await assert.rejects(()=>period.saveCollectionPaymentPeriod('dairy-A',{start:'2026-12-11',end:'2026-12-10'}));
    assert.equal(JSON.stringify(await period.loadCollectionPaymentPeriod('dairy-A')),JSON.stringify(next));
    data.set('milkey_collection_payment_period_v1.dairy-B','{"start":"2026-11-30","end":"2026-11-29"}');
    assert.equal(await period.loadCollectionPaymentPeriod('dairy-B'),null);
    data.set('milkey_collection_payment_period_v1.dairy-B','not json');
    assert.equal(await period.loadCollectionPaymentPeriod('dairy-B'),null);
});

test('picker commits only complete valid range, can move past old end and preserves cancel', () => {
    const states=[]; let cursor=0;
    const react={createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(x=>x!=null&&x!==false)}),useState:init=>{
        const index=cursor++; if(!(index in states)) states[index]=typeof init==='function'?init():init;
        return [states[index],value=>{states[index]=typeof value==='function'?value(states[index]):value;}];
    }};
    const {CollectionPaymentPeriodPicker}=load(path.join(__dirname,'../components/collection/CollectionPaymentPeriodPicker.tsx'),{
        react,'react-native':{Modal:'Modal',View:'View',Text:'Text',StyleSheet:{create:x=>x}},
        'lucide-react-native':{Calendar:'CalendarIcon'},'@/components/ui/HapticPressable':{Pressable:'Pressable'},
        '@/components/ui/SheetBackdrop':{SheetBackdrop:'SheetBackdrop'},'@/components/PaymentRangeCalendar':{PaymentRangeCalendar:'PaymentRangeCalendar'},
        '@/hooks/useTheme':{useTheme:()=>({colors:{foreground:'#000',card:'#fff',border:'#aaa',mutedForeground:'#777',destructive:'#f00'},isDark:false})},
        '@/lib/collectionPaymentPeriod':period,
    });
    const chosen=[]; const props={period:{start:'2026-11-01',end:'2026-11-20'},blockedPeriods:[],onChange:r=>chosen.push(r)};
    const render=()=>{cursor=0;return CollectionPaymentPeriodPicker(props);};
    const find=(root,type)=>{if(root.type===type)return root; for(const child of root.children||[]){if(child && typeof child==='object'){const v=find(child,type);if(v)return v;}}};
    let tree=render(); tree.children[0].children[0].props.onPress();
    tree=render(); let calendar=find(tree,'PaymentRangeCalendar');
    assert.equal(calendar.props.selectingType,'start'); assert.equal(calendar.props.endDate,null);
    calendar.props.onStartDateSelect('2026-12-01');
    tree=render(); calendar=find(tree,'PaymentRangeCalendar');
    assert.equal(calendar.props.selectingType,'end'); assert.equal(calendar.props.startDate,'2026-12-01');
    calendar.props.onEndDateSelect('2026-11-30'); assert.equal(chosen.length,0);
    calendar.props.onEndDateSelect('2026-12-10'); assert.equal(JSON.stringify(chosen[0]),JSON.stringify({start:'2026-12-01',end:'2026-12-10'}));
    tree=render(); tree.children[0].children[0].props.onPress();
    tree=render(); find(tree,'PaymentRangeCalendar').props.onStartDateSelect('2026-12-15');
    tree=render(); find(tree,'Modal').props.onRequestClose(); assert.equal(chosen.length,1);
});

test('confirming the same period remembers it without clearing ready totals', async () => {
    const source=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const start=source.indexOf('    const handlePeriodChange = (period: CollectionPaymentPeriod) => {');
    const end=source.indexOf('\n\n    // Fetch advances',start);
    const text=source.slice(start,end).replace('const handlePeriodChange =','module.exports =');
    const js=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const writes=[], module={exports:{}};
    const ctx={module,exports:module.exports,periodReady:true,user:{id:'a'},validCollectionPaymentPeriod:period.validCollectionPaymentPeriod,
        dateStart:'2026-11-01',dateEnd:'2026-11-20',periodWriteQueue:{current:Promise.resolve()},
        setPeriodTotalsKey:()=>writes.push('clear'),setPeriodMilk:()=>writes.push('milk'),setDateStart:()=>writes.push('start'),setDateEnd:()=>writes.push('end'),
        saveCollectionPaymentPeriod:async(id,p)=>writes.push(['save',id,p.start,p.end]),showAlert:()=>{}};
    vm.runInNewContext(js,ctx);module.exports({start:'2026-11-01',end:'2026-11-20'});await ctx.periodWriteQueue.current;
    assert.deepEqual(writes,[['save','a','2026-11-01','2026-11-20']]);
});

test('searching different farmer codes uses the same selected period', async () => {
    const source=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const start=source.indexOf('    const handleFetchFarmerSummary = async () => {');
    const end=source.indexOf('\n    // Helper to format date as YYYY-MM-DD',start);
    const script=source.slice(start,end).replace('const handleFetchFarmerSummary =','module.exports =');
    const compiled=ts.transpileModule(script,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const calls=[], module={exports:{}};
    const ctx={module,exports:module.exports,periodReady:true,paymentCode:'11',dateStart:'2026-11-21',dateEnd:'2026-11-30',TZ_OFFSET_MINUTES:330,
        setPaymentLoading:()=>{},setPeriodTotalsKey:()=>{},setPeriodMilk:()=>{},setPaymentFarmer:()=>{},setFarmerPayments:()=>{},
        setMilkAmount:()=>{},setPaidAmount:()=>{},setPeriodRefreshVersion:()=>{},showAlert:()=>{throw Error('unexpected alert');},
        paymentsApi:{getFarmerSummary:async (...args)=>{calls.push(args);return {success:true,response:{farmer:{id:args[0]}}};}},
        fetchFarmerPayments:async()=>{}};
    vm.runInNewContext(compiled,ctx);
    await module.exports(); ctx.paymentCode='12'; await module.exports();
    assert.deepEqual(calls.map(c=>Array.from(c)),[['11','2026-11-21','2026-11-30',330],['12','2026-11-21','2026-11-30',330]]);
});

test('late responses for an old period cannot overwrite newly selected totals', async () => {
    const source=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const start=source.indexOf('    useEffect(() => {\n        if (!paymentFarmer || !periodReady');
    const end=source.indexOf('\n\n    // Payment tab: fetch farmer summary',start);
    const script=ts.transpileModule(source.slice(start,end),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const requests=[],writes=[]; let effect;
    const ctx={paymentFarmer:{farmer:{code:'11'}},periodReady:true,dateStart:'2026-11-01',dateEnd:'2026-11-10',periodRefreshVersion:0,TZ_OFFSET_MINUTES:330,
        validCollectionPaymentPeriod:period.validCollectionPaymentPeriod,useEffect:fn=>{effect=fn;},setPeriodTotalsKey:v=>writes.push(['key',v]),setPeriodRefreshError:v=>writes.push(['error',v]),
        setPeriodMilk:v=>writes.push(['milk',v]),setPaymentFarmer:()=>{},
        fetchPeriodMilk:(code,start)=>new Promise(resolve=>requests.push({kind:'totals',start,resolve})),
        paymentsApi:{getFarmerSummary:(code,start)=>new Promise(resolve=>requests.push({kind:'summary',start,resolve}))}};
    vm.runInNewContext(script,ctx);
    const cancel=effect(); cancel();
    ctx.dateStart='2026-11-11';ctx.dateEnd='2026-11-20';effect();
    for(const req of requests.filter(r=>r.start==='2026-11-11')) req.resolve(req.kind==='totals'?{amount:100,quantity:2,count:1}:{success:true,response:{milk:{}}});
    await new Promise(resolve=>setImmediate(resolve));
    for(const req of requests.filter(r=>r.start==='2026-11-01')) req.resolve(req.kind==='totals'?{amount:999,quantity:9,count:1}:{success:true,response:{milk:{}}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.some(([key,value])=>key==='key' && value==='11|2026-11-01|2026-11-10'),false);
    assert.equal(writes.some(([key,value])=>key==='milk' && value && value.amount===999),false);
    assert.equal(writes.some(([key,value])=>key==='key' && value==='11|2026-11-11|2026-11-20'),true);
});

test('failed exact-period totals leave settlement blocked and offer retry', async () => {
    const source=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    const start=source.indexOf('    useEffect(() => {\n        if (!paymentFarmer || !periodReady');
    const end=source.indexOf('\n\n    // Payment tab: fetch farmer summary',start);
    const script=ts.transpileModule(source.slice(start,end),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const writes=[]; let effect;
    const ctx={paymentFarmer:{farmer:{code:'11'}},periodReady:true,dateStart:'2026-11-01',dateEnd:'2026-11-10',periodRefreshVersion:0,TZ_OFFSET_MINUTES:330,
        validCollectionPaymentPeriod:period.validCollectionPaymentPeriod,useEffect:fn=>{effect=fn;},setPeriodTotalsKey:v=>writes.push(['key',v]),
        setPeriodRefreshError:v=>writes.push(['error',v]),setPeriodMilk:()=>{},setPaymentFarmer:()=>{},
        fetchPeriodMilk:async()=>null,paymentsApi:{getFarmerSummary:async()=>({success:true,response:{milk:{totalAmount:999}}})}};
    vm.runInNewContext(script,ctx); effect(); await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.some(([key,value])=>key==='key' && value==='11|2026-11-01|2026-11-10'),false);
    assert.equal(writes.some(([key,value])=>key==='error' && value===true),true);
    assert.match(source,/Could not refresh this period\. Tap to retry/);
});

test('payment search retains selected period, keeps overlap guard and only saves refreshed totals', () => {
    const source=fs.readFileSync(path.join(__dirname,'../app/(tabs)/register.tsx'),'utf8');
    assert.doesNotMatch(source,/computeNextPeriodForFarmer|periodUserEditedRef/);
    assert.match(source,/loadCollectionPaymentPeriod\(userId\)/);
    assert.match(source,/saveCollectionPaymentPeriod\(userId, period\)/);
    assert.match(source,/getFarmerSummary\(code, dateStart, dateEnd, TZ_OFFSET_MINUTES\)/);
    assert.match(source,/if \(cancelled\) return;/);
    assert.match(source,/periodTotalsKey !== `\$\{paymentFarmer\.farmer\.code\}\|\$\{dateStart\}\|\$\{dateEnd\}`/);
    assert.match(source,/getOverlappingPeriodsForRange\(dateStart, dateEnd\)/);
    assert.match(source,/periodStart: dateStart,[\s\S]*?periodEnd: dateEnd/);
});
