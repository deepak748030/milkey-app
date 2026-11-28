const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const react = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) };
function load(file, deps) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const output = ts.transpileModule(source, { fileName:file, compilerOptions: { module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.React, esModuleInterop:true } }).outputText;
    const mod = {exports:{}};
    vm.runInNewContext(output, { module:mod, exports:mod.exports, require:name=>{
        if (name === 'react') return react;
        if (name in deps) return deps[name];
        throw Error(`Unexpected module ${name}`);
    }});
    return mod.exports;
}
const StatusAction = load('../components/common/StatusAction.tsx', {
    'react-native':{}, 'lucide-react-native':{Power:'Power'}, '@/components/ui/HapticPressable':{Pressable:'Pressable'}
}).StatusAction;
const priceBasis = load('../components/purchase/priceBasis.ts', {});
function walk(node) {
    if (!node) return [];
    if (Array.isArray(node)) return node.flatMap(walk);
    return typeof node === 'object' ? [node, ...walk(node.children)] : [];
}
test('status icon communicates active/inactive state and invokes its callback', () => {
    for (const active of [true,false]) {
        let presses=0;
        const tree=StatusAction({isActive:active,label:'Farmer A',onPress:()=>presses++,primary:'#008000',muted:'#777777'});
        assert.equal(tree.type,'Pressable');
        assert.equal(tree.props.accessibilityRole,'switch');
        assert.equal(tree.props.accessibilityState.checked,active);
        assert.match(tree.props.accessibilityHint, active ? /deactivate/ : /activate/);
        assert.equal(tree.children[0].type,'Power');
        assert.equal(tree.children[0].props.color,active ? '#008000' : '#777777');
        tree.props.onPress(); assert.equal(presses,1);
    }
});
test('farmer list wires active and inactive status icons to the correct actions', () => {
    const icons = Object.fromEntries(['Search','X','Printer','Plus','User','Edit2','Users','UserPlus'].map(name=>[name,name]));
    const PurchaseFarmerTab = load('../components/purchase/tabs/PurchaseFarmerTab.tsx', {
        'react-native':{View:'View',Text:'Text',ActivityIndicator:'ActivityIndicator'},
        '@/components/ui/HapticPressable':{Pressable:'Pressable'}, '@/components/ui/HapticTextInput':{TextInput:'TextInput'},
        'lucide-react-native':icons, '@/components/common/StatusFilter':{StatusFilter:'StatusFilter'},
        '@/components/common/StatusAction':{StatusAction}, '../priceBasis':priceBasis,
    }).PurchaseFarmerTab;
    const calls=[];
    const ctx={s:{},colors:{primary:'#008000',mutedForeground:'#777777',foreground:'#111111',destructive:'#ff0000'},t:{common:{code:'Code',name:'Name'}},
        farmerTabSearch:'', farmerStatus:'all',customers:[{_id:'a',name:'Active',code:'1',isActive:true},{_id:'b',name:'Inactive',code:'2',isActive:false}],
        handleDeleteCustomer:id=>calls.push(['deactivate',id]),handleRestoreCustomer:id=>calls.push(['activate',id])};
    const actions=walk(PurchaseFarmerTab({ctx})).filter(node=>node.type===StatusAction);
    assert.equal(actions.length,2);
    assert.equal(actions[0].props.isActive,true); assert.equal(actions[1].props.isActive,false);
    actions[0].props.onPress(); actions[1].props.onPress();
    assert.deepEqual(calls,[['deactivate','a'],['activate','b']]);
});
test('customer list uses the status control, and both actions still request confirmation', () => {
    const selling=fs.readFileSync(path.join(__dirname,'../app/(tabs)/selling.tsx'),'utf8');
    const section=selling.slice(selling.indexOf('const renderMemberTab ='),selling.indexOf('// Member Modal - Centered'));
    assert.match(section, /<StatusAction isActive=\{!isInactive\}/);
    assert.match(section, /isInactive \? handleRestoreMember\(item\._id\) : handleDeleteMember\(item\._id\)/);
    assert.doesNotMatch(section, /<Trash2/);
    assert.match(selling, /showConfirm\('Deactivate Customer'/);
    assert.match(selling, /showConfirm\('Activate Customer'/);
    const purchase=fs.readFileSync(path.join(__dirname,'../app/(tabs)/purchase.tsx'),'utf8');
    assert.match(purchase, /showConfirm\('Deactivate Farmer'/);
    assert.match(purchase, /showConfirm\('Activate Farmer'/);
});
