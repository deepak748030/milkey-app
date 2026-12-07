const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');

const authPath = require.resolve('../middleware/auth');
const originalAuth = require.cache[authPath];
require.cache[authPath] = {
    id: authPath,
    filename: authPath,
    loaded: true,
    exports: (req, _res, next) => { req.userId = 'user-1'; next(); },
};

const SellingEntry = require('../models/SellingEntry');
const originalFind = SellingEntry.find;
const originalCount = SellingEntry.countDocuments;

// 50 full-day entries + 1 half entry = 51 entries, 50.40 L, ₹3598 — the shape of
// the reported customer card, where only the first page of 10 was being counted.
const allDocs = [
    ...Array.from({ length: 50 }, () => ({ amount: 70, morningQuantity: 0.5, eveningQuantity: 0.5 })),
    { amount: 98, morningQuantity: 0.4, eveningQuantity: 0 },
];
const pageDocs = allDocs.slice(0, 10);

let lastQuery = null;

const stubModel = () => {
    SellingEntry.find = query => {
        lastQuery = query;
        let summaryMode = false;
        const builder = {
            populate: () => builder,
            sort: () => builder,
            skip: () => builder,
            limit: () => builder,
            select: () => { summaryMode = true; return builder; },
            lean: async () => (summaryMode ? allDocs : pageDocs),
        };
        return builder;
    };
    SellingEntry.countDocuments = async () => allDocs.length;
};

const restore = () => {
    SellingEntry.find = originalFind;
    SellingEntry.countDocuments = originalCount;
};

const withServer = async run => {
    const app = express();
    app.use('/api/selling-entries', require('../routes/selling-entries'));
    const server = app.listen(0);
    try {
        await new Promise(resolve => server.once('listening', resolve));
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
};

test('entries summary reports the whole filtered set, not just the current page', async () => {
    stubModel();
    try {
        await withServer(async base => {
            const res = await fetch(`${base}/api/selling-entries?memberId=member-1&isPaid=false&summary=true&limit=10&page=1`);
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.success, true);
            assert.equal(body.response.data.length, 10, 'page stays small');
            assert.equal(body.response.total, allDocs.length);
            assert.equal(body.response.pages, Math.ceil(allDocs.length / 10));
            assert.deepEqual(body.response.summary, {
                count: 51,
                liters: 50.4,
                amount: 3598,
            });
            assert.equal(lastQuery.member, 'member-1');
            assert.equal(lastQuery.isPaid, false, 'summary must respect the unpaid filter');
        });
    } finally {
        restore();
    }
});

test('summary is omitted unless it is requested', async () => {
    stubModel();
    try {
        await withServer(async base => {
            const res = await fetch(`${base}/api/selling-entries?memberId=member-1&limit=10`);
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.response.summary, null);
        });
    } finally {
        restore();
    }
});
