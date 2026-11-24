const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { planSellingAdvance } = require('../lib/selling-advance-settlement');
const owner = 'aaaaaaaaaaaaaaaaaaaaaaaa', other = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const member = 'cccccccccccccccccccccccc', otherMember = 'dddddddddddddddddddddddd';
const id = n => n.toString(16).padStart(24, '0');
class ObjectId { constructor(value) { this.value = value; } toString() { return this.value; } }
const value = x => x instanceof ObjectId ? String(x) : x instanceof Date ? x.getTime() : x;
function matches(row, query) {
    return Object.entries(query).every(([key, condition]) => {
        if (key === '$and') return condition.every(q => matches(row, q));
        if (key === '$or') return condition.some(q => matches(row, q));
        if (key === '$expr') {
            assert.equal(condition.$gt[0].$ifNull[0], '$amount');
            assert.equal(condition.$gt[1].$ifNull[0], '$settledAmount');
            return (row.amount ?? 0) > (row.settledAmount ?? 0);
        }
        const actual = value(row[key]);
        if (condition === null) return actual == null;
        if (condition && typeof condition === 'object' && !(condition instanceof Date) && !(condition instanceof ObjectId)) {
            if ('$ne' in condition && actual === value(condition.$ne)) return false;
            if ('$in' in condition && !condition.$in.some(x => value(x) === actual)) return false;
            if ('$lt' in condition && !(actual != null && actual < value(condition.$lt))) return false;
            return true;
        }
        return actual === value(condition);
    });
}
const advance = (n, opts={}) => ({ _id:id(n), owner, member, amount:10, settledAmount:0, status:'pending', type:'given', date:new Date('2026-11-20T00:00:00Z'), ...opts });
function fixture(advances, payments=[]) {
    const handlers = {};
    const router = { use(){}, get(path,...args){ handlers[path]=args.at(-1); } };
    const identity = { phone:'7454055039', availableModules:{selling:true,collection:false}, collectionLinks:[], ownerNames:{[owner]:'Madhusudan'},
        sellingLinks:[{owner,memberIds:[member],memberDocs:[{_id:member,sellingPaymentBalance:0}]}] };
    const captured=[];
    function model(rows, kind) { return {
        find(query) {
            if(kind==='advances')captured.push(query);
            let take=Infinity;
            return { populate(){return this;}, sort(){return this;}, limit(n){take=n;return this;}, async lean(){
                return rows.filter(r=>matches(r,query)).sort((a,b)=>((b.date?.getTime()??-Infinity)-(a.date?.getTime()??-Infinity))||String(b._id).localeCompare(String(a._id))).slice(0,take)
                    .map(r=>kind==='advances'?{...r,member:{_id:r.member,name:'Prem Singh'}}:{...r});
            }};
        },
        countDocuments:async query => rows.filter(r=>matches(r,query)).length,
        aggregate:async pipeline => {
            if(kind!=='advances')return pipeline[1].$facet ? [{all:[{}],today:[{}]}] : [];
            const selected=rows.filter(r=>matches(r,pipeline[0].$match));
            const groups=new Map();
            for(const r of selected){const k=`${r.owner}:${r.member}`, g=groups.get(k)||{given:0,adjusted:0};
                if(r.type==='adjusted')g.adjusted+=r.amount;else if(r.status!=='settled')g.given+=Math.max(0,r.amount-(r.settledAmount||0)); groups.set(k,g);}
            return [...groups.values()];
        },
    }; }
    const empty=model([],'empty'), selling=model(advances,'advances'), paymentModel=model(payments,'payments');
    const deps={ express:{Router:()=>router},mongoose:{Types:{ObjectId},isValidObjectId:s=>/^[a-f0-9]{24}$/.test(String(s))},
        '../models/MilkCollection':empty,'../models/Payment':empty,'../models/Advance':empty,
        '../models/SellingEntry':empty,'../models/MemberPayment':paymentModel,'../models/SellingAdvance':selling,
        '../middleware/portal-auth':()=>{},'../lib/portalIdentity':{publicPortalIdentity:()=>({name:'Prem Singh',availableModules:['selling']}),toId:v=>v?String(v):'',escapeRegExp:v=>String(v)} };
    vm.runInNewContext(fs.readFileSync(require.resolve('../routes/portal'),'utf8'),{require:n=>deps[n],module:{exports:{}},console,Date,Number,String,Math,Set,Map,RegExp});
    return {captured, async request(path,query){
        const res={statusCode:200,status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};
        await handlers[path]({portalPhone:identity.phone,portalIdentity:identity,query},res);
        assert.equal(res.statusCode,200); return res.body.response;
    }};
}

test('payment removes settled ₹20 from portal open list, not payment history or storage',async()=>{
    const advances=[advance(1,{amount:20,note:'Ghee'})], payments=[];
    const ctx=fixture(advances,payments);
    const before=await ctx.request('/dashboard',{module:'selling'});
    assert.equal(before.advances.length,1);assert.equal(before.summary.advancePending,20);
    // Apply the same allocation/status transition used by member-payments.
    const plan=planSellingAdvance(advances);assert.equal(plan.amount,20);
    for(const a of plan.allocations){a.doc.settledAmount+=a.amount;a.doc.status=a.doc.settledAmount>=a.doc.amount?'settled':'partial';}
    payments.push({_id:id(3),owner,member,date:new Date('2026-11-21'),periodEnd:new Date('2026-11-20'),advanceApplied:20,advanceEffect:'add',amount:100,closingBalance:0});
    const after=await ctx.request('/dashboard',{module:'selling'});
    assert.equal(after.advances.length,0);assert.equal(after.advancePage.total,0);assert.equal(after.summary.advancePending,0);
    assert.equal(after.payments.length,1);assert.equal(after.payments[0].totalAdvanceDeduction,20);
    assert.equal(advances.length,1);assert.equal(advances[0].status,'settled');assert.equal(advances[0].note,'Ghee');
});

test('open list matches dairy filter before pagination and keeps partial remaining and full-ledger summary',async()=>{
    const advances=[
        advance(500,{amount:20,settledAmount:20,status:'settled'}),
        advance(499,{amount:20,settledAmount:20,status:'pending'}),
        advance(498,{amount:40,settledAmount:15,status:'partial'}),
        advance(497,{amount:15,type:'adjusted',status:'settled'}),
        advance(496,{amount:5,isDeleted:true}),advance(495,{owner:other,amount:999}),advance(494,{member:otherMember,amount:999}),
        advance(493,{amount:9,status:undefined,type:undefined,settledAmount:undefined}),
        ...Array.from({length:125},(_,i)=>advance(100+i)),
    ];
    const before=JSON.stringify(advances),ctx=fixture(advances);
    const first=await ctx.request('/dashboard',{module:'selling'});
    assert.equal(first.advancePage.total,127);assert.equal(first.advances.length,120);
    const partial=first.advances.find(r=>r.id===id(498));assert.equal(partial.amount,40);assert.equal(partial.remaining,25);
    assert.equal(first.summary.advancePending,25+9+1250-15);
    assert.ok(first.advancePage.nextCursor);
    const next=await ctx.request('/advances',{module:'selling',...first.advancePage.nextCursor,owner:other});
    assert.equal(next.advances.length,7);assert.equal(next.nextCursor,null);
    const all=[...first.advances,...next.advances];assert.equal(new Set(all.map(x=>x.id)).size,127);
    for(const n of [500,499,497,496,495,494]) assert.ok(!all.some(x=>x.id===id(n)));
    assert.ok(all.some(x=>x.id===id(493)));
    assert.equal(JSON.stringify(advances),before);
});

test('portal and dairy owner use the same open-advance predicate',async()=>{
    const portal=fixture([advance(1)]);
    await portal.request('/dashboard',{module:'selling'});
    const portalConditions=portal.captured[0].$and;
    const handlers={}; const router={use(){}};
    for(const method of ['get','post','put','delete'])router[method]=(path,...args)=>{handlers[method+path]=args.at(-1)};
    let ownerQuery;
    const chain={populate(){return this;},sort(){return this;},skip(){return this;},limit(){return this;},async lean(){return []}};
    const deps={express:{Router:()=>router},mongoose:{isValidObjectId:()=>false},'../models/Member':{},
        '../models/SellingAdvance':{find(q){if(q.$and)ownerQuery=q;return chain},countDocuments:async()=>0},'../models/MemberPayment':{},
        '../middleware/auth':()=>{},'../middleware/subscription':{requireSubscription:()=>()=>{}}};
    vm.runInNewContext(fs.readFileSync(require.resolve('../routes/selling-advances'),'utf8'),{require:n=>deps[n],module:{exports:{}},console,Number,String,Math,parseInt});
    const res={json(){return this},status(){return this}};
    await handlers['get/']({query:{status:'open'},userId:owner},res);
    assert.deepEqual(JSON.parse(JSON.stringify(portalConditions)),JSON.parse(JSON.stringify(ownerQuery.$and)));
});
