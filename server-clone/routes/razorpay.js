const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const auth = require('../middleware/auth');
const UserSubscription = require('../models/UserSubscription');
const User = require('../models/User');
const Referral = require('../models/Referral');
const { notifySubscriptionPurchased, notifyCommissionEarned } = require('../lib/pushNotifications');
const { createSubscriptionReconciler } = require('../lib/razorpay-subscription-sync');

// Razorpay API configuration
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_S3OHPwaCk0J3XX';
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '7yeN4EHzKGdS4Zhibag3u1n4';
const RAZORPAY_API_URL = 'https://api.razorpay.com/v1';

// Helper function to make Razorpay API requests
const razorpayRequest = async (endpoint, method = 'GET', body = null) => {
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');

    const options = {
        method,
        signal: AbortSignal.timeout(12000),
        headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/json',
        },
    };

    if (body) {
        options.body = JSON.stringify(body);
    }

    const response = await fetch(`${RAZORPAY_API_URL}${endpoint}`, options);
    return response.json();
};

/**
 * Process referral commission after subscription activation
 */
async function processReferralCommission(userId, subscriptionAmount, subscriptionName) {
    try {
        const ReferralConfig = require('../models/ReferralConfig');
        const cfg = await ReferralConfig.findOneAndUpdate(
            {},
            { $setOnInsert: { defaultCommissionRate: 5 } },
            { new: true, upsert: true }
        );
        const defaultCommissionRate = typeof cfg?.defaultCommissionRate === 'number' ? cfg.defaultCommissionRate : 5;

        const buyer = await User.findById(userId);
        if (!buyer || !buyer.referredBy) {
            return null;
        }

        const referrerId = buyer.referredBy;

        let referral = await Referral.findOne({
            referrer: referrerId,
            referred: userId
        });

        if (!referral) {
            const referrer = await User.findById(referrerId).select('referralCode').lean();
            if (referrer) {
                referral = await Referral.create({
                    referrer: referrerId,
                    referred: userId,
                    code: referrer.referralCode,
                    status: 'active',
                    commissionRate: defaultCommissionRate,
                    totalEarnings: 0
                });
            }
        }

        if (referral) {
            const commissionRate = Number.isFinite(referral.commissionRate)
                ? referral.commissionRate
                : defaultCommissionRate;

            const commissionAmount = Number(
                ((subscriptionAmount * commissionRate) / 100).toFixed(2)
            );

            if (commissionAmount > 0) {
                await Promise.all([
                    Referral.findByIdAndUpdate(referral._id, {
                        $inc: { totalEarnings: commissionAmount },
                        $set: { status: 'active', commissionRate }
                    }),
                    User.findByIdAndUpdate(referrerId, {
                        $inc: {
                            referralEarnings: commissionAmount,
                            totalReferralEarnings: commissionAmount
                        }
                    })
                ]);

                const buyerData = await User.findById(userId).select('name').lean();
                notifyCommissionEarned(
                    referrerId.toString(),
                    commissionAmount,
                    buyerData?.name || 'A user'
                ).catch(err => console.error('Error sending commission notification:', err));

                console.log(`[Razorpay] Commission of ₹${commissionAmount} credited to referrer ${referrerId}`);
                return commissionAmount;
            }
        }
    } catch (refError) {
        console.error('Error processing referral commission:', refError);
    }
    return null;
}

const reconcileSubscription = createSubscriptionReconciler({
    UserSubscription, razorpayRequest,
    onActivated: async subscription => {
        const name = subscription.lockedSubscriptionName || subscription.subscription?.name || 'Subscription';
        try { await notifySubscriptionPurchased(String(subscription.user), name, subscription.endDate); }
        catch (error) { console.error('[Razorpay] notification failed:', error); }
        try {
            const user = await User.findById(subscription.user).lean();
            if (user) require('../lib/whatsappZyptos').sendPaymentStatusMessage({
                status: 'success', user, amount: subscription.amount, plan: name,
                transactionId: subscription.transactionId, eventId: String(subscription._id)
            }).catch(error => console.error('[Razorpay] WhatsApp failed:', error));
        } catch (error) { console.error('[Razorpay] WhatsApp setup failed:', error); }
        if (subscription.amount > 0) await processReferralCommission(subscription.user, subscription.amount, name);
    }
});

// Configure this endpoint and RAZORPAY_WEBHOOK_SECRET in Razorpay/Vercel.
// Verify the exact raw body before looking up any order; unknown orders can
// belong to product purchases and must not activate a subscription.
router.post('/webhook', async (req, res) => {
    try {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
        const signature = String(req.headers['x-razorpay-signature'] || '');
        if (!secret) return res.status(503).json({ success: false, message: 'Webhook is not configured' });
        if (!req.rawBody || !/^[a-f0-9]{64}$/i.test(signature)) return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
        const expected = crypto.createHmac('sha256', secret).update(req.rawBody).digest();
        if (!crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
        if (!['payment.captured', 'order.paid'].includes(req.body?.event)) return res.json({ success: true });
        const orderId = req.body?.payload?.payment?.entity?.order_id || req.body?.payload?.order?.entity?.id;
        if (!orderId) return res.status(400).json({ success: false, message: 'Missing order ID' });
        const linked = await UserSubscription.findOne({ $or: [{ razorpayOrderId: orderId }, { razorpayOrderIds: orderId }] }).lean();
        if (!linked) return res.json({ success: true });
        const result = await reconcileSubscription({ userId: linked.user, razorpayOrderId: orderId, transactionId: linked.transactionId });
        if (result.status === 'pending') return res.status(503).json({ success: false, message: 'Payment not yet confirmed' });
        if (result.status !== 'completed') return res.status(409).json({ success: false, message: 'Payment details did not match' });
        return res.json({ success: true });
    } catch (error) {
        console.error('[Razorpay] webhook error:', error);
        return res.status(503).json({ success: false, message: 'Webhook processing failed' });
    }
});

// POST /api/razorpay/create-order - Create Razorpay order
router.post('/create-order', auth, async (req, res) => {
    try {
        const { amount, orderId, description, customerName, customerEmail, customerPhone } = req.body;

        if (!amount || !orderId) {
            return res.status(400).json({
                success: false,
                message: 'Amount and order ID are required'
            });
        }

        const pending = await UserSubscription.findOne({ user: req.userId, transactionId: orderId, paymentStatus: 'pending' });
        if (!pending || !Number.isFinite(pending.amount) || pending.amount <= 0) {
            return res.status(404).json({ success: false, message: 'Pending subscription not found' });
        }
        if (Math.round(Number(amount) * 100) !== Math.round(pending.amount * 100)) {
            return res.status(400).json({ success: false, message: 'Amount does not match the subscription' });
        }
        // Retry checkout against the same order rather than creating another
        // chargeable order for the same subscription.
        if (pending.razorpayOrderId) {
            const existing = await razorpayRequest(`/orders/${encodeURIComponent(pending.razorpayOrderId)}`);
            if (existing.error || existing.receipt !== orderId || existing.currency !== 'INR' || existing.amount !== Math.round(pending.amount * 100))
                return res.status(503).json({ success: false, message: 'Unable to check existing payment order. Do not pay again; contact support.' });
            if (existing.status === 'paid') {
                await reconcileSubscription({ userId: req.userId, razorpayOrderId: pending.razorpayOrderId, transactionId: orderId });
                return res.status(409).json({ success: false, message: 'This order is already paid. Reopen the app to refresh your subscription.' });
            }
            if (!['created', 'attempted'].includes(existing.status)) return res.status(409).json({ success: false, message: 'Cannot retry this payment order. Contact support.' });
            return res.json({ success: true, response: { razorpayOrderId: existing.id, amount: existing.amount, currency: existing.currency, receipt: existing.receipt, keyId: RAZORPAY_KEY_ID, orderId } });
        }

        // Serialize order creation per pending subscription. A timed-out request
        // may leave an uncharged provider order, but never returns it to checkout.
        const lock = crypto.randomUUID();
        const acquired = await UserSubscription.findOneAndUpdate({
            _id: pending._id, user: req.userId, paymentStatus: 'pending',
            $and: [
                { $or: [{ razorpayOrderId: '' }, { razorpayOrderId: { $exists: false } }] },
                { $or: [{ razorpayCreateLockAt: null }, { razorpayCreateLockAt: { $lt: new Date(Date.now() - 60000) } }] }
            ]
        }, { $set: { razorpayCreateLock: lock, razorpayCreateLockAt: new Date() } }, { new: true });
        if (!acquired) return res.status(409).json({ success: false, message: 'Payment order is being prepared. Please retry shortly.' });
        try {
            // Create order with Razorpay
            const orderData = await razorpayRequest('/orders', 'POST', {
                amount: Math.round(pending.amount * 100), // Use the server-locked price
                currency: 'INR',
                receipt: orderId,
                notes: {
                    description: description || 'Subscription Payment',
                    customer_name: customerName || '',
                    customer_email: customerEmail || '',
                    customer_phone: customerPhone || '',
                    internal_order_id: orderId,
                }
            });

            if (orderData.error) {
                console.error('Razorpay order creation error:', orderData.error);
                return res.status(400).json({
                    success: false,
                    message: orderData.error.description || 'Failed to create payment order'
                });
            }

            if (!orderData.id || orderData.receipt !== orderId || orderData.amount !== Math.round(pending.amount * 100) || orderData.currency !== 'INR') {
                return res.status(502).json({ success: false, message: 'Invalid payment order response' });
            }
            const bound = await UserSubscription.findOneAndUpdate(
                { _id: pending._id, user: req.userId, paymentStatus: 'pending', razorpayCreateLock: lock },
                { $set: { paymentProvider: 'razorpay', razorpayOrderId: orderData.id }, $addToSet: { razorpayOrderIds: orderData.id }, $unset: { razorpayCreateLock: 1, razorpayCreateLockAt: 1 } },
                { new: true }
            );
            if (!bound) return res.status(409).json({ success: false, message: 'Subscription is no longer pending' });
            res.json({
                success: true,
                response: {
                    razorpayOrderId: orderData.id,
                    amount: orderData.amount,
                    currency: orderData.currency,
                    receipt: orderData.receipt,
                    keyId: RAZORPAY_KEY_ID,
                    orderId: orderId,
                }
            });
        } finally {
            try { await UserSubscription.updateOne({ _id: pending._id, razorpayCreateLock: lock }, { $unset: { razorpayCreateLock: 1, razorpayCreateLockAt: 1 } }); }
            catch (error) { console.error('[Razorpay] order lock cleanup failed:', error.message); }
        }
    } catch (error) {
        console.error('Razorpay create order error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create payment order'
        });
    }
});

// Verify the checkout signature, then independently confirm captured payment,
// order binding, receipt and locked price with Razorpay before activation.
router.post('/verify-payment', auth, async (req, res) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body;
        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !orderId)
            return res.status(400).json({ success: false, message: 'Payment verification data is required' });
        const expected = crypto.createHmac('sha256', RAZORPAY_KEY_SECRET).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
        const signature = String(razorpay_signature);
        if (!/^[a-f0-9]{64}$/i.test(signature) || !crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex')))
            return res.status(400).json({ success: false, message: 'Payment verification failed' });
        const result = await reconcileSubscription({ userId: req.userId, razorpayOrderId: razorpay_order_id, paymentId: razorpay_payment_id, transactionId: orderId });
        if (result.status !== 'completed') return res.status(409).json({ success: false, message: 'Payment is not yet confirmed. Do not pay again; reopen the app or contact support.' });
        return res.json({ success: true, message: 'Payment verified and subscription activated', subscription: result.subscription });
    } catch (error) {
        console.error('Razorpay verify payment error:', error);
        return res.status(503).json({ success: false, message: 'Unable to confirm payment. Do not pay again; reopen the app or contact support.' });
    }
});

// Recover captured payments after checkout/network interruption. Never assume
// that a paid order belongs to a user unless it is bound to their subscription.
router.get('/sync-pending', auth, async (req, res) => {
    try {
        const pending = await UserSubscription.find({ user: req.userId, paymentStatus: { $in: ['pending', 'failed'] }, paymentProvider: 'razorpay' }).sort({ createdAt: -1 }).limit(50).lean();
        const synced = [];
        for (const item of pending) {
            const ids = [...new Set([...(item.razorpayOrderIds || []), item.razorpayOrderId].filter(Boolean))];
            for (const orderId of ids) {
                try {
                    const result = await reconcileSubscription({ userId: req.userId, razorpayOrderId: orderId, transactionId: item.transactionId });
                    if (result.status === 'completed') { synced.push({ id: item._id, status: 'activated' }); break; }
                } catch (error) { console.error('[Razorpay] pending sync failed:', error.message); }
            }
        }
        return res.json({ success: true, response: { synced } });
    } catch (error) {
        console.error('[Razorpay] pending sync error:', error);
        return res.status(503).json({ success: false, message: 'Could not check pending payments' });
    }
});

// POST /api/razorpay/payment-status - Check payment status by payment ID
router.post('/payment-status', auth, async (req, res) => {
    try {
        const { paymentId } = req.body;

        if (!paymentId) {
            return res.status(400).json({
                success: false,
                message: 'Payment ID is required'
            });
        }

        const paymentData = await razorpayRequest(`/payments/${paymentId}`);

        if (paymentData.error) {
            return res.status(404).json({
                success: false,
                message: paymentData.error.description || 'Payment not found'
            });
        }

        res.json({
            success: true,
            response: {
                paymentId: paymentData.id,
                orderId: paymentData.order_id,
                amount: paymentData.amount / 100, // Convert back to rupees
                currency: paymentData.currency,
                status: paymentData.status,
                method: paymentData.method,
                email: paymentData.email,
                contact: paymentData.contact,
                createdAt: paymentData.created_at,
            }
        });
    } catch (error) {
        console.error('Razorpay payment status error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to check payment status'
        });
    }
});

// Status checks use the same verified, owner-bound reconciliation as checkout.
router.post('/check-order-status', auth, async (req, res) => {
    try {
        const { razorpayOrderId } = req.body;
        if (!razorpayOrderId) return res.status(400).json({ success: false, message: 'Razorpay order ID is required' });
        const result = await reconcileSubscription({ userId: req.userId, razorpayOrderId });
        if (result.status === 'not_found' || result.status === 'mismatch') return res.status(404).json({ success: false, message: 'Payment order not found or not matched' });
        return res.json({ success: true, status: result.status === 'completed' ? 'paid' : 'pending', paymentId: result.subscription?.razorpayPaymentId, orderId: razorpayOrderId });
    } catch (error) {
        console.error('[Razorpay] check order status error:', error);
        return res.status(503).json({ success: false, message: 'Unable to check payment status' });
    }
});

// POST /api/razorpay/refund - Initiate refund
router.post('/refund', auth, async (req, res) => {
    try {
        const { paymentId, amount, reason } = req.body;

        if (!paymentId) {
            return res.status(400).json({
                success: false,
                message: 'Payment ID is required'
            });
        }

        const refundData = await razorpayRequest(`/payments/${paymentId}/refund`, 'POST', {
            amount: amount ? Math.round(amount * 100) : undefined, // Optional: partial refund
            notes: {
                reason: reason || 'Customer request'
            }
        });

        if (refundData.error) {
            return res.status(400).json({
                success: false,
                message: refundData.error.description || 'Refund failed'
            });
        }

        res.json({
            success: true,
            response: {
                refundId: refundData.id,
                paymentId: refundData.payment_id,
                amount: refundData.amount / 100,
                status: refundData.status,
                createdAt: refundData.created_at,
            }
        });
    } catch (error) {
        console.error('Razorpay refund error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to process refund'
        });
    }
});

// POST /api/razorpay/create-order-payment - Create Razorpay order for product orders (not subscriptions)
router.post('/create-order-payment', auth, async (req, res) => {
    try {
        const { amount, orderId, description, customerName, customerEmail, customerPhone } = req.body;

        if (!amount || !orderId) {
            return res.status(400).json({
                success: false,
                message: 'Amount and order ID are required'
            });
        }

        // Create order with Razorpay
        const orderData = await razorpayRequest('/orders', 'POST', {
            amount: Math.round(amount * 100), // Convert to paise
            currency: 'INR',
            receipt: orderId,
            notes: {
                description: description || 'Product Order',
                customer_name: customerName || '',
                customer_email: customerEmail || '',
                customer_phone: customerPhone || '',
                internal_order_id: orderId,
                order_type: 'product' // Mark as product order
            }
        });

        if (orderData.error) {
            console.error('Razorpay order creation error:', orderData.error);
            return res.status(400).json({
                success: false,
                message: orderData.error.description || 'Failed to create payment order'
            });
        }

        res.json({
            success: true,
            response: {
                razorpayOrderId: orderData.id,
                amount: orderData.amount,
                currency: orderData.currency,
                receipt: orderData.receipt,
                keyId: RAZORPAY_KEY_ID,
                orderId: orderId,
            }
        });
    } catch (error) {
        console.error('Razorpay create order payment error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create payment order'
        });
    }
});

// POST /api/razorpay/verify-order-payment - Verify Razorpay payment for product orders
router.post('/verify-order-payment', auth, async (req, res) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body;
        const userId = req.user._id;

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return res.status(400).json({
                success: false,
                message: 'Payment verification data is required'
            });
        }

        // Verify signature
        const body = razorpay_order_id + '|' + razorpay_payment_id;
        const expectedSignature = crypto
            .createHmac('sha256', RAZORPAY_KEY_SECRET)
            .update(body)
            .digest('hex');

        if (expectedSignature !== razorpay_signature) {
            console.error('Razorpay signature verification failed for order payment');
            return res.status(400).json({
                success: false,
                message: 'Payment verification failed - invalid signature'
            });
        }

        // Signature verified - return success
        // The order will be created after this verification succeeds
        console.log(`[Razorpay] Order payment verified for orderId: ${orderId}, user: ${userId}`);

        return res.json({
            success: true,
            message: 'Payment verified successfully',
            paymentId: razorpay_payment_id,
            razorpayOrderId: razorpay_order_id
        });
    } catch (error) {
        console.error('Razorpay verify order payment error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to verify payment'
        });
    }
});

module.exports = router;
