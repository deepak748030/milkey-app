const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync('src/lib/apiConfig.ts', 'utf8')
    .replace(/import\.meta\.env/g, 'testEnv');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
function apiBase(defined = '', env = {}) {
    const mod = { exports: {} };
    vm.runInNewContext(code, { module: mod, exports: mod.exports, __MILKEY_API_URL__: defined, testEnv: env });
    return mod.exports.API_BASE_URL;
}

test('admin defaults to the same clone backend as the app', () => {
    assert.equal(apiBase(), 'https://milkey-app-server-clone.vercel.app/api');
    assert.equal(apiBase('   '), 'https://milkey-app-server-clone.vercel.app/api');
});

test('configured URLs and same-origin proxy continue to override the default', () => {
    assert.equal(apiBase('https://example.com/'), 'https://example.com/api');
    assert.equal(apiBase('https://example.com/api///'), 'https://example.com/api');
    assert.equal(apiBase('/api'), '/api');
    assert.equal(apiBase('', { VITE_API_URL: 'https://admin.example.com' }), 'https://admin.example.com/api');
    assert.equal(apiBase('', { EXPO_PUBLIC_API_URL: 'https://shared.example.com/api' }), 'https://shared.example.com/api');
    assert.equal(apiBase('https://defined.example.com', { VITE_API_URL: 'https://admin.example.com' }), 'https://defined.example.com/api');
});
