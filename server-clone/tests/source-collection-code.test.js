const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function fixture(initial = [], failCommit = false) {
    const state = { farmers: initial.map(x => ({...x})), reservations: [] }; let sequence=0;
    const matches = (item,q) => Object.entries(q).every(([key,value]) => {
        if (value instanceof RegExp) return value.test(String(item[key] || ''));
        if (value && typeof value === 'object' && '$ne' in value) return String(item[key]) !== String(value.$ne);
        return String(item[key]) === String(value);
    });
    const chain = value => ({ session() { return this; }, lean: async () => value });
    const Farmer = {
        findOne:q=>chain(state.farmers.find(f=>matches(f,q)) || null),
        create:async rows=>{ const farmer={...rows[0],_id:String(rows[0]._id),isActive:true}; state.farmers.push(farmer); return [farmer]; },
    };
    const Reservation = {
        createCollection:async()=>{}, findOne:q=>chain(state.reservations.find(r=>matches(r,q))||null),
        create:async rows=>{if(state.reservations.some(r=>r._id===rows[0]._id)) throw Object.assign(new Error('duplicate'),{code:11000});state.reservations.push({...rows[0],farmer:String(rows[0].farmer)});return rows;},
        deleteOne:async q=>{state.reservations=state.reservations.filter(r=>!matches(r,q));},
    };
    const mongoose = { Types:{ObjectId:class { constructor(){this.id=`new-${++sequence}`;} toString(){return this.id;} }},
        startSession:async()=>({ withTransaction:async fn=>{const before=JSON.stringify(state);try{await fn();if(failCommit) throw Error('commit failed');}catch(e){Object.assign(state,JSON.parse(before));throw e;}},endSession:async()=>{} }) };
    const helper={exports:{}}; const helperDeps={mongoose,'../models/PurchaseFarmer':Farmer,'../models/CollectionCodeReservation':Reservation};
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../server/lib/collection-code.js'),'utf8'),{module:helper,require:n=>helperDeps[n],RegExp,String,Error,Object});
    const handlers={}, router={}; for(const method of ['get','post','put','delete']) router[method]=(url,...args)=>{handlers[`${method} ${url}`]=args.at(-1);};
    const deps={express:{Router:()=>router},mongoose,'../models/PurchaseFarmer':Farmer,'../lib/collection-code':helper.exports,'../middleware/auth':()=>{},'../middleware/subscription':{requireSubscription:()=>()=>{}}};
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../server/routes/purchase-farmers.js'),'utf8'),{module:{exports:{}},require:n=>deps[n],console,RegExp,String,Number,Math,Error,Object,parseInt,parseFloat,Promise});
    return {state, async create(body, owner='dairy1') {const res={statusCode:200,status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};await handlers['post /']({body,userId:owner},res);return res;}};
}
for (const active of [true,false]) test(`source collection code rejects ${active?'active':'inactive'} duplicate without changing the farmer`,async()=>{
    const c=fixture([{_id:'old',owner:'dairy1',code:'  Ab1 ',name:'Old',isActive:active}]);
    assert.equal((await c.create({code:' ab1 ',name:'New'})).statusCode,409);
    assert.equal(c.state.farmers.length,1); assert.equal(c.state.farmers[0].name,'Old'); assert.equal(c.state.farmers[0].isActive,active);
    assert.equal(c.state.reservations.length,0);
    assert.equal((await c.create({code:'AB1',name:'Other dairy'},'dairy2')).statusCode,201);
});
test('source code lookup treats regex special characters literally', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../../server/routes/purchase-farmers.js'), 'utf8');
    const lines = source.split('\n').filter(line => /^(const escapeRegExp|const normalizeCode|const codeRegex)/.test(line)).join('\n');
    const context = { RegExp, String }; vm.runInNewContext(`${lines}\nresult = codeRegex(' A.1[2]+ ');`, context);
    assert.equal(context.result.test(' a.1[2]+ '), true);
    assert.equal(context.result.test('AB12'), false);
});
test('source code reservation blocks duplicates and transaction failure leaves no data',async()=>{
    const c=fixture(); assert.equal((await c.create({code:'1',name:'One'})).statusCode,201);
    assert.equal((await c.create({code:'1',name:'Two'})).statusCode,409); assert.equal(c.state.farmers.length,1);
    const broken=fixture([],true); assert.equal((await broken.create({code:'1',name:'One'})).statusCode,500);
    assert.equal(broken.state.farmers.length,0); assert.equal(broken.state.reservations.length,0);
});
