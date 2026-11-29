const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Collection farmer form uses farmer labels for both adding and editing', () => {
    const source = fs.readFileSync(path.join(__dirname, '../components/purchase/AddCustomerSheet.tsx'), 'utf8');
    assert.match(source, /editingFarmer \? 'Edit Farmer' : 'Add Farmer'/);
    assert.match(source, />Farmer Details<\/Text>/);
    assert.match(source, /placeholder="Farmer name"/);
    assert.doesNotMatch(source, /(?:Edit Customer|Add Customer|Customer Details|Customer name)/);
});

test('farmer code requests the number keyboard without changing code handling', () => {
    const source = fs.readFileSync(path.join(__dirname, '../components/purchase/AddCustomerSheet.tsx'), 'utf8');
    const codeInput = source.match(/<TextInput[^>]*value=\{code\}[^>]*\/>/);
    assert.ok(codeInput);
    assert.match(codeInput[0], /keyboardType="number-pad"/);
    assert.match(codeInput[0], /inputMode="numeric"/);
    assert.match(codeInput[0], /onChangeText=\{setCode\}/);
});
