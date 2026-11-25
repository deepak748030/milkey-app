const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.join(__dirname, '../components/collection/CollectionEntriesTable.tsx');
const source = fs.readFileSync(file, 'utf8');
const compiled = ts.transpileModule(source, {fileName:file, reportDiagnostics:true, compilerOptions:{module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.React, esModuleInterop:true}});
assert.deepEqual(compiled.diagnostics, []);
const createElement = (type, props, ...children) => ({type, props:props || {}, children:children.flat(Infinity).filter(x => x != null && x !== false)});
const mod = {exports:{}};
const mocks = {
    react:{createElement},
    'react-native':{View:'View', Text:'Text', ScrollView:'ScrollView', StyleSheet:{create:x=>x}},
    'lucide-react-native':{MoreVertical:'MoreVertical'},
    '@/components/ui/HapticPressable':{Pressable:'Pressable'},
};
vm.runInNewContext(compiled.outputText, {module:mod,exports:mod.exports,require:name=>{if (!mocks[name]) throw Error(name); return mocks[name];}});
const {CollectionEntriesTable} = mod.exports;
const colors = {card:'white',border:'grey',primary:'green',foreground:'black',mutedForeground:'grey'};
const sample = (id, shift, qty, amount) => ({id,date:'25/11/2026',shift,qty,fat:'0.0',snf:'0.0',rate:'₹50.00',bonus:'₹25.00',amount});
const flattenStyle = style => Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean).map(flattenStyle)) : (style || {});

test('header and all rows keep identical fixed column boundaries and full values', () => {
    const rows = [sample('1','Morning','4.27','₹213.50'), sample('2','Evening','10.80','₹9999999.99')];
    let pressed = false;
    rows[0].onAction = () => { pressed = true; };
    const scroll = CollectionEntriesTable({rows,colors,showActions:true});
    assert.equal(scroll.type, 'ScrollView');
    assert.equal(scroll.props.horizontal, true);
    const table = scroll.children[0], header = table.children[0], renderedRows = table.children.slice(1);
    const headers = header.children.slice(0,8);
    const widths = headers.map(cell=>flattenStyle(cell.props.style).width);
    assert.deepEqual(headers.map(cell=>cell.children[0].children[0]), ['Date','Shift','Qty','Fat','SNF','Rate','Bonus','Amt']);
    assert.equal(flattenStyle(table.props.style).width, widths.reduce((a,b)=>a+b,0) + 44 + 14);
    for (let r=0; r<rows.length; r++) {
        const cells = renderedRows[r].children.slice(0,8);
        assert.deepEqual(cells.map(cell=>flattenStyle(cell.props.style).width), widths);
        assert.deepEqual(cells.map(cell=>cell.children[0].children[0]), [rows[r].date,rows[r].shift,rows[r].qty,rows[r].fat,rows[r].snf,rows[r].rate,rows[r].bonus,rows[r].amount]);
        for (const cell of cells) assert.equal(cell.children[0].props.numberOfLines, undefined);
    }
    const action = renderedRows[0].children[8];
    assert.equal(flattenStyle(action.props.style).width, 44);
    action.props.onPress(); assert.equal(pressed, true);
});

test('settlement table uses identical columns without an action column', () => {
    const scroll = CollectionEntriesTable({rows:[sample('1','Morning','4.27','₹213.50')],colors});
    const table = scroll.children[0], header = table.children[0], row = table.children[1];
    assert.equal(header.children.length, 8);
    assert.equal(row.children.length, 8);
    assert.deepEqual(header.children.map(cell=>flattenStyle(cell.props.style).width),row.children.map(cell=>flattenStyle(cell.props.style).width));
});

test('both Collection Payment entry screens use the same table and retain row actions', () => {
    const unpaid = fs.readFileSync(path.join(__dirname, '../app/view-collection-entries.tsx'), 'utf8');
    const settled = fs.readFileSync(path.join(__dirname, '../components/collection/SettlementEntriesPage.tsx'), 'utf8');
    for (const text of [unpaid, settled]) {
        assert.match(text, /<CollectionEntriesTable/);
        assert.match(text, /Swipe horizontally to see all columns/);
    }
    assert.match(unpaid, /showActions[\s\S]*?onAction: \(\) => setActionEntry\(e\)/);
    for (const label of ['Print','Share Digital Slip','Edit','Delete']) assert.ok(unpaid.includes(`label: '${label}'`));
});
