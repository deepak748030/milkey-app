const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const mongoose = require('mongoose');
const paging = require('../lib/pagination');

function setup(models) {
    const handlers = {};
    const router = {};
    for (const method of ['get','post','put','delete','patch']) router[method] = (path, ...callbacks) => { handlers[`${method} ${path}`] = callbacks.at(-1); };
    const stubs = { express: { Router: () => router }, mongoose, '../lib/pagination': paging, '../lib/admin-collection-date': require('../lib/admin-collection-date') };
    const context = { module: { exports: {} }, console, process, Buffer, Date, RegExp, Object, Promise, Map, String, Number, Math, require(name) {
        if (stubs[name]) return stubs[name];
        if (name.startsWith('../models/')) return models[name.split('/').at(-1)] || {};
        if (name === 'jsonwebtoken' || name === 'crypto' || name === '../lib/cloudinary' || name.startsWith('../lib/')) return {};
        throw Error(name);
    } };
    vm.runInNewContext(fs.readFileSync(require.resolve('../routes/admin.js'), 'utf8'), context);
    return async (path, query) => {
        const res = { code: 200, status(n) { this.code=n; return this; }, json(body) { this.body=body; return this; } };
        await handlers[`get ${path}`]({ query }, res);
        return res;
    };
}
function chain(rows) {
    const c = { populate(){return this}, sort(){return this}, skip(){return this}, limit(){return this}, select(){return this}, lean(){return this}, then(resolve,reject){return Promise.resolve(rows).then(resolve,reject)} };
    return c;
}
const owner = '507f1f77bcf86cd799439011';

test('farmer list casts owner in aggregation, merges legacy with unified before pagination and marks source', async () => {
    let stages;
    const Farmer = { collection:{name:'farmers'}, aggregate: async s => { stages=s; return [{data:[{_id:'u', _adminSource:'unified'}],count:[{total:1}]}] }, populate: async()=>{} };
    const get = setup({Farmer,PurchaseFarmer:{collection:{name:'purchasefarmers'}}});
    const res = await get('/purchase-farmers',{userId:owner,page:'2',limit:'10',status:'active'});
    assert.equal(res.code,200);
    assert.ok(stages[0].$match.owner instanceof mongoose.Types.ObjectId);
    assert.equal(String(stages[0].$match.owner), owner);
    assert.equal(stages[0].$match.isActive.$ne,false);
    assert.equal(stages[2].$unionWith.coll,'purchasefarmers');
    assert.equal(stages[2].$unionWith.pipeline[1].$lookup.from,'farmers');
    assert.equal(stages.at(-1).$facet.data[0].$skip,10);
    assert.equal(res.body.response.farmers[0]._adminSource,'unified');
    assert.equal((await get('/purchase-farmers',{userId:'invalid'})).code,400);
});

test('collection totals use ObjectId for owner but retain all other filters', async () => {
    let match;
    const MilkCollection = {countDocuments: async()=>0, find:()=>chain([]), aggregate: async stages => { match=stages[0].$match; return [{totalQuantity:12,totalAmount:430}]; }};
    const res=await setup({MilkCollection})('/milk-collections',{userId:owner,shift:'morning',isPaid:'false'});
    assert.equal(res.code,200);
    assert.ok(match.owner instanceof mongoose.Types.ObjectId);
    assert.equal(String(match.owner),owner);
    assert.equal(match.shift,'morning'); assert.equal(match.isPaid,false);
    assert.equal(res.body.response.totals.amount,430);
});

test('collection payment search includes inactive farmers and scopes owner', async () => {
    let farmerQuery, paymentQuery, sort;
    const Farmer={find:q=>{farmerQuery=q;return chain([{_id:'deleted-farmer'}])}};
    const Payment={countDocuments:async q=>{paymentQuery=q;return 1},find:()=>{const c=chain([{_id:'payment'}]); c.sort=s=>{sort=s;return c}; return c}};
    const res=await setup({Farmer,Payment})('/register-payments',{userId:owner,search:'11'});
    assert.equal(res.code,200); assert.equal(farmerQuery.owner,owner);
    assert.equal('isActive' in farmerQuery,false);
    assert.equal(paymentQuery.farmer.$in[0],'deleted-farmer');
    assert.equal(sort.createdAt,-1); assert.equal(sort._id,-1);
});

test('selling aggregate totals cast both owner and customer filters', async () => {
    for (const [path, model] of [['/selling-entries','SellingEntry'],['/member-payments','MemberPayment']]) {
        let match;
        const m={countDocuments:async()=>0,find:()=>chain([]),aggregate:async s=>{match=s[0].$match;return []}};
        const res=await setup({[model]:m})(path,{userId:owner,memberId:owner});
        assert.equal(res.code,200, path);
        assert.ok(match.owner instanceof mongoose.Types.ObjectId); assert.ok(match.member instanceof mongoose.Types.ObjectId);
    }
});

test('code-only collection names are resolved by owner and literal code without rewriting records', async () => {
    const record = {farmerCode:'A.B', owner:{_id:new mongoose.Types.ObjectId(owner)}, purchaseFarmer:null};
    let farmerQuery;
    const Farmer={find:q=>{farmerQuery=q; return chain([{_id:'u', owner:new mongoose.Types.ObjectId(owner),code:'A.B',name:'Current',mobile:'123'}])}};
    const PurchaseFarmer={find:()=>chain([])};
    const MilkCollection={countDocuments:async()=>1,find:()=>chain([record]),aggregate:async()=>[]};
    const res=await setup({Farmer,PurchaseFarmer,MilkCollection})('/milk-collections',{});
    assert.equal(res.code,200);
    assert.equal(String(farmerQuery.$or[0].owner),owner);
    assert.ok(farmerQuery.$or[0].code.test('A.B'));
    assert.ok(farmerQuery.$or[0].code.test('  a.b '));
    assert.equal(farmerQuery.$or[0].code.test('AxB'),false);
    assert.equal(res.body.response.collections[0].purchaseFarmer.name,'Current');
});

test('farmer report groups code-only records per owner and retains code when the farmer is missing', async () => {
    let group;
    const MilkCollection={aggregate:async stages=>{ if (stages[1].$group._id === null) return []; group=stages[1].$group._id; return [{_id:{owner:new mongoose.Types.ObjectId(owner),code:'11',legacyRef:null},count:2}] }};
    const Farmer={find:()=>chain([])}, PurchaseFarmer={find:()=>chain([])};
    const res=await setup({MilkCollection,Farmer,PurchaseFarmer})('/milk-collections/report',{groupBy:'farmer',userId:owner});
    assert.equal(res.code,200); assert.equal(group.owner,'$owner');
    assert.equal(res.body.response.report[0].farmer.code,'11');
    assert.equal(res.body.response.report[0].farmer.name,'Unknown');
    assert.equal(res.body.response.report[0].count,2);
});

test('advances pending filter includes partial records and searches inactive farmers for the owner', async () => {
    let query, farmerQuery, sort;
    const Farmer = {find:q=>{farmerQuery=q;return chain([{_id:'farmer'}])}};
    const Advance = {countDocuments:async q=>{query=q;return 1},find:()=>{const c=chain([]);c.sort=s=>{sort=s;return c};return c}};
    const res = await setup({Farmer,Advance})('/register-advances',{status:'pending',userId:owner,search:'A.B'});
    assert.equal(res.code,200); assert.equal(query.status.$in[0],'pending'); assert.equal(query.status.$in[1],'partial');
    assert.equal('isActive' in farmerQuery,false); assert.equal(farmerQuery.owner,owner);
    assert.equal(sort._id,-1); assert.equal(new RegExp(farmerQuery.$or[0].code.$regex,'i').test('AxB'),false);
});

test('collection date filters keep Mongo dates and legacy strings within the same inclusive calendar day', () => {
    const {collectionDateFilter}=require('../lib/admin-collection-date');
    const f=collectionDateFilter('2026-01-01','2026-01-01');
    assert.equal(f.$or[0].date.$gte.toISOString(),'2025-12-31T18:30:00.000Z');
    assert.equal(f.$or[0].date.$lt.toISOString(),'2026-01-01T18:30:00.000Z');
    assert.equal(f.$or[1].$expr.$and[0].$eq[1],'string');
    assert.throws(()=>collectionDateFilter('2026-02-30','2026-03-01'));
    assert.throws(()=>collectionDateFilter('2026-02-01','2026-01-01'));
    const MilkCollection=require('../models/MilkCollection');
    assert.doesNotThrow(()=>MilkCollection.find({$and:[f]}).cast());
});
