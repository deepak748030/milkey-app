const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.join(__dirname, '../lib/portalPaymentHeading.ts');
const text = fs.readFileSync(file, 'utf8');
const js = ts.transpileModule(text, { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(js, { module: mod, exports: mod.exports });
const heading = mod.exports.portalPaymentHeading;
const format = date => date || '--';

test('selling history shows saved till date, independently of payment or creation date and start date', () => {
    const dates = { periodStart: '01/10/2026', periodEnd: '31/10/2026', date: '08/11/2026', createdAt: '09/11/2026' };
    assert.equal(heading(dates, true, format), 'Till: 31/10/2026');
    assert.equal(heading({ ...dates, periodStart: null }, true, format), 'Till: 31/10/2026');
    assert.equal(heading({ ...dates, periodEnd: null }, true, format), 'Till: --');
    assert.equal(heading({ ...dates, periodEnd: '' }, true, format), 'Till: --');
});
test('collection history retains its existing range and date fallback', () => {
    assert.equal(heading({ periodStart: '01/10', periodEnd: '31/10', date: '08/11' }, false, format), '01/10 - 31/10');
    assert.equal(heading({ periodEnd: '31/10', date: '08/11' }, false, format), '08/11');
    assert.equal(heading({}, false, format), '--');
});
test('both portal histories use the shared heading while retaining the created date', () => {
    for (const name of ['../app/portal.tsx', '../app/portal-settlement-payments.tsx']) {
        const sourceFile = path.join(__dirname, name);
        const source = fs.readFileSync(sourceFile, 'utf8');
        const result = ts.transpileModule(source, { fileName: sourceFile, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX } });
        assert.deepEqual((result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error), []);
        assert.match(source, /portalPaymentHeading\((?:item|row), selling, (?:dateText|settlementDate)\)/);
        assert.match(source, /Created: \{(?:dateText|settlementDate)\((?:item|row)\.createdAt \|\| (?:item|row)\.date\)\}/);
    }
});
