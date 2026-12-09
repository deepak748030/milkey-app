const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(require.resolve('../lib/phoneOtp'), 'utf8');

/** Minimal in-memory stand-in for the Mongoose model. */
function createModel() {
    const store = new Map();
    const keyOf = filter => `${filter.phone}:${filter.purpose || 'login'}`;
    const plain = doc => Object.fromEntries(Object.entries(doc).filter(([, value]) => typeof value !== 'function'));

    return {
        store,
        findOne(filter) {
            const k = keyOf(filter);
            const build = () => {
                const row = store.get(k);
                if (!row) return null;
                const doc = { ...row };
                doc.save = async () => { store.set(k, plain(doc)); };
                return doc;
            };
            return {
                lean: async () => { const doc = build(); return doc ? plain(doc) : null; },
                then: (resolve, reject) => Promise.resolve(build()).then(resolve, reject),
                catch: reject => Promise.resolve(build()).catch(reject),
            };
        },
        async findOneAndUpdate(filter, update, options = {}) {
            const k = keyOf(filter);
            const existing = store.get(k);
            if (!existing && !options.upsert) return null;
            const next = { ...(existing || {}), ...(update.$set || {}) };
            store.set(k, next);
            return { ...next };
        },
        async deleteOne(filter) {
            store.delete(keyOf(filter));
            return { deletedCount: 1 };
        },
    };
}

function loadService(model) {
    const module = { exports: {} };
    vm.runInNewContext(SOURCE, {
        require: name => {
            if (name === '../models/PhoneOtp') return model;
            return require(name);
        },
        module,
        exports: module.exports,
        process,
        console,
        Date,
        Math,
        Number,
        String,
        Object,
        Buffer,
        crypto: require('crypto'),
    });
    return module.exports;
}

const ENV_KEYS = [
    'OTP_TTL_MINUTES', 'OTP_RESEND_COOLDOWN_SECONDS', 'OTP_MAX_SENDS_PER_HOUR',
    'OTP_MAX_ATTEMPTS', 'OTP_REPLAY_GRACE_SECONDS', 'OTP_HASH_SECRET',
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

const PHONE = '7489301982';

test('a correct OTP verifies once and stays usable during the replay grace window', () => withEnv({}, async () => {
    const model = createModel();
    const otp = loadService(model);

    await otp.saveCode(PHONE, '123456', 'sms');
    const first = await otp.verifyCode(PHONE, '123456');
    assert.equal(first.ok, true);
    assert.equal(first.replay, undefined);

    // Second submit of the same code (double tap / retried login) must not fail.
    const second = await otp.verifyCode(PHONE, '123456');
    assert.equal(second.ok, true);
    assert.equal(second.replay, true);
}));

test('verified state survives a fresh service instance (no process-local cache)', () => withEnv({}, async () => {
    const model = createModel();
    const instanceA = loadService(model);
    await instanceA.saveCode(PHONE, '654321', 'sms');

    const instanceB = loadService(model); // simulates another serverless instance
    const result = await instanceB.verifyCode(PHONE, '654321');
    assert.equal(result.ok, true);
}));

test('replay grace window expires and the code is rejected afterwards', () => withEnv({ OTP_REPLAY_GRACE_SECONDS: '0' }, async () => {
    const model = createModel();
    const otp = loadService(model);
    await otp.saveCode(PHONE, '111111', 'sms');
    assert.equal((await otp.verifyCode(PHONE, '111111')).ok, true);
    const again = await otp.verifyCode(PHONE, '111111');
    assert.equal(again.ok, false);
    assert.equal(again.code, 'ALREADY_USED');
}));

test('wrong codes count down attempts and then lock the code', () => withEnv({ OTP_MAX_ATTEMPTS: '3' }, async () => {
    const model = createModel();
    const otp = loadService(model);
    await otp.saveCode(PHONE, '222222', 'sms');

    const first = await otp.verifyCode(PHONE, '000000');
    assert.equal(first.code, 'INVALID');
    assert.equal(first.attemptsLeft, 2);

    assert.equal((await otp.verifyCode(PHONE, '000001')).attemptsLeft, 1);
    assert.equal((await otp.verifyCode(PHONE, '000002')).attemptsLeft, 0);

    // Even the correct code is refused once the attempt budget is gone.
    const locked = await otp.verifyCode(PHONE, '222222');
    assert.equal(locked.ok, false);
    assert.equal(locked.code, 'TOO_MANY_ATTEMPTS');
}));

test('a new code resets the attempt counter and invalidates the previous code', () => withEnv({ OTP_MAX_ATTEMPTS: '3' }, async () => {
    const model = createModel();
    const otp = loadService(model);
    await otp.saveCode(PHONE, '333333', 'sms');
    await otp.verifyCode(PHONE, '000000');
    await otp.verifyCode(PHONE, '000001');

    await otp.saveCode(PHONE, '444444', 'sms');
    assert.equal((await otp.verifyCode(PHONE, '333333')).code, 'INVALID');
    assert.equal((await otp.verifyCode(PHONE, '444444')).ok, true);
}));

test('codes expire after the configured TTL', () => withEnv({ OTP_TTL_MINUTES: '2', OTP_REPLAY_GRACE_SECONDS: '0' }, async () => {
    const model = createModel();
    const otp = loadService(model);
    await otp.saveCode(PHONE, '555555', 'sms');

    const stored = model.store.get(`${PHONE}:login`);
    stored.expiresAt = new Date(Date.now() - 1000);

    const result = await otp.verifyCode(PHONE, '555555');
    assert.equal(result.ok, false);
    assert.equal(result.code, 'EXPIRED');
}));

test('resend cooldown blocks a second send but allows it once the window passes', () => withEnv({ OTP_RESEND_COOLDOWN_SECONDS: '30' }, async () => {
    const model = createModel();
    const otp = loadService(model);

    assert.equal((await otp.checkSendAllowed(PHONE)).ok, true);
    await otp.saveCode(PHONE, '666666', 'sms');

    const blocked = await otp.checkSendAllowed(PHONE);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'COOLDOWN');
    assert.ok(blocked.retryAfterSeconds > 0 && blocked.retryAfterSeconds <= 30);

    const stored = model.store.get(`${PHONE}:login`);
    stored.lastSentAt = new Date(Date.now() - 31 * 1000);
    assert.equal((await otp.checkSendAllowed(PHONE)).ok, true);
}));

test('hourly send cap is enforced and resets after the window', () => withEnv({ OTP_MAX_SENDS_PER_HOUR: '2', OTP_RESEND_COOLDOWN_SECONDS: '10' }, async () => {
    const model = createModel();
    const otp = loadService(model);

    await otp.saveCode(PHONE, '777777', 'sms');
    await otp.saveCode(PHONE, '888888', 'sms');

    // Past the resend cooldown, so the hourly cap is what blocks the next send.
    model.store.get(`${PHONE}:login`).lastSentAt = new Date(Date.now() - 11 * 1000);
    const capped = await otp.checkSendAllowed(PHONE);
    assert.equal(capped.ok, false);
    assert.equal(capped.code, 'RATE_LIMITED');

    const stored = model.store.get(`${PHONE}:login`);
    stored.windowStartedAt = new Date(Date.now() - 61 * 60 * 1000);
    stored.lastSentAt = new Date(Date.now() - 61 * 60 * 1000);
    assert.equal((await otp.checkSendAllowed(PHONE)).ok, true);

    await otp.saveCode(PHONE, '999999', 'sms');
    assert.equal(model.store.get(`${PHONE}:login`).sends, 1);
}));

test('only a hash of the code is stored', () => withEnv({}, async () => {
    const model = createModel();
    const otp = loadService(model);
    await otp.saveCode(PHONE, '121212', 'sms');
    const stored = model.store.get(`${PHONE}:login`);
    assert.ok(stored.codeHash && stored.codeHash !== '121212');
    assert.equal(stored.codeHash, otp.hashCode(PHONE, '121212'));
    assert.notEqual(otp.hashCode(PHONE, '121212'), otp.hashCode('9999999999', '121212'));
}));

test('digits with spaces are hashed the same as the bare code', () => withEnv({}, async () => {
    const model = createModel();
    const otp = loadService(model);
    await otp.saveCode(PHONE, '131313', 'sms');
    assert.equal((await otp.verifyCode(PHONE, ' 131313 ')).ok, true);
}));
