const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const file = path.join(__dirname, '../components/purchase/priceBasis.ts');
const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(output, { module: mod, exports: mod.exports });

test('farmer list labels match the editor options', () => {
    const { priceBasisLabel, PRICE_BASIS_OPTIONS } = mod.exports;
    assert.equal(priceBasisLabel('rate'), 'Fix Rate');
    assert.equal(priceBasisLabel('fat_snf'), 'Rate Chart');
    assert.equal(priceBasisLabel('fat'), 'Fat Rate');
    for (const option of PRICE_BASIS_OPTIONS) assert.equal(priceBasisLabel(option.value), option.label);
    assert.equal(priceBasisLabel(null), '-');
    assert.equal(priceBasisLabel('other'), 'other');
});
test('farmer table and editor use the same price-basis definitions', () => {
    const table = fs.readFileSync(path.join(__dirname, '../components/purchase/tabs/PurchaseFarmerTab.tsx'), 'utf8');
    const editor = fs.readFileSync(path.join(__dirname, '../components/purchase/AddCustomerSheet.tsx'), 'utf8');
    assert.match(table, /priceBasisLabel\(item\.priceBasis\)/);
    assert.match(editor, /import \{ PRICE_BASIS_OPTIONS \} from '\.\/priceBasis'/);
    assert.match(editor, /PRICE_BASIS_OPTIONS\.map/);
});
