const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app.json').expo;
const eas = require('../eas.json');
const resolveConfig = require('../app.config.js');

test('Expo config keeps the manually chosen app version and Android version code', () => {
    assert.match(app.version, /^\d+\.\d+\.\d+$/);
    assert.ok(Number.isInteger(app.android.versionCode) && app.android.versionCode > 0);
    const config = resolveConfig({config:app});
    assert.equal(config.version, app.version);
    assert.equal(config.android.versionCode, app.android.versionCode);
});

test('EAS build profiles use local versions without automatically incrementing them', () => {
    assert.equal(eas.cli.appVersionSource, 'local');
    for (const [name, profile] of Object.entries(eas.build)) {
        for (const settings of [profile, profile.android, profile.ios].filter(Boolean)) {
            assert.ok(settings.autoIncrement === undefined || settings.autoIncrement === false,
                `${name} must not automatically increment the version`);
        }
    }
});
