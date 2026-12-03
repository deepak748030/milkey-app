// Reconcile only an order bound to this user's pending subscription and
// independently confirmed as captured by Razorpay. Atomic transition prevents
// two callbacks from running the activation side effects twice.
function createSubscriptionReconciler({ UserSubscription, razorpayRequest, onActivated }) {
    return async function reconcile({ userId, razorpayOrderId, paymentId, transactionId }) {
        const subscription = await UserSubscription.findOne({
            user: userId,
            $or: [{ razorpayOrderId }, { razorpayOrderIds: razorpayOrderId }]
        }).populate('subscription');
        if (!subscription || (transactionId && subscription.transactionId !== transactionId)) {
            return { status: 'not_found' };
        }
        if (subscription.paymentStatus === 'completed') {
            if (subscription.razorpayOrderId !== razorpayOrderId || (paymentId && subscription.razorpayPaymentId !== paymentId)) return { status: 'mismatch' };
            return { status: 'completed', subscription, newlyActivated: false };
        }
        const order = await razorpayRequest(`/orders/${encodeURIComponent(razorpayOrderId)}`);
        if (order.error || order.id !== razorpayOrderId || order.receipt !== subscription.transactionId ||
            order.currency !== 'INR' || order.amount !== Math.round(subscription.amount * 100)) {
            return { status: 'mismatch' };
        }
        if (order.status !== 'paid') return { status: 'pending' };
        const payments = await razorpayRequest(`/orders/${encodeURIComponent(razorpayOrderId)}/payments`);
        if (payments.error || !Array.isArray(payments.items)) throw new Error('Unable to check Razorpay payments');
        const captured = payments.items.find(p => p.status === 'captured' && p.order_id === razorpayOrderId &&
            p.currency === 'INR' && p.amount === order.amount && !(p.amount_refunded > 0) && (!paymentId || p.id === paymentId));
        if (!captured) return { status: 'pending' };
        const updated = await UserSubscription.findOneAndUpdate({
            _id: subscription._id, user: userId, paymentStatus: { $in: ['pending', 'failed'] },
            $or: [{ razorpayOrderId }, { razorpayOrderIds: razorpayOrderId }]
        }, { $set: { paymentStatus: 'completed', isActive: true, razorpayPaymentId: captured.id, razorpayOrderId } }, { new: true }).populate('subscription');
        if (!updated) {
            const latest = await UserSubscription.findOne({ _id: subscription._id, user: userId }).populate('subscription');
            if (latest?.paymentStatus === 'completed' && latest.razorpayPaymentId === captured.id)
                return { status: 'completed', subscription: latest, newlyActivated: false };
            return { status: 'mismatch' };
        }
        // Subscription is already durable. Failures in notifications/commission
        // must never make the caller retry an otherwise successful payment.
        try { await onActivated(updated); } catch (error) { console.error('[Razorpay] post-activation error:', error); }
        return { status: 'completed', subscription: updated, newlyActivated: true };
    };
}
module.exports = { createSubscriptionReconciler };
