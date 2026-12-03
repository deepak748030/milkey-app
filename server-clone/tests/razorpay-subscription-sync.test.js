const test = require('node:test');
const assert = require('node:assert/strict');
const { createSubscriptionReconciler } = require('../lib/razorpay-subscription-sync');

function fixture(overrides = {}) {
    const sub = { _id:'sub1', user:'user1', transactionId:'SUB123', amount:100, paymentStatus:'pending', isActive:false, razorpayOrderId:'order_1', razorpayOrderIds:['order_1'], ...overrides.sub };
    const order = { id:'order_1', receipt:'SUB123', status:'paid', currency:'INR', amount:10000, ...overrides.order };
    const payment = { id:'pay_1', order_id:'order_1', status:'captured', currency:'INR', amount:10000, amount_refunded:0, ...overrides.payment };
    let activations = 0;
    const chain = value => ({ populate: async () => value });
    const UserSubscription = {
        findOne(q) {
            if (q.user !== sub.user || (q.$or && !q.$or.some(x => Object.values(x).includes('order_1')))) return chain(null);
            return chain({...sub});
        },
        findOneAndUpdate(q, update) {
            if (!q.paymentStatus.$in.includes(sub.paymentStatus)) return chain(null);
            Object.assign(sub, update.$set); return chain({...sub});
        }
    };
    const reconcile = createSubscriptionReconciler({ UserSubscription, razorpayRequest: async endpoint => endpoint.endsWith('/payments') ? { items:[payment] } : order, onActivated:async()=>{activations++} });
    return { reconcile, sub, getActivations:()=>activations };
}
const request = { userId:'user1', razorpayOrderId:'order_1', paymentId:'pay_1', transactionId:'SUB123' };

test('captured matching payment activates exactly once across repeated callbacks', async()=>{
    const f=fixture(); const a=await f.reconcile(request); const b=await f.reconcile(request);
    assert.equal(a.status,'completed'); assert.equal(a.newlyActivated,true);
    assert.equal(b.status,'completed'); assert.equal(b.newlyActivated,false);
    assert.equal(f.getActivations(),1); assert.equal(f.sub.razorpayPaymentId,'pay_1');
});
for (const [label, opts] of [
    ['unpaid', {order:{status:'attempted'}}], ['authorized only', {payment:{status:'authorized'}}],
    ['different amount', {order:{amount:1}}], ['different receipt', {order:{receipt:'other'}}],
    ['different currency', {order:{currency:'USD'}}], ['wrong payment amount', {payment:{amount:1}}],
    ['refunded', {payment:{amount_refunded:100}}], ['wrong order payment', {payment:{order_id:'order_other'}}]
]) test(`${label} never activates`, async()=>{
    const f=fixture(opts); const r=await f.reconcile(request);
    assert.notEqual(r.status,'completed'); assert.equal(f.getActivations(),0); assert.equal(f.sub.paymentStatus,'pending');
});
test('order belonging to another user or with different internal receipt is rejected', async()=>{
    const f=fixture(); assert.equal((await f.reconcile({...request,userId:'other'})).status,'not_found');
    assert.equal((await f.reconcile({...request,transactionId:'wrong'})).status,'not_found'); assert.equal(f.getActivations(),0);
});
test('confirmed failed-status record can be recovered but a different payment cannot replay completed record', async()=>{
    const f=fixture({sub:{paymentStatus:'failed'}}); assert.equal((await f.reconcile(request)).status,'completed');
    assert.equal((await f.reconcile({...request,paymentId:'pay_other'})).status,'mismatch'); assert.equal(f.getActivations(),1);
});

test('completed record does not accept another previously bound order', async()=>{
    const f=fixture({sub:{paymentStatus:'completed', razorpayOrderId:'order_other', razorpayOrderIds:['order_1','order_other'], razorpayPaymentId:'pay_1'}});
    assert.equal((await f.reconcile(request)).status,'mismatch');
    assert.equal(f.getActivations(),0);
});
