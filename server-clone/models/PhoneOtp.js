const mongoose = require('mongoose');

/**
 * Persisted login OTPs.
 *
 * The previous implementation kept codes in a process-local Map, which breaks on
 * serverless/multi-instance deployments: the send request and the verify request
 * can land on different instances, so a correct OTP looks "expired or not found"
 * and users end up retrying until they hit the right instance.
 *
 * One active document per (phone, purpose). Only a hash of the code is stored.
 */
const phoneOtpSchema = new mongoose.Schema({
    phone: {
        type: String,
        required: true,
        index: true,
    },
    purpose: {
        type: String,
        default: 'login',
    },
    codeHash: {
        type: String,
        required: true,
    },
    expiresAt: {
        type: Date,
        required: true,
    },
    attempts: {
        type: Number,
        default: 0,
    },
    // Set when the code is accepted; kept briefly so a retry of the same code
    // (double tap, flaky network) still succeeds instead of erroring out.
    consumedAt: {
        type: Date,
        default: null,
    },
    delivery: {
        type: String,
        enum: ['sms', 'whatsapp', 'test'],
        default: 'sms',
    },
    // Send throttling lives with the document so every instance sees it.
    sends: {
        type: Number,
        default: 0,
    },
    windowStartedAt: {
        type: Date,
        default: Date.now,
    },
    lastSentAt: {
        type: Date,
        default: null,
    },
}, { timestamps: true });

phoneOtpSchema.index({ phone: 1, purpose: 1 }, { unique: true });
// Expired rows are cleaned up an hour after they stop being usable.
phoneOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

module.exports = mongoose.model('PhoneOtp', phoneOtpSchema);
