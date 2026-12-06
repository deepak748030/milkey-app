const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

// Keep the route test free of auth and MongoDB: the middleware is replaced and
// the model is stubbed so the generated query object can be asserted directly.
const authPath = require.resolve('../middleware/auth');
const originalAuth = require.cache[authPath];
require.cache[authPath] = {
    id: authPath,
    filename: authPath,
    loaded: true,
    exports: (req, _res, next) => { req.userId = 'user-1'; next(); },
};

const Member = require('../models/Member');
const router = require('../routes/members');

const originalFind = Member.find;
const originalCount = Member.countDocuments;

const makeLean = () => {
    const lean = {
        skip: () => lean,
        limit: () => lean,
        then: (resolve, reject) => Promise.resolve([]).then(resolve, reject),
        catch: reject => Promise.resolve([]).catch(reject),
    };
    return lean;
};

let lastQuery = null;

const stubModel = () => {
    Member.find = query => {
        lastQuery = query;
        return { sort: () => ({ lean: makeLean }) };
    };
    Member.countDocuments = async () => 0;
};

const restore = () => {
    Member.find = originalFind;
    Member.countDocuments = originalCount;
    if (originalAuth) require.cache[authPath] = originalAuth;
    else delete require.cache[authPath];
};

const withServer = async (run) => {
    const app = express();
    app.use('/api/members', router);
    const server = app.listen(0);
    try {
        await new Promise(resolve => server.once('listening', resolve));
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
};

const namePattern = () => {
    const clause = (lastQuery.$or || []).find(part => part.name);
    return clause && clause.name.$regex;
};

test('search matches customers by name and mobile, not just the first page', async () => {
    stubModel();
    try {
        await withServer(async base => {
            const res = await fetch(`${base}/api/members?search=154`);
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.success, true);
            assert.ok(Array.isArray(body.response.data));
            assert.deepEqual((lastQuery.$or || []).map(part => Object.keys(part)[0]), ['name', 'mobile']);
            assert.equal(namePattern(), '154');
            assert.equal(lastQuery.$or[0].name.$options, 'i');
            // default: active customers only
            assert.equal(lastQuery.isActive, true);
        });
    } finally {
        restore();
    }
});

test('regex metacharacters in search are treated literally instead of failing', async () => {
    stubModel();
    try {
        await withServer(async base => {
            for (const value of ['(', '[', '*', '+', '?', '\\', '^$', '|', 'Gaurav (154)']) {
                const res = await fetch(`${base}/api/members?search=${encodeURIComponent(value)}`);
                assert.equal(res.status, 200, `search ${value} should not fail`);
                assert.doesNotThrow(() => new RegExp(namePattern()), `search ${value} should build a valid pattern`);
            }

            const named = await fetch(`${base}/api/members?search=${encodeURIComponent('Gaurav (154)')}`);
            assert.equal(named.status, 200);
            assert.match('Gaurav (154)', new RegExp(namePattern(), 'i'));
            assert.match('gaurav (154)', new RegExp(namePattern(), 'i'));
            assert.doesNotMatch('Gaurav 154', new RegExp(namePattern(), 'i'));
        });
    } finally {
        restore();
    }
});

test('existing filters and pagination keep working', async () => {
    stubModel();
    try {
        await withServer(async base => {
            let res = await fetch(`${base}/api/members?search=154&includeInactive=true`);
            assert.equal(res.status, 200);
            assert.equal(lastQuery.isActive, undefined);

            res = await fetch(`${base}/api/members?status=inactive`);
            assert.equal(res.status, 200);
            assert.equal(lastQuery.isActive, false);

            res = await fetch(`${base}/api/members?status=active`);
            assert.equal(res.status, 200);
            assert.deepEqual(lastQuery.isActive, { $ne: false });

            res = await fetch(`${base}/api/members?search=%20%20%20`);
            assert.equal(res.status, 200);
            assert.equal(lastQuery.$or, undefined);

            res = await fetch(`${base}/api/members?search=a&search=b`);
            assert.equal(res.status, 200);
            assert.equal(namePattern(), 'a');

            res = await fetch(`${base}/api/members?search=154&limit=10&page=2`);
            const body = await res.json();
            assert.equal(res.status, 200);
            assert.equal(body.response.page, 2);
            assert.ok(body.response.statusCounts);
        });
    } finally {
        restore();
    }
});
