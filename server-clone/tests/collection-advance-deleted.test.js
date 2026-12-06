const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const root = path.join(__dirname, '..');
const authPath = require.resolve('../middleware/auth');
const subscriptionPath = require.resolve('../middleware/subscription');
const originalAuth = require.cache[authPath];
const originalSubscription = require.cache[subscriptionPath];

require.cache[authPath] = {
    id: authPath,
    filename: authPath,
    loaded: true,
    exports: (req, _res, next) => { req.userId = 'user-1'; next(); },
};
require.cache[subscriptionPath] = {
    id: subscriptionPath,
    filename: subscriptionPath,
    loaded: true,
    exports: {
        requireSubscription: () => (_req, _res, next) => next(),
        requireAnySubscription: () => (_req, _res, next) => next(),
    },
};

const Farmer = require('../models/Farmer');
const Advance = require('../models/Advance');
const Payment = require('../models/Payment');
const MilkCollection = require('../models/MilkCollection');
const PurchaseFarmer = require('../models/PurchaseFarmer');

const originals = {
    farmerFindOne: Farmer.findOne,
    farmerFindById: Farmer.findById,
    advanceFind: Advance.find,
    advanceFindOne: Advance.findOne,
    paymentFindOne: Payment.findOne,
    milkAggregate: MilkCollection.aggregate,
    purchaseFarmerFindOne: PurchaseFarmer.findOne,
};

const restore = () => {
    Farmer.findOne = originals.farmerFindOne;
    Farmer.findById = originals.farmerFindById;
    Advance.find = originals.advanceFind;
    Advance.findOne = originals.advanceFindOne;
    Payment.findOne = originals.paymentFindOne;
    MilkCollection.aggregate = originals.milkAggregate;
    PurchaseFarmer.findOne = originals.purchaseFarmerFindOne;
};

// Auth/subscription stay stubbed for the whole file: routers are required lazily
// inside each test, so they must resolve the stubs every time.
test.after(() => {
    if (originalAuth) require.cache[authPath] = originalAuth; else delete require.cache[authPath];
    if (originalSubscription) require.cache[subscriptionPath] = originalSubscription; else delete require.cache[subscriptionPath];
});

const withServer = async (mountPath, router, run) => {
    const app = express();
    app.use(express.json());
    app.use(mountPath, router);
    const server = app.listen(0);
    try {
        await new Promise(resolve => server.once('listening', resolve));
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
};

test('payment summary ignores advances that were deleted from the advance ledger', async () => {
    const farmer = {
        _id: 'farmer-51', code: '51', name: 'Manoj kumar', mobile: '9000000051',
        currentBalance: 0, pendingAmount: 25, save: async () => {},
    };
    let advanceQuery = null;

    Farmer.findOne = async () => farmer;
    PurchaseFarmer.findOne = async () => null;
    Payment.findOne = () => ({
        sort: () => ({
            select: () => ({ lean: async () => null }),
        }),
    });
    MilkCollection.aggregate = async () => [];
    Advance.find = query => {
        advanceQuery = query;
        return { sort: async () => [] };
    };

    const router = require('../routes/payments');
    try {
        await withServer('/api/payments', router, async base => {
            const res = await fetch(`${base}/api/payments/farmer-summary/51`);
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.success, true);
            assert.equal(body.response.advances.count, 0);
            assert.equal(body.response.advances.totalPending, 0);
            assert.deepEqual(body.response.advances.items, []);
            assert.deepEqual(advanceQuery.isDeleted, { $ne: true }, 'soft-deleted advances must be excluded');
            assert.deepEqual(advanceQuery.status, { $in: ['pending', 'partial'] });
            assert.equal(body.response.netPayable, 0);
        });
    } finally {
        restore();
    }
});

test('deleting a partially settled advance releases only the outstanding amount', async () => {
    const saved = [];
    const advance = {
        _id: 'advance-1',
        farmer: 'farmer-51',
        amount: 100,
        settledAmount: 40,
        status: 'partial',
        isDeleted: false,
        deletedAt: null,
        save: async function () { saved.push({ isDeleted: this.isDeleted, deletedAt: this.deletedAt }); },
    };
    const farmer = {
        _id: 'farmer-51', pendingAmount: 80,
        save: async () => {},
    };

    // Mirrors the DB: a soft-deleted row is invisible to queries that filter isDeleted.
    // The settle route chains .populate(), so the fake query stays thenable.
    Advance.findOne = query => {
        const doc = query.isDeleted && advance.isDeleted ? null : advance;
        const result = Promise.resolve(doc);
        result.populate = () => Promise.resolve(doc);
        return result;
    };
    Farmer.findById = async () => farmer;

    const router = require('../routes/advances');
    try {
        await withServer('/api/advances', router, async base => {
            const first = await fetch(`${base}/api/advances/advance-1`, { method: 'DELETE' });
            assert.equal(first.status, 200);
            const body = await first.json();
            assert.equal(body.success, true);
            assert.equal(advance.isDeleted, true);
            assert.ok(advance.deletedAt instanceof Date);
            assert.equal(saved.length, 1);
            assert.equal(farmer.pendingAmount, 20, 'only the 60 still outstanding is released, not the whole 100');

            // The row is now soft-deleted; the route must not release it twice.
            const second = await fetch(`${base}/api/advances/advance-1`, { method: 'DELETE' });
            assert.equal(second.status, 404);
            assert.equal(farmer.pendingAmount, 20);

            // A deleted advance cannot be settled either.
            const settle = await fetch(`${base}/api/advances/advance-1/settle`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ settledAmount: 10 }),
            });
            assert.equal(settle.status, 404);
        });
    } finally {
        restore();
    }
});

test('every advance deduction query in the payments route excludes deleted rows', () => {
    const source = fs.readFileSync(path.join(root, 'routes/payments.js'), 'utf8');
    const calls = [...source.matchAll(/Advance\.find\(\{[\s\S]*?\}\)/g)].map(match => match[0]);
    assert.ok(calls.length >= 3, `expected the three deduction queries, found ${calls.length}`);
    for (const call of calls) {
        assert.match(call, /isDeleted:\s*\{\s*\$ne:\s*true\s*\}/, `missing isDeleted guard in:\n${call}`);
    }
});
