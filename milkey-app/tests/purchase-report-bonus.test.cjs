const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const run = (src, ctx, filename='test.ts') => vm.runInNewContext(ts.transpileModule(src, {fileName:filename, compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020, jsx:ts.JsxEmit.React, esModuleInterop:true}}).outputText, ctx);
const summaryModule = {exports:{}};
run(read('lib/purchaseReportSummary.ts'), {module:summaryModule, exports:summaryModule.exports, Number, Intl});
const {resolveReportBonus, reportSummaryNumber} = summaryModule.exports;

test('bonus uses full server total, or complete legacy pages, never a partial subtotal', () => {
    const rows = [{bonusAmount:25}, {bonusAmount:32.5}, {bonusAmount:0}, {}];
    assert.equal(resolveReportBonus(0, rows, true), 0);
    assert.equal(resolveReportBonus(150.75, rows, false), 150.75);
    assert.equal(resolveReportBonus(undefined, rows, true), 57.5);
    assert.equal(resolveReportBonus(null, rows, false), null);
    assert.equal(resolveReportBonus(undefined, [], true), 0);
    assert.equal(reportSummaryNumber(57, 0, 3), '57');
    assert.equal(reportSummaryNumber(3456.27), '3,456.27');
    assert.equal(reportSummaryNumber(3456.27 / 57, 2), '60.64');
    assert.equal(reportSummaryNumber(25.5), '25.5');
});

async function fetchReport(pages, farmer = null, maxRows = 4, countPerPage = 2) {
    const source = read('app/(tabs)/purchase.tsx');
    const start = source.indexOf('    const fetchReportData = useCallback(');
    const end = source.indexOf(']);', source.indexOf('    }, [reportStartDate, reportEndDate,', start)) + 3;
    const excerpt = source.slice(start, end).replace('const fetchReportData =', 'module.exports =');
    assert.ok(excerpt.includes('setReportBonus('));
    const mod = {exports:{}}; const state = {}; const requests = [];
    const ctx = {module:mod, exports:mod.exports, useCallback:fn=>fn, reportStartDate:'2026-11-11', reportEndDate:'2026-11-21', selectedReportFarmer:farmer, reportKey:'period', reportRequestIdRef:{current:0}, REPORT_MAX_ROWS:maxRows, REPORT_PAGE_SIZE:countPerPage, TZ_OFFSET_MINUTES:330, resolveReportBonus,
        milkCollectionsApi:{getAll:async query=>{requests.push(query);return pages[query.page-1] || {success:true,response:{data:[],count:0,totals:{quantity:0,amount:0}}};}},
        setReportLoading:v=>state.loading=v, setReportError:v=>state.error=v, setReportCollections:v=>state.rows=v, setReportTotals:v=>state.totals=v, setReportBonus:v=>state.bonus=v, setReportTotalCount:v=>state.count=v, setReportLoadedKey:v=>state.key=v,
        Number, String, Array, Math, Error};
    run(excerpt, ctx, 'purchase.tsx'); await mod.exports();
    return {state, requests};
}

test('actual report fetch respects filters, pages, server total, and legacy fallback', async () => {
    const page = (data, count, bonus) => ({success:true,response:{data, count, totals:{quantity:57, amount:3456.27, ...(bonus === undefined ? {} : {bonusAmount:bonus})}}});
    const rows = [{bonusAmount:25}, {bonusAmount:5}, {bonusAmount:2}];
    let result = await fetchReport([page(rows.slice(0,2), 3, 32), page(rows.slice(2), 3, 32)], {_id:'f1',code:'11'});
    assert.equal(result.state.bonus,32); assert.equal(result.state.rows.length,3);
    assert.equal(result.requests[0].farmerCode,'11'); assert.equal(result.requests[0].isPaid,'all');
    assert.equal(result.requests[0].startDate,'2026-11-11'); assert.equal(result.requests[0].endDate,'2026-11-21');
    result = await fetchReport([page(rows.slice(0,2),3), page(rows.slice(2),3)]);
    assert.equal(result.state.bonus,32);
    result = await fetchReport([page(rows.slice(0,2),10), page(rows.slice(0,2),10)]);
    assert.equal(result.state.bonus,null); assert.equal(result.state.count,10);
    result = await fetchReport([page(rows.slice(0,2),10,90), page(rows.slice(0,2),10,90)]);
    assert.equal(result.state.bonus,90); assert.equal(result.state.count,10);
    result = await fetchReport([{success:false,message:'Offline'}]);
    assert.equal(result.state.bonus,null); assert.equal(result.state.error,'Offline');
});

test('report UI has four summary values, accessible full-range bonus and a safe unavailable state', () => {
    const tab = read('components/purchase/tabs/PurchaseReportTab.tsx');
    const card = tab.slice(tab.indexOf('{/* Report Summary */}'), tab.indexOf('{/* Print & Export Buttons */}'));
    for (const label of ['Quantity','Avg Rate','Amount','Bonus']) assert.ok(card.includes(`>${label}</Text>`), label);
    assert.match(card, /filteredReportBonus == null \? '--'/);
    assert.match(card, /reportSummaryNumber\(filteredReportBonus\)/);
    assert.match(card, /Bonus total unavailable/);
    assert.match(card, /adjustsFontSizeToFit/);
    assert.doesNotMatch(tab, /filteredReportCollections\.reduce\(\(sum, c: any\) => sum \+ \(Number\(c\.bonusAmount\)/);
    const screen = read('app/(tabs)/purchase.tsx');
    assert.match(screen, /filteredReportBonus = reportIsCurrent && !reportLoading && !reportError/);
    assert.match(screen, /filteredReportTotals, filteredReportBonus, filteredReportCollections/);
});

test('rendered summary shows Quantity, Avg Rate, Amount and Bonus for selected data', () => {
    const createElement = (type, props, ...children) => ({type, props:props || {}, children});
    const react = {__esModule:true, default:{createElement}};
    const mod = {exports:{}};
    const noopComponent = 'Component';
    const mockRequire = name => {
        if (name === 'react') return react;
        if (name === '@/lib/purchaseReportSummary') return summaryModule.exports;
        if (name === 'react-native') return new Proxy({}, {get:(_, key)=>key === 'Platform' ? {OS:'android'} : String(key)});
        return new Proxy({}, {get:()=>noopComponent});
    };
    run(read('components/purchase/tabs/PurchaseReportTab.tsx'), {module:mod,exports:mod.exports,require:mockRequire,Number,String,Array,Math}, 'PurchaseReportTab.tsx');
    const data = {s:new Proxy({}, {get:()=>({})}), colors:{primary:'green',foreground:'black',border:'gray'}, t:{common:{}}, reportStartDate:'2026-11-11', reportEndDate:'2026-11-21', reportLoading:false, reportError:'', filteredReportTotals:{quantity:57, amount:3456.27}, filteredReportBonus:25, filteredReportCollections:[], reportCollections:[], reportTotalCount:0, reportFarmers:[], reportFarmerCodeSearch:''};
    const tree = mod.exports.PurchaseReportTab({ctx:data});
    const nodes=[]; function visit(node) {if (!node || typeof node !== 'object') return; if (Array.isArray(node)) return node.forEach(visit); nodes.push(node); node.children?.forEach(visit);}
    visit(tree);
    const text = nodes.filter(node=>node.type === 'Text').map(node=>node.children.join(''));
    assert.ok(text.includes('57 L')); assert.ok(text.includes('₹60.64'));
    assert.ok(text.includes('₹3,456.27')); assert.ok(text.includes('₹25'));
    for (const value of ['Quantity','Avg Rate','Amount','Bonus']) assert.ok(text.includes(value));
});
