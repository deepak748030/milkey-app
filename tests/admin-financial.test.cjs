const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const code = fs.readFileSync('src/lib/adminFinancial.ts', 'utf8')
const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const mod = { exports: {} }
vm.runInNewContext(js, { module: mod, exports: mod.exports, Number, Math })
const { formatSavedSellingAdvance, canEditSettlementEntry, canEditCollection, collectionRateBasis, selectSellingReportRows, summarizeSellingReport } = mod.exports

test('advance snapshots retain add/subtract and distinguish absent from zero', () => {
    assert.equal(formatSavedSellingAdvance({ advanceApplied: 600, advanceEffect: 'add' }), '+₹600.00')
    assert.equal(formatSavedSellingAdvance({ advanceApplied: 50, advanceEffect: 'subtract' }), '-₹50.00')
    assert.equal(formatSavedSellingAdvance({ advanceApplied: 50 }), '-₹50.00')
    assert.equal(formatSavedSellingAdvance({ advanceApplied: 0 }), '₹0.00')
    assert.equal(formatSavedSellingAdvance({}), 'Not recorded')
    assert.equal(formatSavedSellingAdvance({ advanceApplied: null }), 'Not recorded')
})
test('paid or unknown paid status is read-only and collection bonus snapshots are protected', () => {
    assert.equal(canEditSettlementEntry({ isPaid: false }), true)
    assert.equal(canEditSettlementEntry({ isPaid: true }), false)
    assert.equal(canEditSettlementEntry({}), false)
    assert.equal(canEditCollection({ isPaid: false, quantity: 2, rate: 50, amount: 100 }), true)
    assert.equal(canEditCollection({ isPaid: true, quantity: 2, rate: 50, amount: 100 }), false)
    assert.equal(canEditCollection({ isPaid: false, quantity: 2, rate: 50, amount: 105, bonusAmount: 5 }), false)
    assert.equal(canEditCollection({ isPaid: false, quantity: 2, rate: 50, amount: 105 }), false)
    assert.equal(canEditCollection({ isPaid: false }), false)
})
test('rate chart label follows farmer pricing basis', () => {
    assert.equal(collectionRateBasis('fat_snf'), 'Rate Chart')
    assert.equal(collectionRateBasis('rate'), 'Fixed Rate')
    assert.equal(collectionRateBasis('fat'), 'FAT')
    assert.equal(collectionRateBasis(), 'Not recorded')
})
test('owner-filtered selling report uses only that owner and recomputes summary', () => {
    const rows = [
        { owner: { _id: 'one' }, totalBalance: 100, unpaidAmount: 70, unpaidQuantity: 2 },
        { owner: 'one', totalBalance: -20, unpaidAmount: 0, unpaidQuantity: 0 },
        { owner: { _id: 'two' }, totalBalance: 500, unpaidAmount: 500, unpaidQuantity: 9 },
        { owner: null, totalBalance: 42, unpaidAmount: 1, unpaidQuantity: 1 },
    ]
    const own = selectSellingReportRows(rows, 'one')
    assert.equal(own.length, 2)
    const s = summarizeSellingReport(own)
    assert.equal(s.totalMembers, 2); assert.equal(s.netBalance, 80)
    assert.equal(s.totalReceivable, 100); assert.equal(s.totalPayable, 20)
    assert.equal(s.totalUnpaidAmount, 70); assert.equal(s.totalUnpaidQuantity, 2)
    assert.equal(selectSellingReportRows(rows, '').length, 4)
    assert.equal(selectSellingReportRows(rows, 'other').length, 0)
})
test('admin pages use guards and do not expose the unsafe payment deletion or paid tick switch', () => {
    const payments = fs.readFileSync('src/pages/SellingPaymentsPage.tsx', 'utf8')
    const collection = fs.readFileSync('src/pages/Purchase.tsx', 'utf8')
    const entries = fs.readFileSync('src/pages/SellingEntriesPage.tsx', 'utf8')
    assert.match(payments, /formatSavedSellingAdvance\(selectedPayment\)/)
    assert.doesNotMatch(payments, /deleteMemberPayment|handleDelete/)
    assert.match(collection, /!canEditCollection\(selectedCollection\)/)
    assert.match(collection, /!canEditCollection\(collection\)/)
    assert.match(entries, /!canEditSettlementEntry\(editingEntry\)/)
    assert.doesNotMatch(collection, /Mark as Paid/)
    assert.doesNotMatch(entries, /Mark as Paid/)
})
