const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const ts = require('typescript');

const en = { code:'Code', name:'Name', date:'Date', shift:'Shift', morningShort:'M', eveningShort:'E', fat:'Fat', snf:'SNF', qty:'Qty', rate:'Rate', amount:'Amount' };
const hi = { code:'कोड', name:'नाम', date:'तारीख', shift:'पाली', morningShort:'सु', eveningShort:'शा', fat:'फैट', snf:'एसएनएफ', qty:'मात्रा', rate:'दर', amount:'राशि' };
let labels = en;
const cache = {};
function load(name) {
    if (name === './printTranslations') return { getThermalSlipLabels: () => labels };
    if (cache[name]) return cache[name];
    const file = path.join(__dirname, '../lib', `${name.replace('./','')}.ts`);
    const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName:file, compilerOptions: { module:ts.ModuleKind.CommonJS } }).outputText;
    const mod = { exports:{} }; cache[name] = mod.exports;
    vm.runInNewContext(output, { module:mod, exports:mod.exports, require:load, console, Date, Number, Math, Array, String, Set });
    return mod.exports;
}
const { buildPurchaseMilkSlipPayload } = load('./purchaseMilkSlip');
const { brandedHeader, brandedFooter } = load('./printFormat');
const entry = { farmerCode:'4', purchaseFarmer:{ name:'Fix rate without rate' }, date:'2026-11-22T12:00:00', shift:'evening', fat:0, snf:0, quantity:5, rate:50, amount:275, bonusAmount:25, bonusType:'perLitre', bonusRate:5 };
const settings = { dairyName:'Madhusudan', address:'Jhalmuri', mobileNumber:'7489301982', showMobileOnReceipt:true, extraInfo:'Yes !' };

function readGapImages(payload) {
    return [...payload.matchAll(/\[L\]<img>data:image\/png;base64,([^<]+)<\/img>\n/g)].map(m => {
        const png = Buffer.from(m[1], 'base64');
        assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
        assert.equal(png.readUInt32BE(16), 8);
        const height = png.readUInt32BE(20);
        assert.equal(png[24], 8); // 8 bit, grayscale
        assert.equal(png[25], 0);
        const idatLength = png.readUInt32BE(33);
        assert.equal(png.subarray(37, 41).toString(), 'IDAT');
        const raw = zlib.inflateSync(png.subarray(41, 41 + idatLength));
        assert.equal(raw.length, height * 9);
        for (let y = 0; y < height; y++) {
            assert.equal(raw[y * 9], 0); // PNG filter
            assert.deepEqual([...raw.subarray(y * 9 + 1, y * 9 + 9)], Array(8).fill(255));
        }
        return height;
    });
}

test('purchase milk slip removes only the two dividers and preserves the fields, font and branding', () => {
    labels = en;
    const before = JSON.stringify(entry);
    const payload = buildPurchaseMilkSlipPayload(entry, settings);
    assert.doesNotMatch(payload, /\.{10,}/);
    assert.doesNotMatch(payload, /<font\s/);
    assert.match(payload, /^\[C\]<b>MADHUSUDAN<\/b>\n\[C\]Jhalmuri\n\[C\]PH: 7489301982\n\n/);
    assert.match(payload, /\[L\]Code : 4\n/);
    assert.match(payload, /\[L\]Name : Fix rate without rate\n/);
    assert.match(payload, /\[L\]Date : 22-11-26\[R\]Shift : E\n/);
    assert.match(payload, /\[L\]Fat : 0\.0\[R\]SNF : 0\.0\n/);
    assert.match(payload, /\[L\]Qty : 5\.00\[R\]Rate : 50\.0\n/);
    assert.match(payload, /\[L\]Bonus : 5\[R\]\+25\.00\n/);
    assert.match(payload, /\[L\]Amount :\[R\]275\.00\n\n\[C\]Yes !\n/);
    assert.equal(JSON.stringify(entry), before);
    // Shared header/footer are deliberately unchanged for reports and other slips.
    assert.match(brandedHeader({dairyName:'Dairy'}), /\.{32}/);
    assert.match(brandedFooter('Yes !'), /\.{32}/);
});

test('bonus and non-bonus slips use even small blank gaps replacing approximately two normal lines', () => {
    labels = en;
    const withBonus = buildPurchaseMilkSlipPayload(entry, settings);
    const withoutBonus = buildPurchaseMilkSlipPayload({...entry, bonusAmount:0}, settings);
    assert.deepEqual(readGapImages(withBonus), [10,10,10,10,10,10]);
    assert.deepEqual(readGapImages(withoutBonus), [12,12,12,12,12]);
    assert.doesNotMatch(withoutBonus, /Bonus :/);
    // Six ten-dot gaps or five twelve-dot gaps = approximately two removed 30-dot text lines.
    assert.equal(readGapImages(withBonus).reduce((a,b) => a+b, 0), 60);
    assert.equal(readGapImages(withoutBonus).reduce((a,b) => a+b, 0), 60);
});

test('long and Hindi rows remain whole; spacing is confined to Purchase milk slip', () => {
    labels = hi;
    const name = 'राम किसान जिसका नाम बहुत लंबा है';
    const payload = buildPurchaseMilkSlipPayload({...entry, purchaseFarmer:{name}, bonusType:'percent'}, settings);
    assert.match(payload, /राम किसान/); assert.match(payload, /लंबा है/);
    assert.match(payload, /Bonus : 5%/); assert.match(payload, /\+25\.00/);
    assert.equal(readGapImages(payload).length, 6);
    assert.doesNotMatch(payload, /\.{10,}/);
    labels = en;
    const screen = fs.readFileSync(path.join(__dirname, '../app/(tabs)/purchase.tsx'), 'utf8');
    assert.match(screen, /buildPurchaseMilkSlipPayload\(entry, printSettings\)/);
    assert.match(screen, /const slipPayload = buildMilkSlipPayload\(/);
    assert.match(screen, /printText\(buildMilkSlipPayload\(entry\)\)/);
    assert.match(screen, /payload \+= receiptFooter\(\)/); // summaries keep their original footer
});
