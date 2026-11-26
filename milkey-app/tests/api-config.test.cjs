const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.join(__dirname, '../lib/apiConfig.ts');
const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: {module: ts.ModuleKind.CommonJS, esModuleInterop: true},
}).outputText;
function config(env = {}, extra = {}) {
    const mod = {exports: {}};
    vm.runInNewContext(output, {
        module: mod, exports: mod.exports, process: {env},
        require(name) {
            if (name === 'expo-constants') return {expoConfig: {extra}};
            throw Error(`Unexpected module: ${name}`);
        },
    });
    return mod.exports;
}

test('app defaults to clone server and uses /api exactly once', () => {
    const {API_BASE_URL, SERVER_BASE_URL, getImageUrl} = config();
    assert.equal(API_BASE_URL, 'https://milkey-app-server-clone.vercel.app/api');
    assert.equal(SERVER_BASE_URL, 'https://milkey-app-server-clone.vercel.app');
    assert.equal(getImageUrl('/uploads/logo.png'), 'https://milkey-app-server-clone.vercel.app/uploads/logo.png');
    assert.equal(getImageUrl('https://images.example/logo.png'), 'https://images.example/logo.png');
});

test('explicit Expo URL retains priority and normalizes API suffix', () => {
    const result = config({EXPO_PUBLIC_API_URL: ' https://override.example/// '}, {apiBaseUrl: 'https://other.example/api'});
    assert.equal(result.API_BASE_URL, 'https://override.example/api');
    assert.equal(result.SERVER_BASE_URL, 'https://override.example');
    assert.equal(config({EXPO_PUBLIC_API_URL: 'https://override.example/api/'}).API_BASE_URL, 'https://override.example/api');
});

test('Expo extra config still works and invalid or empty overrides use the clone default', () => {
    assert.equal(config({}, {apiBaseUrl: 'https://extra.example'}).API_BASE_URL, 'https://extra.example/api');
    assert.equal(config({EXPO_PUBLIC_API_URL: '   '}).API_BASE_URL, 'https://milkey-app-server-clone.vercel.app/api');
    assert.equal(config({}, {apiBaseUrl: 42}).API_BASE_URL, 'https://milkey-app-server-clone.vercel.app/api');
});
