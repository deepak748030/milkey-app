const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../app/auth.tsx'),'utf8');
function handler(from,to,extra) {
    const text=source.slice(source.indexOf(from),source.indexOf(to)).replace(/const (handleOtpLogin|handleSelectDairy) =/, 'module.exports =');
    const js=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    const module={exports:{}};vm.runInNewContext(js,{module,exports:module.exports,useCallback:f=>f,...extra});return module.exports;
}
test('OTP with multiple dairies opens choice without storing an unscoped session',async()=>{
    let selection=null, stored=0, nav=0;
    const dairies=[{id:'a',name:'Khem Singh Dairy'},{id:'b',name:'Madhusudan'}];
    const fn=handler('    const handleOtpLogin =','    const handleSelectDairy =',{
        otp:'123456',phone:'7454055039',loginMode:'farmer_customer',expoPushToken:null,
        setLoading:()=>{},showModal:()=>assert.fail('unexpected error'),setSelectionError:()=>{},setDairySelection:v=>{selection=v},
        clearAuth:async()=>{},setPortalSession:async()=>{stored++},router:{replace:()=>nav++},
        portalApi:{verifyOtp:async()=>({success:true,response:{selectionToken:'pending',dairies}})},console,
    });
    await fn(); assert.equal(selection.token,'pending');assert.equal(selection.dairies.length,2);assert.equal(stored,0);assert.equal(nav,0);
});
test('choice saves only the server-issued selected session; errors stay on choice',async()=>{
    let stored, nav=0, error='';
    const deps={dairySelection:{token:'pending',dairies:[]},selectingDairy:false,setSelectingDairy:()=>{},setSelectionError:v=>{error=v},
        setDairySelection:()=>{},clearAuth:async()=>{},setPortalSession:async(token,user)=>{stored={token,user}},router:{replace:()=>nav++},
        portalApi:{selectDairy:async(token,id)=>{assert.equal(token,'pending');assert.equal(id,'b');return {success:true,response:{token:'scoped-b',user:{name:'B'}}}}},console};
    await handler('    const handleSelectDairy =','    const handleCompleteRegistration =',deps)('b');
    assert.equal(stored.token,'scoped-b');assert.equal(stored.user.name,'B');assert.equal(nav,1);
    stored=null;nav=0;deps.portalApi.selectDairy=async()=>({success:false,message:'Dairy is no longer linked'});
    await handler('    const handleSelectDairy =','    const handleCompleteRegistration =',deps)('b');
    assert.equal(stored,null);assert.equal(nav,0);assert.equal(error,'Dairy is no longer linked');
});
test('dairy selector is a modal with dairy, owner, address and module details',()=>{
    assert.match(source,/<Modal visible=\{!!dairySelection\}/);
    assert.match(source,/Select your dairy/);assert.match(source,/dairy\.name/);assert.match(source,/dairy\.ownerName/);
    assert.match(source,/dairy\.address/);assert.match(source,/dairy\.modules/);assert.match(source,/onPress=\{\(\) => handleSelectDairy\(dairy\.id\)\}/);
    assert.match(source,/Cancel and login again/);
});
