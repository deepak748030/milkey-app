const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('payment edit allows selecting both period dates and explains that linked entries are unchanged', () => {
    const source = fs.readFileSync(path.join(__dirname, '../app/(tabs)/register.tsx'), 'utf8');
    const start = source.indexOf('{/* Editable Period Dates */}');
    const end = source.indexOf('{editingPayment.entriesAmount != null', start);
    assert.ok(start >= 0 && end > start);
    const period = source.slice(start, end);
    assert.match(period, /setShowEditStartDatePicker\(true\)/);
    assert.match(period, /setShowEditEndDatePicker\(true\)/);
    assert.doesNotMatch(period, /disabled=\{/);
    assert.match(period, /does not change saved entries or amounts/);
    assert.doesNotMatch(period, /Only the latest payment/);
    assert.match(source, /updateData\.periodStart = editPeriodStart/);
    assert.match(source, /updateData\.periodEnd = editPeriodEnd/);
});
