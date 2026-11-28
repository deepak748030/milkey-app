const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const [file, label, action] of [
    ['../components/purchase/tabs/PurchaseFarmerTab.tsx', 'Add Farmer', 'setShowAddCustomer(true)'],
    ['../app/(tabs)/selling.tsx', 'Add Customer', 'setShowMemberModal(true)'],
]) {
    test(`${label} empty-list button uses the primary green and retains its action`, () => {
        const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
        const buttonEnd = source.indexOf(`>${label}</Text>`);
        assert.notEqual(buttonEnd, -1);
        const buttonStart = source.lastIndexOf('<Pressable', buttonEnd);
        assert.notEqual(buttonStart, -1);
        const button = source.slice(buttonStart, buttonEnd);
        assert.ok(button.includes(action));
        assert.match(button, /backgroundColor:\s*colors\.primary/);
        assert.match(button, /shadowColor:\s*colors\.primary/);
        assert.doesNotMatch(button, /#2563EB/i);
    });
}
