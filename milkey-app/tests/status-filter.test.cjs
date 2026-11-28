const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.join(__dirname, '../components/common/StatusFilter.tsx');
const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
const react = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) };
const mod = { exports: {} };
vm.runInNewContext(output, { module: mod, exports: mod.exports, require: name => {
    if (name === 'react') return react;
    if (name === 'react-native') return { View:'View', Text:'Text' };
    if (name === '@/components/ui/HapticPressable') return { Pressable:'Pressable' };
    throw Error(name);
} });
const render = (value, counts, onChange) => mod.exports.StatusFilter({ value, counts, onChange, primary:'#008000', text:'#111', muted:'#999' });
test('status filter shows total server counts and lets user select inactive', () => {
    let selected;
    const tree = render('all', { active: 23, inactive: 8 }, value => { selected=value; });
    const buttons = tree.children[0];
    assert.deepEqual(Array.from(buttons, button => button.props.accessibilityLabel), ['All 31','Active 23','Inactive 8']);
    assert.equal(buttons[0].props.accessibilityState.selected,true);
    buttons[2].props.onPress(); assert.equal(selected,'inactive');
});
test('status filter does not display a misleading zero when counts are unavailable', () => {
    const buttons = render('inactive', null, () => {}).children[0];
    assert.equal(buttons[2].props.accessibilityLabel,'Inactive count unavailable');
    assert.equal(buttons[2].props.accessibilityState.selected,true);
});
