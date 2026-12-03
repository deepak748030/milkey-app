const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync('src/components/admin/AdPopupFormFields.tsx','utf8');
const code = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function fixture(upload) {
    let cleanup, loading = false, error = '', image, preview;
    class FileReader { readAsDataURL() { this.result='data:image/jpeg;base64,eA=='; this.onload(); } }
    const react = { useState:()=>['', value=>{error=value}], useRef:()=>({current:null}), useEffect:fn=>{cleanup=fn()} };
    const jsx = { Fragment:'fragment', jsx:(type, props)=>({type,props}), jsxs:(type,props)=>({type,props}) };
    const module={exports:{}};
    vm.runInNewContext(code,{module,exports:module.exports,AbortController,FileReader,Promise,Error,require(name){
        if(name==='react') return react; if(name==='react/jsx-runtime') return jsx;
        if(name==='../../lib/api') return {uploadImage:upload};
        if(name==='../../lib/utils') return {cn:()=>''};
        if(name==='lucide-react') return {}; throw Error(name);
    }});
    const tree=module.exports.AdPopupFormFields({formData:{image:'',linkType:'none'},setFormData:fn=>{image=fn({}).image},imagePreview:'',setImagePreview:value=>{preview=value},uploadLoading:false,setUploadLoading:value=>{loading=value},fileInputRef:{current:null}});
    function find(node){ if(!node || typeof node!=='object') return; if(node.type==='input' && node.props.type==='file') return node; const children=node.props?.children; for(const c of Array.isArray(children)?children:[children]) {const result=find(c); if(result) return result} }
    const input=find(tree);
    return { input, cleanup, state:()=>({loading,error,image,preview}) };
}
test('failed upload clears spinner, shows error and allows choosing the same file again',async()=>{
    const f=fixture(async()=>{throw {response:{status:413}}});
    const event={target:{files:[{type:'image/jpeg',size:100}],value:'same-file'}};
    await f.input.props.onChange(event);
    assert.equal(event.target.value,'');
    assert.equal(f.state().loading,false); assert.match(f.state().error,/too large/i);
    assert.equal(f.state().image,undefined);
});
test('oversized input is rejected before upload',async()=>{
    let called=false; const f=fixture(async()=>{called=true});
    await f.input.props.onChange({target:{files:[{type:'image/jpeg',size:3*1024*1024+1}],value:'x'}});
    assert.equal(called,false); assert.match(f.state().error,/3 MB/); assert.equal(f.state().loading,false);
});
test('closing modal aborts request and a late result cannot modify the next form',async()=>{
    let resolve; const f=fixture(()=>new Promise(r=>{resolve=r}));
    const p=f.input.props.onChange({target:{files:[{type:'image/png',size:100}],value:'x'}});
    await Promise.resolve(); f.cleanup(); resolve({success:true,response:{url:'https://example.com/image'}}); await p;
    assert.equal(f.state().image,undefined); assert.equal(f.state().preview,undefined);
});
