// Shared OTP service for phone login.
//
// Goals:
//  - codes survive across serverless instances (stored in Mongo, hashed),
//  - a correct code never reports "expired" because of a cold start or a retry,
//  - resends and wrong guesses are throttled consistently for every instance.
const crypto = require('crypto');
const PhoneOtp = require('../models/PhoneOtp');

const PURPOSE = 'login';
// Purpose separates the app login OTP from the customer/farmer portal OTP so one
// flow can never consume the other's code.
const LOGIN_PURPOSE = 'login';
const PORTAL_PURPOSE = 'portal';

const clamp = (value, min, max, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(parsed)));
};

const config = () => ({
    ttlSeconds: clamp(process.env.OTP_TTL_MINUTES, 2, 30, 10) * 60,
    resendCooldownSeconds: clamp(process.env.OTP_RESEND_COOLDOWN_SECONDS, 10, 300, 30),
    maxSendsPerHour: clamp(process.env.OTP_MAX_SENDS_PER_HOUR, 1, 20, 5),
    maxAttempts: clamp(process.env.OTP_MAX_ATTEMPTS, 3, 10, 5),
    replayGraceSeconds: clamp(process.env.OTP_REPLAY_GRACE_SECONDS, 0, 900, 300),
});

const hashSecret = () => process.env.OTP_HASH_SECRET || process.env.JWT_SECRET || 'milkey-dev-otp';

const hashCode = (phone, code) =>
    crypto.createHmac('sha256', hashSecret()).update(`${phone}:${String(code).trim()}`).digest('hex');

const sameHash = (left, right) => {
    const a = Buffer.from(String(left));
    const b = Buffer.from(String(right));
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
};

/**
 * Checks the per-phone send throttle before an SMS is sent.
 * @returns {Promise<{ok: true} | {ok: false, code: string, retryAfterSeconds?: number}>}
 */
async function checkSendAllowed(phone, purpose = LOGIN_PURPOSE) {
    const { resendCooldownSeconds, maxSendsPerHour } = config();
    const now = Date.now();
    const doc = await PhoneOtp.findOne({ phone, purpose }).lean();
    if (!doc) return { ok: true };

    if (doc.lastSentAt) {
        const elapsed = (now - new Date(doc.lastSentAt).getTime()) / 1000;
        if (elapsed < resendCooldownSeconds) {
            return {
                ok: false,
                code: 'COOLDOWN',
                retryAfterSeconds: Math.max(1, Math.ceil(resendCooldownSeconds - elapsed)),
            };
        }
    }

    const windowStart = doc.windowStartedAt ? new Date(doc.windowStartedAt).getTime() : 0;
    if (now - windowStart < 60 * 60 * 1000 && Number(doc.sends || 0) >= maxSendsPerHour) {
        return { ok: false, code: 'RATE_LIMITED' };
    }
    return { ok: true };
}

/**
 * Stores a freshly generated code, replacing the previous one and resetting the
 * attempt counter. Safe to call from a different instance than the verifier.
 */
async function saveCode(phone, code, delivery = 'sms', purpose = LOGIN_PURPOSE) {
    const { ttlSeconds } = config();
    const now = new Date();
    const existing = await PhoneOtp.findOne({ phone, purpose }).lean();
    const sameWindow = existing?.windowStartedAt
        && now.getTime() - new Date(existing.windowStartedAt).getTime() < 60 * 60 * 1000;

    const update = {
        phone,
        purpose,
        codeHash: hashCode(phone, code),
        expiresAt: new Date(now.getTime() + ttlSeconds * 1000),
        attempts: 0,
        consumedAt: null,
        delivery,
        sends: sameWindow ? Number(existing?.sends || 0) + 1 : 1,
        windowStartedAt: sameWindow ? existing.windowStartedAt : now,
        lastSentAt: now,
    };

    try {
        await PhoneOtp.findOneAndUpdate(
            { phone, purpose },
            { $set: update },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
    } catch (error) {
        // Two first-time sends racing on the unique index: retry as an update.
        if (error && error.code === 11000) {
            await PhoneOtp.findOneAndUpdate({ phone, purpose }, { $set: update }, { new: true });
        } else {
            throw error;
        }
    }
    return { expiresInSeconds: ttlSeconds };
}

/**
 * Verifies a code.
 * Result codes: OK | NOT_FOUND | EXPIRED | ALREADY_USED | INVALID | TOO_MANY_ATTEMPTS
 * A repeated submit of an already accepted code inside the grace window returns
 * OK (replay: true) so double taps and slow networks never show a false error.
 */
async function verifyCode(phone, code, purpose = LOGIN_PURPOSE) {
    const { maxAttempts, replayGraceSeconds } = config();
    const doc = await PhoneOtp.findOne({ phone, purpose });
    if (!doc) return { ok: false, code: 'NOT_FOUND' };

    const matches = sameHash(hashCode(phone, code), doc.codeHash);

    if (doc.consumedAt) {
        const ageSeconds = (Date.now() - new Date(doc.consumedAt).getTime()) / 1000;
        if (matches && ageSeconds < replayGraceSeconds) return { ok: true, replay: true };
        return { ok: false, code: 'ALREADY_USED' };
    }

    if (Date.now() > new Date(doc.expiresAt).getTime()) {
        return { ok: false, code: 'EXPIRED' };
    }

    if (Number(doc.attempts || 0) >= maxAttempts) {
        return { ok: false, code: 'TOO_MANY_ATTEMPTS' };
    }

    if (matches) {
        doc.consumedAt = new Date();
        doc.attempts = 0;
        await doc.save();
        return { ok: true };
    }

    doc.attempts = Number(doc.attempts || 0) + 1;
    await doc.save();
    return {
        ok: false,
        code: 'INVALID',
        attemptsLeft: Math.max(0, maxAttempts - doc.attempts),
    };
}

module.exports = {
    PURPOSE,
    LOGIN_PURPOSE,
    PORTAL_PURPOSE,
    config,
    hashCode,
    checkSendAllowed,
    saveCode,
    verifyCode,
};
