// Test helper: the real lib/phoneOtp service running against an in-memory model,
// so route tests can exercise the OTP flow without a database.
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');

const SOURCE = fs.readFileSync(require.resolve('../../lib/phoneOtp'), 'utf8');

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

function createPhoneOtpService() {
    const model = createModel();
    const module = { exports: {} };
    vm.runInNewContext(SOURCE, {
        require: name => (name === '../models/PhoneOtp' ? model : require(name)),
        module,
        exports: module.exports,
        process,
        console,
        Buffer,
        crypto,
    });
    return { service: module.exports, model };
}

module.exports = { createPhoneOtpService };
