const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const { createSubscriptionReconciler } = require('../lib/razorpay-subscription-sync');

function setup(options = {}) {
    const handlers = {}, router = {};
    for (const method of ['get','post','put','delete']) router[method]=(route,...args)=>{ handlers[`${method} ${route}`]=args.at(-1) };
    const secret='unit-test-key';
    const sub={_id:'s1',user:'u1',amount:100,transactionId:'SUB1',paymentStatus:'pending',razorpayOrderId:'order_1',razorpayOrderIds:['order_1']};
    if (options.unbound) { sub.razorpayOrderId=''; sub.razorpayOrderIds=[]; }
    const chain=value=>({populate:async()=>value,lean:async()=>value, then:(resolve,reject)=>Promise.resolve(value).then(resolve,reject)});
    const UserSubscription={
        findOne(q){
            if (q.user && q.user !== sub.user) return chain(null);
            if (q.transactionId && q.transactionId!==sub.transactionId) return chain(null);
            if(q.$or && !q.$or.some(x=>Object.values(x).includes(sub.razorpayOrderId))) return chain(null);
            return chain({...sub});
        },
        findOneAndUpdate(q,update){
            if(q.paymentStatus?.$in && !q.paymentStatus.$in.includes(sub.paymentStatus)) return chain(null);
            if(q.$and && (sub.razorpayCreateLock || sub.razorpayOrderId)) return chain(null);
            if(q.razorpayCreateLock && sub.razorpayCreateLock!==q.razorpayCreateLock) return chain(null);
            Object.assign(sub,update.$set); if(update.$addToSet) sub.razorpayOrderIds.push(update.$addToSet.razorpayOrderIds);
            if(update.$unset) { delete sub.razorpayCreateLock; delete sub.razorpayCreateLockAt; }
            return chain({...sub});
        },
        updateOne:async(q)=>{ if(q.razorpayCreateLock===sub.razorpayCreateLock){delete sub.razorpayCreateLock;delete sub.razorpayCreateLockAt;} }
    };
    const order={id:'order_1',receipt:'SUB1',currency:'INR',amount:10000,status:'paid'};
    const payment={id:'pay_1',order_id:'order_1',currency:'INR',amount:10000,status:'captured',amount_refunded:0};
    let creates=0;
    const fakeFetch=async (url,options)=>({json:async()=>{if (options?.method==='POST') {creates++;return {...order,status:'created'}} return url.endsWith('/payments')?{items:[payment]}:order;}});
    const deps={express:{Router:()=>router}, crypto, '../middleware/auth':()=>{}, '../models/UserSubscription':UserSubscription,
        '../models/User':{findById:()=>({lean:async()=>null})}, '../models/Referral':{}, '../models/ReferralConfig':{findOneAndUpdate:async()=>({})},
        '../lib/pushNotifications':{notifySubscriptionPurchased:async()=>{},notifyCommissionEarned:async()=>{}}, '../lib/razorpay-subscription-sync':{createSubscriptionReconciler}};
    vm.runInNewContext(fs.readFileSync(require.resolve('../routes/razorpay.js'),'utf8'),{require:n=>{if(!(n in deps)) throw Error(n);return deps[n]},module:{exports:{}},console,process:{env:{RAZORPAY_KEY_ID:'unit-id',RAZORPAY_KEY_SECRET:secret,RAZORPAY_WEBHOOK_SECRET:'webhook-test'}},Buffer,fetch:fakeFetch,AbortSignal,Date,Set,Math,Number,String,Promise,encodeURIComponent});
    async function call(method,path,body,options={}) {
        const res={code:200,status(n){this.code=n;return this},json(data){this.body=data;return this}};
        await handlers[`${method} ${path}`]({body,userId:options.userId||'u1',user:{_id:options.userId||'u1'},headers:options.headers||{},rawBody:options.rawBody},res);
        return res;
    }
    return {call,sub,order,payment,secret,getCreates:()=>creates};
}
test('checkout rejects invalid signatures and mismatched user, then verifies captured order',async()=>{
    const f=setup();
    const body={razorpay_order_id:'order_1',razorpay_payment_id:'pay_1',razorpay_signature:'0'.repeat(64),orderId:'SUB1'};
    assert.equal((await f.call('post','/verify-payment',body)).code,400); assert.equal(f.sub.paymentStatus,'pending');
    body.razorpay_signature=crypto.createHmac('sha256',f.secret).update('order_1|pay_1').digest('hex');
    assert.equal((await f.call('post','/verify-payment',body,{userId:'other'})).code,409);
    const ok=await f.call('post','/verify-payment',body); assert.equal(ok.code,200); assert.equal(f.sub.paymentStatus,'completed');
});
test('authenticated webhook validates raw signature and activates only a captured bound order',async()=>{
    const f=setup(); const body={event:'payment.captured',payload:{payment:{entity:{order_id:'order_1'}}}}; const raw=Buffer.from(JSON.stringify(body));
    assert.equal((await f.call('post','/webhook',body,{rawBody:raw,headers:{'x-razorpay-signature':'0'.repeat(64)}})).code,400);
    const signature=crypto.createHmac('sha256','webhook-test').update(raw).digest('hex');
    const res=await f.call('post','/webhook',body,{rawBody:raw,headers:{'x-razorpay-signature':signature}});
    assert.equal(res.code,200); assert.equal(f.sub.paymentStatus,'completed');
});
test('webhook capture must match the subscription price before activating',async()=>{
    const f=setup(); f.order.amount=1;
    const body={event:'order.paid',payload:{order:{entity:{id:'order_1'}}}}; const raw=Buffer.from(JSON.stringify(body));
    const sig=crypto.createHmac('sha256','webhook-test').update(raw).digest('hex');
    const res=await f.call('post','/webhook',body,{rawBody:raw,headers:{'x-razorpay-signature':sig}});
    assert.equal(res.code,409); assert.equal(f.sub.paymentStatus,'pending');
});


test('concurrent checkout order creation binds only one chargeable order',async()=>{
    const f=setup({unbound:true});
    const body={amount:100,orderId:'SUB1'};
    const [a,b]=await Promise.all([f.call('post','/create-order',body),f.call('post','/create-order',body)]);
    assert.deepEqual([a.code,b.code].sort(),[200,409]);
    assert.equal(f.getCreates(),1); assert.equal(f.sub.razorpayOrderId,'order_1');
});
test('checkout rejects client price mismatch before contacting provider',async()=>{
    const f=setup({unbound:true}); const r=await f.call('post','/create-order',{amount:1,orderId:'SUB1'});
    assert.equal(r.code,400); assert.equal(f.getCreates(),0);
});
