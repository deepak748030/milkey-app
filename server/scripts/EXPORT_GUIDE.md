# पुराने server database का JSON + CSV export

यह script URI में चुने गए **एक database की सभी सामान्य collections** (जिसमें `admins`, Collection और Selling शामिल हैं) को अलग-अलग JSON और CSV files में export करती है। यह `server-clone` का इस्तेमाल नहीं करती और database में कोई insert/update/delete नहीं करती। सही पुराना server चुनना आपकी जिम्मेदारी है। Script MongoDB की सभी databases अपने-आप export नहीं करती।

## चलाने का आसान तरीका

PowerShell में repository folder से:

```powershell
cd server
npm ci
node scripts/export-data.js
```

1. पुराने **server** का MongoDB URI paste करें और Enter दबाएँ। URI screen पर नहीं दिखेगा; उसे किसी को न भेजें। Script कोई दूसरा URI नहीं माँगती।
2. दिखाए गए host, database और सभी collection counts जाँचें। URI में database नाम नहीं होने पर MongoDB का default `test` चुना जाता है—यह जरूरी नहीं कि वही सही database हो। सही हों तभी `yes` लिखें।
3. Export और verification के **पूरे समय** उस database पर सभी writes बंद रखें: app/API की writes, admin tools, imports, background jobs, triggers, TTL expiry और दूसरे writers। पहले जारी writes पूरी हो जाने दें। Confirmation पर `yes` लिखें। Script lock नहीं लगाती; यह शर्त स्वयं सुनिश्चित करनी होगी।
4. अंत में दिखाए `server/backups/server-export-...` folder में हर collection की अलग `.json` और `.csv` file होगी। नाम में collection का नाम और collision से बचने के लिए छोटा hash है। `MANIFEST.json` में original collection name, file names, counts, columns और SHA-256 hashes हैं। Folder में `MANIFEST.json` न हो या STOP दिखे तो export **अधूरा** है; इस्तेमाल न करें, कारण ठीक करके नया export चलाएँ। कोई पुराना folder overwrite नहीं होता।

कम-से-कम Node 18, `npm ci` से server dependencies और database के लिए read-only user चाहिए: सभी collections की सूची, documents, counts और indexes पढ़ने की permission। पर्याप्त disk रखें: JSON, CSV तथा verification के दौरान अस्थायी BSON files एक साथ जगह लेती हैं। Script data database से batches में पढ़ती है; पूरी collection RAM में नहीं रखती। Windows पर folder की permissions/ACL खुद private रखें; exports में संवेदनशील data और अस्थायी files हो सकती हैं। इन्हें सार्वजनिक रूप से share या Git में commit न करें।

## क्या मिलता है और सीमाएँ

- JSON एक array है और **canonical MongoDB Extended JSON** format में है। ObjectId, date, Decimal128, Long आदि JSON में विशेष objects के रूप में दिखते हैं। हर document को export के समय BSON → JSON → BSON byte-for-byte जाँचा जाता है; जिस value का exact round-trip संभव नहीं हो, script रुक जाएगी। Collection में document बिना `_id` हो या verification न हो पाए तब भी रुकती है।
- CSV में हर अलग **top-level field** एक column है, पहली column `_id` है। Nested objects/arrays और non-string BSON values उसी cell में Extended JSON के रूप में हैं। Missing और खाली string दोनों CSV में खाली दिख सकते हैं; data types और exact data के लिए JSON देखें। Empty collection का CSV खाली header वाला होगा। UTF-8 import करें। Spreadsheet software में rows/columns की अपनी सीमाएँ हो सकती हैं।
- **CSV safety:** data जस का तस रखने के लिए formula-जैसी values (`=`, `+`, `-`, `@` आदि) बदली नहीं गई हैं। अनजान CSV को Excel या अन्य spreadsheet में सीधे न खोलें; केवल सुरक्षित text import करें और formulas बंद रखें।
- Export के बाद script हर exported record की raw BSON से live source के साथ तुलना करती है और counts, indexes तथा collection inventory दोबारा जाँचती है। इससे बहुत सी गलतियाँ पकड़ी जा सकती हैं, लेकिन checks किसी concurrent write को पूरी तरह नहीं रोकते या साबित नहीं कर सकते। बिना write freeze यह point-in-time snapshot नहीं है।
- Views, system namespaces, capped/time-series collections और TTL indexes पर script रुकती है, चुपचाप उन्हें छोड़ती नहीं। इनके लिए अलग उचित backup/export तरीका चाहिए। Restore या production database में बदलाव के लिए script का इस्तेमाल न करें।
- यह **पूर्ण database backup नहीं है**: JSON/CSV files में collection options, indexes, Atlas users/settings, अन्य databases और MongoDB के बाहर की files का restore शामिल नहीं है। अलग raw BSON backup के लिए `BACKUP_GUIDE.md` देखें और उसे अलग isolated test database में restore करके जाँचें। ये export files restore-tested नहीं मानी जातीं।
- Tests simulated MongoDB पर हैं; वास्तविक Atlas deployment, permissions और restore independently verify करें।
