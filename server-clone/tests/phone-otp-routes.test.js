const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const AUTH_SOURCE = fs.readFileSync(require.resolve('../routes/auth'), 'utf8');
const sms = require('../lib/ninzaSms');
const { createPhoneOtpService } = require('./helpers/memoryPhoneOtp');

const PHONE = '7489301982';

/**
 * Loads routes/auth.js with every external dependency stubbed, and returns only
 * the phone-OTP routes plus what they need to make assertions on.
 */
function loadAuthRouter({ user = null } = {}) {
    const { service: otpService, model } = createPhoneOtpService();
    const routes = new Map();
    const smsCalls = [];
    const router = {
        get(path, ...handlers) { routes.set(`GET ${path}`, handlers); return router; },
        post(path, ...handlers) { routes.set(`POST ${path}`, handlers); return router; },
        put(path, ...handlers) { routes.set(`PUT ${path}`, handlers); return router; },
        patch(path, ...handlers) { routes.set(`PATCH ${path}`, handlers); return router; },
        delete(path, ...handlers) { routes.set(`DELETE ${path}`, handlers); return router; },
        use() { return router; },
    };

    const userModel = {
        findOne: async () => user,
        findById: async () => user,
        find: () => ({ select: () => ({ lean: async () => [] }) }),
        countDocuments: async () => 0,
    };

    const deps = {
        crypto: require('crypto'),
        express: { Router: () => router, json: () => (req, res, next) => next(), urlencoded: () => (req, res, next) => next() },
        jsonwebtoken: { sign: () => 'test-token', verify: () => ({ id: 'user-1' }), decode: () => ({}) },
        nodemailer: { createTransport: () => ({ sendMail: async () => ({ accepted: [] }) }) },
        'firebase-admin': {
            apps: [{}],
            initializeApp() {},
            credential: { cert: () => ({}), applicationDefault: () => ({}) },
            auth: () => ({ verifyIdToken: async () => ({}) }),
        },
        '../models/User': userModel,
        '../models/Referral': { create: async () => ({}) },
        '../middleware/auth': (req, res, next) => next(),
        '../lib/pushNotifications': { notifyReferralSignup: async () => {} },
        '../lib/ninzaSms': {
            ...sms,
            sendNinzaOtp: async (mobile, code) => {
                smsCalls.push({ mobile, code });
                return { ok: true, status: 200, msg: 'sent' };
            },
        },
        '../lib/phoneOtp': otpService,
    };

    const module = { exports: {} };
    vm.runInNewContext(AUTH_SOURCE, {
        require: name => {
            if (!(name in deps)) throw new Error(`Unexpected require in auth.js: ${name}`);
            return deps[name];
        },
        module,
        exports: module.exports,
        process,
        console: { log() {}, warn() {}, error: (...args) => { if (process.env.DEBUG_OTP_TEST) console.error(...args); } },
        Buffer,
        setTimeout,
        clearTimeout,
    });

    const call = async (method, path, body) => {
        const handlers = routes.get(`${method} ${path}`);
        assert.ok(handlers, `route ${method} ${path} should be registered`);
        const handler = handlers[handlers.length - 1];
        const res = {
            statusCode: 200,
            body: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { this.body = payload; return this; },
        };
        await handler({ body }, res);
        return res;
    };

    return { call, model, smsCalls, otpService };
}

const ENV_KEYS = [
    'NINZASMS_API_KEY', 'NINZASMS_SENDER_ID', 'NINZASMS_ROUTE', 'ALLOW_TEST_OTP', 'TEST_OTP',
    'NODE_ENV', 'VERCEL_ENV', 'OTP_ALLOW_TEST_FALLBACK', 'OTP_RESEND_COOLDOWN_SECONDS',
    'OTP_MAX_ATTEMPTS', 'OTP_REPLAY_GRACE_SECONDS', 'OTP_FALLBACK_ON_SMS_ERROR',
];

async function withEnv(values, run) {
    const saved = {};
    ENV_KEYS.forEach(key => { saved[key] = process.env[key]; });
    ENV_KEYS.forEach(key => { delete process.env[key]; });
    Object.entries(values).forEach(([key, value]) => { process.env[key] = value; });
    try {
        return await run();
    } finally {
        ENV_KEYS.forEach(key => {
            if (saved[key] === undefined) delete process.env[key];
            else process.env[key] = saved[key];
        });
    }
}

const SMS_ENV = {
    NINZASMS_API_KEY: 'test-key',
    NINZASMS_SENDER_ID: 'MILKEY',
    NODE_ENV: 'production',
};

test('a real random OTP is sent over SMS and the response no longer leaks a code', () => withEnv(SMS_ENV, async () => {
    const { call, smsCalls } = loadAuthRouter();

    const res = await call('POST', '/send-phone-otp', { phone: PHONE });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(smsCalls.length, 1);
    assert.equal(smsCalls[0].mobile, PHONE);
    assert.match(smsCalls[0].code, /^\d{6}$/);
    assert.notEqual(smsCalls[0].code, '123456');
    assert.equal(res.body.response.delivery, 'sms');
    assert.equal(res.body.response.devOtp, undefined);
    assert.equal(typeof res.body.message, 'string');
}));

test('login verifies once, survives a retry, and never says "expired" for a correct code', () => withEnv(SMS_ENV, async () => {
    const { call, smsCalls } = loadAuthRouter();

    await call('POST', '/send-phone-otp', { phone: PHONE });
    const code = smsCalls[0].code;

    const wrong = await call('POST', '/phone-login', { phone: PHONE, otp: '000000' });
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.body.success, false);
    assert.match(wrong.body.message, /Invalid OTP/);

    const first = await call('POST', '/phone-login', { phone: PHONE, otp: code });
    assert.equal(first.statusCode, 200);
    assert.equal(first.body.success, true);
    assert.equal(first.body.code, 'USER_NOT_FOUND');
    assert.equal(first.body.response.needsRegistration, true);
    assert.equal(first.body.response.phone, PHONE);

    // The old flow errored here ("OTP expired") because the code was deleted before
    // the user lookup. A retry of the same code must still be accepted.
    const retry = await call('POST', '/phone-login', { phone: PHONE, otp: code });
    assert.equal(retry.statusCode, 200);
    assert.equal(retry.body.success, true);
    assert.equal(retry.body.code, 'USER_NOT_FOUND');

    // verify-phone-otp after a successful login must not fail either.
    const verifyAfter = await call('POST', '/verify-phone-otp', { phone: PHONE, otp: code });
    assert.equal(verifyAfter.statusCode, 200);
    assert.equal(verifyAfter.body.success, true);
    assert.equal(verifyAfter.body.response.verified, true);
}));

test('verify then login with the same code both succeed (was the 8-9 retry loop)', () => withEnv(SMS_ENV, async () => {
    const { call, smsCalls } = loadAuthRouter();
    await call('POST', '/send-phone-otp', { phone: PHONE });
    const code = smsCalls[0].code;

    const verified = await call('POST', '/verify-phone-otp', { phone: PHONE, otp: code });
    assert.equal(verified.statusCode, 200);

    const login = await call('POST', '/phone-login', { phone: PHONE, otp: code });
    assert.equal(login.statusCode, 200);
    assert.equal(login.body.success, true);
}));

test('existing user logs in with the real OTP and receives the usual token payload', () => withEnv(SMS_ENV, async () => {
    const user = {
        _id: 'user-1',
        name: 'Test User',
        email: 'test@example.com',
        phone: PHONE,
        avatar: '',
        address: '',
        role: 'customer',
        referralCode: 'ABC123',
        createdAt: new Date(),
        isBlocked: false,
        async save() {},
    };
    const { call, smsCalls } = loadAuthRouter({ user });

    await call('POST', '/send-phone-otp', { phone: PHONE });
    const res = await call('POST', '/phone-login', { phone: PHONE, otp: smsCalls[0].code });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.message, 'Login successful');
    assert.equal(typeof res.body.response.token, 'string');
    assert.equal(res.body.response.user.phone, PHONE);
}));

test('accepts +91 / spaced formats for send, verify and login', () => withEnv(SMS_ENV, async () => {
    const { call, smsCalls } = loadAuthRouter();

    const send = await call('POST', '/send-phone-otp', { phone: '+91 74893 01982' });
    assert.equal(send.statusCode, 200);
    assert.equal(smsCalls[0].mobile, PHONE);

    const login = await call('POST', '/phone-login', { phone: '+917489301982', otp: smsCalls[0].code });
    assert.equal(login.statusCode, 200);
}));

test('a resend inside the cooldown is refused with a retry hint instead of silently replacing the live OTP', () => withEnv({ ...SMS_ENV, OTP_RESEND_COOLDOWN_SECONDS: '30' }, async () => {
    const { call, smsCalls } = loadAuthRouter();

    await call('POST', '/send-phone-otp', { phone: PHONE });
    const second = await call('POST', '/send-phone-otp', { phone: PHONE });

    assert.equal(second.statusCode, 429);
    assert.equal(second.body.success, false);
    assert.equal(second.body.code, 'OTP_COOLDOWN');
    assert.ok(second.body.retryAfterSeconds > 0);
    assert.equal(smsCalls.length, 1);
}));

function loadFailingSmsRouter() {
    const { service: otpService, model } = createPhoneOtpService();
    const routes = new Map();
    const router = {
        get(path, ...h) { routes.set(`GET ${path}`, h); return router; },
        post(path, ...h) { routes.set(`POST ${path}`, h); return router; },
        put(path, ...h) { routes.set(`PUT ${path}`, h); return router; },
        patch(path, ...h) { routes.set(`PATCH ${path}`, h); return router; },
        delete(path, ...h) { routes.set(`DELETE ${path}`, h); return router; },
        use() { return router; },
    };
    const deps = {
        crypto: require('crypto'),
        express: { Router: () => router },
        jsonwebtoken: { sign: () => 't', verify: () => ({}) },
        nodemailer: { createTransport: () => ({ sendMail: async () => ({}) }) },
        'firebase-admin': { apps: [{}], initializeApp() {}, credential: { cert: () => ({}), applicationDefault: () => ({}) } },
        '../models/User': { findOne: async () => null },
        '../models/Referral': { create: async () => ({}) },
        '../middleware/auth': (req, res, next) => next(),
        '../lib/pushNotifications': { notifyReferralSignup: async () => {} },
        '../lib/ninzaSms': { ...sms, sendNinzaOtp: async () => ({ ok: false, status: 500, msg: 'provider down' }) },
        '../lib/phoneOtp': otpService,
    };
    const module = { exports: {} };
    vm.runInNewContext(AUTH_SOURCE, {
        require: name => {
            if (!(name in deps)) throw new Error(`Unexpected require in auth.js: ${name}`);
            return deps[name];
        },
        module,
        exports: module.exports,
        process,
        console: { log() {}, warn() {}, error: (...args) => { if (process.env.DEBUG_OTP_TEST) console.error(...args); } },
        Buffer,
        setTimeout,
        clearTimeout,
    });

    const send = async () => {
        const handler = routes.get('POST /send-phone-otp').at(-1);
        const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
        await handler({ body: { phone: PHONE } }, res);
        return res;
    };
    return { send, model };
}

test('SMS provider failure in production returns 502 and stores nothing', () => withEnv(SMS_ENV, async () => {
    const { send, model } = loadFailingSmsRouter();
    const res = await send();

    assert.equal(res.statusCode, 502);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, 'OTP_DELIVERY_FAILED');
    assert.match(res.body.message, /try again/i);
    assert.equal(model.store.size, 0);
}));

test('the emergency switch allows the test OTP when the provider fails', () => withEnv({ ...SMS_ENV, OTP_FALLBACK_ON_SMS_ERROR: 'true' }, async () => {
    const { send, model } = loadFailingSmsRouter();
    const res = await send();

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.response.delivery, 'test');
    assert.equal(res.body.response.devOtp, '123456');
    assert.equal(model.store.size, 1);
}));

test('without SMS credentials production refuses when the fallback is disabled', () => withEnv({ NODE_ENV: 'production', OTP_ALLOW_TEST_FALLBACK: 'false' }, async () => {
    const { call } = loadAuthRouter();
    const res = await call('POST', '/send-phone-otp', { phone: PHONE });
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.code, 'OTP_NOT_CONFIGURED');
    assert.equal(res.body.success, false);
}));

test('dev fallback keeps working without SMS credentials so existing builds are not locked out', () => withEnv({}, async () => {
    const { call } = loadAuthRouter();
    const res = await call('POST', '/send-phone-otp', { phone: PHONE });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.response.devOtp, '123456');

    const login = await call('POST', '/phone-login', { phone: PHONE, otp: '123456' });
    assert.equal(login.statusCode, 200);
    assert.equal(login.body.code, 'USER_NOT_FOUND');
}));

test('ALLOW_TEST_OTP=true keeps the master OTP for review builds', () => withEnv({ ...SMS_ENV, ALLOW_TEST_OTP: 'true' }, async () => {
    const { call, smsCalls } = loadAuthRouter();
    const res = await call('POST', '/send-phone-otp', { phone: PHONE });
    assert.equal(res.body.response.devOtp, '123456');
    assert.equal(smsCalls.length, 0);

    const verify = await call('POST', '/verify-phone-otp', { phone: PHONE, otp: '123456' });
    assert.equal(verify.statusCode, 200);
    assert.equal(verify.body.response.verified, true);
}));

test('login with no OTP sent yet still returns the familiar error shape', () => withEnv(SMS_ENV, async () => {
    const { call } = loadAuthRouter();
    const res = await call('POST', '/phone-login', { phone: PHONE, otp: '123456' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /expired|not found/i);
}));

test('missing or malformed phone numbers are rejected before any SMS is sent', () => withEnv(SMS_ENV, async () => {
    const { call, smsCalls } = loadAuthRouter();
    const missing = await call('POST', '/send-phone-otp', {});
    assert.equal(missing.statusCode, 400);
    const invalid = await call('POST', '/send-phone-otp', { phone: '12345' });
    assert.equal(invalid.statusCode, 400);
    assert.equal(smsCalls.length, 0);
}));
