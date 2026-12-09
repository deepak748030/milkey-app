const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createPhoneOtpService } = require('./helpers/memoryPhoneOtp');

const A='aaaaaaaaaaaaaaaaaaaaaaaa', B='bbbbbbbbbbbbbbbbbbbbbbbb', C='cccccccccccccccccccccccc';
const phone='7454055039';
const response=()=>({statusCode:200,status(n){this.statusCode=n;return this;},json(data){this.body=data;return this;},set(){return this;}});
function identityTools() {
    const module={exports:{}};
    vm.runInNewContext(fs.readFileSync(require.resolve('../lib/portalIdentity'),'utf8'),{
        module,require:()=>({}),Number,String,Object,Array,Set,Map,RegExp,
    });
    return module.exports;
}
function fixture() {
    const tools=identityTools();
    let identity={phone,ownerNames:{[A]:'Khem Singh Dairy',[B]:'Madhusudan'},dairyNames:['Khem Singh Dairy','Madhusudan'],
        dairyDetails:{[A]:{address:'Village A'},[B]:{address:'Village B'}},
        collectionLinks:[{owner:A,code:'F1',name:'Farmer A',dairyName:'Khem Singh Dairy',linkedDairyName:'Khem Singh Dairy',allProfileIds:['fa'],farmerIds:['fa']}],
        sellingLinks:[{owner:A,code:'C1',name:'Customer A',dairyName:'Khem Singh Dairy',linkedDairyName:'Khem Singh Dairy',memberIds:['ma'],memberDocs:[{_id:'ma',name:'Customer A',ratePerLiter:50}]},
            {owner:B,code:'C2',name:'Customer B',dairyName:'Madhusudan',linkedDairyName:'Madhusudan',memberIds:['mb'],memberDocs:[{_id:'mb',name:'Customer B',ratePerLiter:70}]}],
        availableModules:{collection:true,selling:true}};
    const identityDeps={...tools,normalizePhone:x=>x,findPortalProfiles:async()=>identity};
    const tokens=require('../lib/portalToken');
    const handlers={};
    const router={use(){},post(path,...args){handlers[path]=args.at(-1);},get(path,...args){handlers[path]=args.at(-1);}};
    const { service: otpService } = createPhoneOtpService();
    const deps={express:{Router:()=>router},
        '../lib/ninzaSms':{sendNinzaOtp:async()=>({ok:true}),generate6DigitOtp:()=> '123456'},
        '../lib/phoneOtp':otpService,
        '../lib/portalIdentity':identityDeps,'../lib/portalToken':tokens,'../middleware/portal-auth':()=>{}};
    vm.runInNewContext(fs.readFileSync(require.resolve('../routes/portal-auth'),'utf8'),{require:n=>deps[n],module:{exports:{}},process:{env:{ALLOW_TEST_OTP:'true'}},console,Date,Map,String,Object,RegExp});
    const middlewareMod={exports:{}};
    vm.runInNewContext(fs.readFileSync(require.resolve('../middleware/portal-auth'),'utf8'),{
        require:n=>n==='../lib/portalToken'?tokens:identityDeps,module:middlewareMod,console,
    });
    return {tools,tokens,handlers,auth:middlewareMod.exports,get identity(){return identity},set identity(v){identity=v}};
}

async function request(handler,body) { const res=response(); await handler({body},res); return res; }
async function authenticate(ctx,token) {
    const req={headers:{authorization:`Bearer ${token}`}},res=response();let next=false;
    await ctx.auth(req,res,()=>{next=true}); return {req,res,next};
}

test('OTP selection yields separate signed dairy sessions and filters both modules',async()=>{
    const c=fixture();
    assert.equal((await request(c.handlers['/send-otp'],{phone})).statusCode,200);
    const verify=await request(c.handlers['/verify-otp'],{phone,otp:'123456'});
    assert.equal(verify.statusCode,200);
    const pending=verify.body.response;
    assert.equal(pending.token,undefined); assert.equal(pending.user,undefined);
    assert.deepEqual(Array.from(pending.dairies, x=>x.name).sort(),['Khem Singh Dairy','Madhusudan'].sort());
    assert.equal((await authenticate(c,pending.selectionToken)).next,false);
    const bad=await request(c.handlers['/select-dairy'],{selectionToken:pending.selectionToken,dairyId:C});
    assert.equal(bad.statusCode,403);
    const choice=await request(c.handlers['/select-dairy'],{selectionToken:pending.selectionToken,dairyId:B});
    assert.equal(choice.statusCode,200);
    const login=choice.body.response;
    assert.equal(login.user.moduleProfiles.selling.name,'Customer B');
    assert.deepEqual(Array.from(login.user.linkedDairyNames),['Madhusudan']);
    assert.deepEqual(Array.from(login.user.availableModules),['selling']);
    const auth=await authenticate(c,login.token);
    assert.equal(auth.next,true);
    assert.deepEqual(Array.from(auth.req.portalIdentity.sellingLinks,x=>x.owner),[B]);
    assert.equal(auth.req.portalIdentity.collectionLinks.length,0);
    assert.equal(auth.req.portalIdentity.ownerNames[A],undefined);
    const other=await request(c.handlers['/select-dairy'],{selectionToken:pending.selectionToken,dairyId:A});
    const otherAuth=await authenticate(c,other.body.response.token);
    assert.equal(otherAuth.next,true);
    assert.deepEqual(Array.from(other.body.response.user.linkedDairyNames),['Khem Singh Dairy']);
    assert.deepEqual(Array.from(other.body.response.user.availableModules),['collection','selling']);
    assert.deepEqual(Array.from(otherAuth.req.portalIdentity.sellingLinks,x=>x.owner),[A]);
    assert.deepEqual(Array.from(otherAuth.req.portalIdentity.collectionLinks,x=>x.owner),[A]);
    assert.equal((await request(c.handlers['/select-dairy'],{selectionToken:login.token,dairyId:A})).statusCode,401);
    assert.equal((await request(c.handlers['/select-dairy'],{selectionToken:'garbage',dairyId:A})).statusCode,401);
    c.identity=c.tools.scopePortalIdentity(c.identity,A);
    assert.equal((await request(c.handlers['/select-dairy'],{selectionToken:pending.selectionToken,dairyId:B})).statusCode,403);
    assert.equal((await authenticate(c,login.token)).res.statusCode,401);
});

test('single dairy logs in directly; legacy multi-dairy and revoked access are denied',async()=>{
    const c=fixture();
    const legacy=c.tokens.signPortalToken(phone);
    assert.equal((await authenticate(c,legacy)).res.statusCode,401);
    c.identity=c.tools.scopePortalIdentity(c.identity,A);
    assert.equal((await authenticate(c,legacy)).next,true);
    await request(c.handlers['/send-otp'],{phone});
    const login=(await request(c.handlers['/verify-otp'],{phone,otp:'123456'})).body.response;
    assert.ok(login.token); assert.equal(login.selectionToken,undefined);
    assert.equal((await authenticate(c,login.token)).next,true);
    c.identity={...c.identity,collectionLinks:[],sellingLinks:[],availableModules:{collection:false,selling:false}};
    assert.equal((await authenticate(c,login.token)).res.statusCode,401);
});

test('all dashboard and history endpoints consume only middleware-scoped identity',()=>{
    const portal=fs.readFileSync(require.resolve('../routes/portal'),'utf8');
    for(const endpoint of ['/dashboard','/collection-entries','/selling-entries','/collection-payments','/selling-payments','/advances']) {
        const start=portal.indexOf(`router.get('${endpoint}', portalAuth`);
        assert.notEqual(start,-1,endpoint);
        assert.match(portal.slice(start,portal.indexOf('\n});',start)),/const identity = req\.portalIdentity;/);
    }
    const auth=fs.readFileSync(require.resolve('../routes/portal-auth'),'utf8');
    assert.match(auth,/router.get\('\/session', portalAuth[\s\S]*const identity = req\.portalIdentity/);
});

test('selected dairy alone reaches selling dashboard, totals, entries, payments and advances',async()=>{
    const c=fixture(), handlers={};
    const router={use(){},get(path,...args){handlers[path]=args.at(-1);}};
    const raw=[
        {owner:A,member:'ma',name:'Customer A',amount:33},
        {owner:B,member:'mb',name:'Customer B',amount:20},
    ];
    const same=(a,b)=>String(a)===String(b);
    const matches=(doc,q)=>Object.entries(q).every(([k,v])=>{
        if(k==='$or')return v.some(x=>matches(doc,x));
        if(k==='$and')return v.every(x=>matches(doc,x));
        if(k==='$expr')return (doc.amount ?? 0) > (doc.settledAmount ?? 0);
        if(v && typeof v==='object' && '$in' in v)return v.$in.some(x=>same(doc[k],x));
        if(v && typeof v==='object' && '$ne' in v)return doc[k]!==v.$ne;
        if(v && typeof v==='object' && '$lt' in v)return doc[k]<v.$lt;
        return same(doc[k],v);
    });
    const makeRows=(add={})=>raw.map((r,i)=>({...r,...add,_id:String(i+1),date:new Date('2026-11-20T00:00:00Z'),morningQuantity:i+1,rate:50}));
    function model(rows,kind){return {
        find(query){const filtered=rows.filter(r=>matches(r,query));return {populate(){return this},sort(){return this},limit(n){this.n=n;return this},async lean(){return filtered.slice(0,this.n||999).map(r=>({...r,member:{_id:r.member,name:r.name}}));}};},
        countDocuments:async query=>rows.filter(r=>matches(r,query)).length,
        aggregate:async pipeline=>{
            const found=rows.filter(r=>matches(r,pipeline[0].$match));
            if(kind==='entry' && pipeline[1].$facet)return [{all:[{amount:found.reduce((s,r)=>s+r.amount,0),quantity:found.reduce((s,r)=>s+r.morningQuantity,0)}],today:[]}];
            if(kind==='entry')return [{total:found.reduce((s,r)=>s+r.amount,0)}];
            if(kind==='advance')return found.map(r=>({given:r.amount,adjusted:0}));
            return [];
        },
    };}
    const entry=model(makeRows(),'entry'), advance=model(makeRows({type:'given',status:'pending'}),'advance'), payment=model(makeRows({closingBalance:0}),'payment');
    const deps={express:{Router:()=>router},mongoose:{Types:{ObjectId:class {constructor(v){this.value=v} toString(){return this.value}}},isValidObjectId:x=>/^[a-f0-9]{24}$/.test(String(x))},
        '../models/MilkCollection':{},'../models/Payment':{},'../models/Advance':{},'../models/SellingEntry':entry,'../models/MemberPayment':payment,'../models/SellingAdvance':advance,
        '../middleware/portal-auth':c.auth,'../lib/portalIdentity':c.tools};
    vm.runInNewContext(fs.readFileSync(require.resolve('../routes/portal'),'utf8'),{require:n=>deps[n],module:{exports:{}},console,Date,Number,String,Math,Set,Map,RegExp});
    for(const [owner,amount,name] of [[A,33,'Customer A'],[B,20,'Customer B']]) {
        const authenticated=await authenticate(c,c.tokens.signPortalToken(phone,owner));
        const res=response(); await handlers['/dashboard']({...authenticated.req,query:{module:'selling'}},res);
        assert.equal(res.statusCode,200);
        const d=res.body.response;
        assert.equal(d.entries.length,1);assert.equal(d.entries[0].customerName,name);
        assert.equal(d.payments.length,1);assert.equal(d.payments[0].amount,amount);
        assert.equal(d.advances.length,1);assert.equal(d.advances[0].amount,amount);
        assert.equal(d.summary.advancePending,amount);
        assert.equal(d.summary.totalMilkAmount,amount);
        assert.equal(d.profile.moduleProfiles.selling.name,name);
    }
});

test('portal OTP verify tolerates retries and wrong guesses without wiping the code', async () => {
    const c = fixture();
    assert.equal((await request(c.handlers['/send-otp'], { phone })).statusCode, 200);

    const wrong = await request(c.handlers['/verify-otp'], { phone, otp: '000000' });
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.body.success, false);
    const wrongAgain = await request(c.handlers['/verify-otp'], { phone, otp: '000000' });
    assert.equal(wrongAgain.statusCode, 400);

    const good = await request(c.handlers['/verify-otp'], { phone, otp: '123456' });
    assert.equal(good.statusCode, 200);
    assert.equal(good.body.success, true);

    // Pressing verify twice must not fall back to "OTP expired or not found".
    const again = await request(c.handlers['/verify-otp'], { phone, otp: '123456' });
    assert.equal(again.statusCode, 200);
    assert.equal(again.body.success, true);
});

test('portal send-otp throttles resends instead of silently replacing the live code', async () => {
    const c = fixture();
    assert.equal((await request(c.handlers['/send-otp'], { phone })).statusCode, 200);
    const resend = await request(c.handlers['/send-otp'], { phone });
    assert.equal(resend.statusCode, 429);
    assert.equal(resend.body.code, 'OTP_RATE_LIMIT');

    // The first code is still valid after the refused resend.
    const verify = await request(c.handlers['/verify-otp'], { phone, otp: '123456' });
    assert.equal(verify.statusCode, 200);
});

test('portal verify with no OTP requested keeps the familiar message', async () => {
    const c = fixture();
    const res = await request(c.handlers['/verify-otp'], { phone, otp: '123456' });
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /expired or not found/i);
});
