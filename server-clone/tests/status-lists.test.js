const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function matches(row, query) {
    return Object.entries(query).every(([key, value]) => {
        if (key === '$or') return value.some(part => matches(row, part));
        if (value && typeof value === 'object' && '$ne' in value) return row[key] !== value.$ne;
        if (value && typeof value === 'object' && '$regex' in value) return new RegExp(value.$regex, value.$options).test(String(row[key] || ''));
        return row[key] === value;
    });
}
function fixture(server, route, rows) {
    const handlers = {}; const router = {};
    for (const method of ['get','post','put','delete']) router[method] = (url, ...args) => { handlers[`${method} ${url}`] = args.at(-1); };
    const model = {
        countDocuments: async q => rows.filter(row => matches(row, q)).length,
        aggregate: async stages => {
            let result = rows.filter(row => matches(row, stages[0].$match));
            result = [...result].sort((a,b) => Number(b.isActive !== false) - Number(a.isActive !== false) || Number(a.code) - Number(b.code));
            for (const stage of stages) { if ('$skip' in stage) result = result.slice(stage.$skip); if ('$limit' in stage) result = result.slice(0, stage.$limit); }
            return result;
        },
        find(q) {
            let list = rows.filter(row => matches(row, q));
            const chain = { sort() { list = [...list].sort((a,b) => Number(b.isActive !== false) - Number(a.isActive !== false) || a.name.localeCompare(b.name)); return this; },
                lean() { return this; }, skip(n) { list = list.slice(n); return this; }, limit(n) { list = list.slice(0,n); return this; },
                then(resolve,reject) { return Promise.resolve(list).then(resolve,reject); } };
            return chain;
        },
    };
    const deps = { express: { Router: () => router }, mongoose: {},
        '../models/Farmer': model, '../models/PurchaseFarmer': model, '../models/Member': model,
        '../models/SellingEntry': {}, '../models/MemberPayment': {}, '../lib/selling-mobile': {},
        '../lib/selling-mobile-guard': {}, '../lib/collection-mobile': {}, '../lib/collection-code': {},
        '../middleware/auth': () => {}, '../middleware/subscription': { requireSubscription: () => () => {} } };
    const file = path.resolve(__dirname, `../../${server}/routes/${route}.js`);
    vm.runInNewContext(fs.readFileSync(file,'utf8'), { require: name => { if (!(name in deps)) throw Error(name); return deps[name]; }, module: { exports: {} }, console, RegExp, String, Number, Math, Error, Object, Promise, parseInt, parseFloat });
    return async (query, owner='dairy1') => {
        const res = { statusCode: 200, status(n) { this.statusCode=n; return this; }, json(body) { this.body=body; return this; } };
        await handlers['get /']({ query, userId:owner }, res);
        assert.equal(res.statusCode,200); return res.body.response;
    };
}
const records = [
    ...Array.from({length: 13}, (_,i) => ({ _id:`a${i}`, owner:'dairy1', code:String(i+1), name:`Farmer ${i+1}`, mobile:`900${i}`, isActive:true })),
    ...Array.from({length: 4}, (_,i) => ({ _id:`b${i}`, owner:'dairy1', code:String(i+20), name:`Inactive ${i+1}`, mobile:`800${i}`, isActive:false })),
    { _id:'other', owner:'dairy2', code:'99', name:'Other dairy', mobile:'999', isActive:false },
];
for (const server of ['server-clone','server']) for (const route of ['purchase-farmers','members']) {
    test(`${server}/${route}: counts and filters cover all matching records and remain owner-scoped`, async () => {
        const get=fixture(server,route,records);
        let result=await get({includeInactive:'true',limit:'10',page:'1'});
        assert.equal(result.statusCounts.active,13); assert.equal(result.statusCounts.inactive,4);
        if (server==='server-clone' || route==='members') assert.equal(result.data.length,10);
        result=await get({includeInactive:'true',status:'inactive',limit:'10',page:'1'});
        assert.equal(result.data.length,4); assert.ok(result.data.every(r=>r.isActive===false));
        assert.equal(result.statusCounts.active,13); assert.equal(result.statusCounts.inactive,4);
        result=await get({includeInactive:'true',status:'active',search:'Farmer 1',limit:'10',page:'1'});
        assert.ok(result.data.every(r=>r.isActive!==false && r.name.includes('Farmer 1')));
        assert.equal(result.statusCounts.active,5); assert.equal(result.statusCounts.inactive,0);
        result=await get({includeInactive:'true',status:'inactive',limit:'10'},'dairy2');
        assert.equal(result.statusCounts.active,0); assert.equal(result.statusCounts.inactive,1); assert.equal(result.data[0]._id,'other');
    });
}
