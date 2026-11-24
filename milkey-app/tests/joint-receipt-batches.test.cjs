const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const file=path.join(__dirname,'../lib/jointReceiptPrint.ts');
const output=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const mod={exports:{}};
vm.runInNewContext(output,{module:mod,exports:mod.exports,Number,Error,Promise});
const {jointReceiptBatches,printJointReceiptBatches}=mod.exports;
const image=i=>`[L]<img>data:image/png;base64,ROW${i}</img>\n`;
const sample=n=>'[C]<b>DAIRY</b>\n[L]Farmer\n'+Array.from({length:n},(_,i)=>image(i)).join('')+'[L]45.0 L[C]52.9[R]2386.4\n[C]<b>Payment Slip :</b>\n[L]Paid Amount:[R]0\n[L]Closing Bal:[R]2748.22\n[C]Yes !\n\n\n';

test('batch splitting keeps every image and the complete payment/footer on one ordered slip',()=>{
    for(const count of [0,1,4,5,8,15,100]) {
        const original=sample(count), batches=jointReceiptBatches(original);
        assert.equal([...batches].join(''),original);
        assert.ok(batches.every(batch=>(batch.match(/<img>/g)||[]).length<=4));
        assert.match(batches.at(-1),/Payment Slip[\s\S]*Closing Bal[\s\S]*Yes !/);
        for(const part of batches.slice(0,-1)) assert.match(part,/<\/img>\n$/);
    }
});

test('joint printing feeds only at the end and waits between sequential batches',async()=>{
    const payload=sample(10), calls=[], waits=[];
    await printJointReceiptBatches(payload,async (batch,last)=>calls.push({batch,last}),async ms=>waits.push(ms));
    assert.equal(calls.length,3);
    assert.deepEqual(calls.map(c=>c.last),[false,false,true]);
    assert.deepEqual(waits,[1000,1000]);
    assert.equal(calls.map(c=>c.batch).join(''),payload);
    const hook=fs.readFileSync(path.join(__dirname,'../hooks/useBluetoothPrinter.ts'),'utf8');
    assert.match(hook,/Platform\.OS === 'android' && payload\.startsWith\('\[L\]<uniform-slip>\\n'\)/);
    assert.match(hook,/buildBluetoothPrintOptions\(batch, widthMM, charsPerLine, mac!, isLast \? 12 : 0\)/);
    assert.match(hook,/Payment slip may be incomplete/);
});

test('a failed batch stops without repeating an already printed section',async()=>{
    const calls=[], waits=[];
    await assert.rejects(()=>printJointReceiptBatches(sample(12),async (batch,last)=>{
        calls.push({batch,last}); if(calls.length===2) throw Error('printer disconnected');
    },async ms=>waits.push(ms)),/printer disconnected/);
    assert.equal(calls.length,2);
    assert.deepEqual(waits,[1000]);
    assert.notEqual(calls[0].batch,calls[1].batch);
});
