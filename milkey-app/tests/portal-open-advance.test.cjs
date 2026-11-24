const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');

test('selling portal shows remaining amount for partial advances and can refresh after payment',()=>{
    const file=path.join(__dirname,'../app/portal.tsx'),source=fs.readFileSync(file,'utf8');
    const result=ts.transpileModule(source,{fileName:file,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}});
    assert.deepEqual((result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
    const column=source.slice(source.indexOf('    const advanceColumns:'),source.indexOf('    const sectionConfigs:'));
    assert.match(column,/money\(row\.amount\)/);
    assert.match(column,/isSelling && row\.remaining > 0 && row\.remaining < row\.amount/);
    assert.match(column,/Left \{money\(row\.remaining\)\}/);
    assert.match(source,/<RefreshControl refreshing=\{refreshing\} onRefresh=\{onRefresh\}/);
    assert.match(source,/AppState\.addEventListener\('change'/);
});
