# आसान backup और transfer — सिर्फ दो MongoDB URIs

`easy-transfer.js` पहले दोनों databases की local raw-BSON copies बनाती है। Transfer के समय शामिल source collections में से जो clone में missing हों, उन्हें **clone models के indexes के साथ बनाती है**, फिर सिर्फ नए records insert करती है। यह `server` या `server-clone` का application code नहीं बदलती। पुराने server पर कोई database write नहीं करती; clone के किसी मौजूद collection/index को नहीं बदलती और कोई record update, replace, delete या drop नहीं करती।

## शुरू करने से पहले

- यह नया तरीका अभी **सिर्फ simulated tests** से जाँचा गया है, वास्तविक MongoDB Atlas पर नहीं। पहले disposable/test databases पर backup, restore और transfer जाँचें। Production के लिए दोनों databases के स्वतंत्र, restore-tested backups ज़रूरी हैं। Script अपने local backups को original database के हर record से byte-for-byte मिलाती है, लेकिन अलग database में restore test अपने आप नहीं करती। केवल record comparison से recovery की गारंटी नहीं है।
- Backup लेते समय **दोनों** databases की सभी writes, admin jobs, triggers और auto-expiry बंद हों; clone बंद रखें जब तक transfer और जाँच पूरे न हों। आप कहते हैं कि अभी data नहीं आ रहा: verify करें कि update/delete और background writes भी नहीं हो रहीं। Script यह lock खुद लागू नहीं कर सकती। TTL indexes मिलने पर script रुकती है; उन्हें हटाकर safety check bypass न करें।
- URI में database नाम लिखा हो तो वही चुना जाएगा; नाम नहीं हो तो MongoDB driver का default **`test`** चुनेगा, जैसा इन servers के code में है। Script चुने हुए host, database और old-server collections की counts दिखाकर confirmation लेती है। अगर वे सही नहीं हैं तो `no` लिखकर रुकें। URI अकेले यह साबित नहीं कर सकता कि सही database चुना गया है।
- Original और clone अलग MongoDB replica-set deployments होने चाहिए। अगर उनकी identity सुरक्षित ढंग से अलग नहीं की जा सकती तो script रुकेगी। MongoDB users को read / list-collections / list-indexes और clone पर create-collection, create-index और insert permissions चाहिए। Included source collections में से जो clone पर नहीं हैं वे clone models से बनेंगी; `admins` और Collection section की excluded collections नहीं बनाई जाएँगी। पहले से मौजूद collections के clone-model indexes missing/incompatible हों तो script उन्हें बदलने के बजाय रुकती है। Unknown source collection, TTL, view, capped/time-series data, या existing Collection section data मिलने पर भी script रुकेगी। कोई drop या existing index alteration नहीं होगा।
- Backup folder में पूरी customer information है। पर्याप्त space रखें; folder computer पर निजी और access-controlled रखें। Windows पर folder ACL जाँचें। Backup files GitHub/chat पर न भेजें। URI prompt hidden है; URI command में या chat में न लिखें। पहले से chat/repository में दिख चुके Atlas passwords तुरंत rotate करें।

## चलाना (Windows PowerShell)

Latest code में `server-clone` folder खोलें:

```powershell
cd server-clone
npm ci
node scripts/easy-transfer.js
```

1. नया backup बनाने के लिए `1` लिखें।
2. सभी writes बंद हैं तो `yes` लिखें।
3. पुराने server का URI paste करें और Enter दबाएँ, फिर clone का URI paste करके Enter दबाएँ। URI screen पर दिखाई नहीं देगा।
4. दिखाए गए hosts, database names और source record counts जाँचें। सही हों तभी `yes` लिखें।
5. Script दोनों local backups बनाती है और हर रिकॉर्ड को live database से compare करती है। Backup folder दिखेगा, उदाहरण: `backups/easy-transfer-...`। Source backup में Collection data भी रहता है।
6. Script स्पष्ट बताएगी कि isolated restore test अपने आप नहीं हुआ। दोनों databases के स्वतंत्र restore-tested backups हों और clone बंद हो तभी `yes` दें। अन्यथा `no` लिखकर रुकें, restore test करें, और बाद में option `2` से इसी backup से resume करें। यह confirmation operator का दावा है, script इसकी सत्यता अपने आप नहीं जाँच सकती।
7. Transfer के बाद exact-record verification पूरा होने दें और app को separately जाँचें। Included records के अतिरिक्त clone के पुराने records वैसे ही रहते हैं।

Transfer में `farmers`, `purchasefarmers`, `milkcollections`, `payments`, `advances`, `ratecharts`, `ratechartsettings`, `milkratesettings`, `collectionmobilereservations` और `admins` नहीं जाते। Full backup में `admins` और Collection section का data बना रहता है। Clone में पहले से `admins` हों तो उन्हें बिना बदलाव रहने दिया जाता है; केवल Collection section के listed data के पहले से मौजूद होने पर script रुकती है, उसे delete नहीं करती। Selling और shared `printsettings` शामिल हैं; बाकी user/settings data सिर्फ `admins` छोड़ने से exclude नहीं होता। IDs का conflict या unique-index/validation failure भी रुकने का कारण है। Error कभी-कभी कुछ inserts के बाद आ सकता है; rollback का दावा न करें।

## Error की जानकारी

Backup comparison रुकने पर collection के लिए `backup` (सहेजी संख्या), `scanned`, `live`, `exact`, `missing-in-live` और `different-BSON` counts दिखेंगे। `missing-in-live` का मतलब है backup वाला ID तुलना के समय live में नहीं मिला; `different-BSON` का मतलब वही ID मिला पर उसके BSON bytes अलग थे। `live` count अलग हो तो records जुड़ने या हटने की संभावना है। ये सिर्फ observations हैं: समान count से updates न होने की पुष्टि नहीं होती, और bytes अलग होने से यह निश्चित नहीं होता कि किसने या क्यों बदलाव किया। Concurrent writes और BSON field order जैसी वजहें जाँचें। असफल backup session अधूरा है; उसे resume न करें।

कुछ filesystem और MongoDB errors पर चरण, सुरक्षित code और सामान्य कारण दिखाई देगा। Unknown errors का पूरा message नहीं दिखाया जाता क्योंकि उसमें URI, credentials या customer data हो सकता है। Error output भेजने से पहले भी जाँचें कि कोई secret न हो। यह diagnostics safety checks या backup/restore-test की आवश्यकता को नहीं बदलता।

## रुकने के बाद resume

एक ही command फिर चलाएँ और `2` चुनें:

```powershell
node scripts/easy-transfer.js
```

पहले दिखाया **उसी backup folder** का path और वही clone URI डालें। Script पुराने source backup और clone backup की checksums तथा clone की पहचान जाँचती है; source का नया data नहीं उठाती। Clone writes बंद रहें। Identical records skip होंगे, conflicts पर script रुकेगी। Backup बनाने के दौरान error आया हो और `session.json` न हो तो वह incomplete है; नया backup शुरू करें। Partial source या target backup पर भरोसा न करें।

Collection/index creation और inserts atomic नहीं हैं: permission, network या unique-index error पर कुछ खाली collections/indexes या कुछ records पहले ही बन सकते हैं। `provisioning.json` उसी backup folder में रखें; उसे न बदलें और एक समय में सिर्फ **एक** transfer चलाएँ। सुरक्षित ढंग से पहचाने जा सकने वाले अधूरे index builds और समान inserted records उसी session से resume होते हैं। अगर collection creation का जवाब खो गया या collection की पहचान बदल गई, script अपने-आप उसे अपनाने के बजाय manual review के लिए रुकेगी; data delete न करें और journal न बदलें। Duplicate values होने पर clone का unique index insert रोक सकता है।

Script सिर्फ snapshot में उपस्थित **included** collections बनाती है, सभी clone-only या excluded model collections नहीं। App द्वारा बाद में इस्तेमाल होने वाली अन्य collections इस transfer से नहीं बनतीं।

## Backup format और limits

Each session has `source/`, `target/`, and `session.json`. Numbered `.bson` files contain consecutive native BSON documents, with collection names, options, index metadata, counts and SHA-256 in each `manifest.json`. This is a **custom raw-BSON format**, not a `mongodump` archive: do not use the legacy `restore.js` or assume `mongorestore` directly accepts this layout. It does not back up Atlas accounts, deployment settings or external files.

To test recovery, run `node scripts/restore-easy-backup.js`. Give it the session folder, select `source` or `target`, and provide the URI of a **third, separate replica-set deployment with a completely empty database**. It refuses the original and clone deployments and will not overwrite or delete data. It creates collections and indexes and compares restored documents. An interrupted restore can leave partial data **in that test database**. Independently review options, indexes and app behavior; test both backups separately on empty test databases. This restore tool too has only simulated tests, not real MongoDB testing. Keep independent restore-tested backups; do not treat a checksum or record comparison as a restore test.

Concurrent writers can invalidate consistency and extra or changed data; confirmation is an operator assertion, not a lock. Verification does not prove application behavior, preserve changes made after source backup, check external files, or guarantee recovery. Exact-BSON comparison may conservatively flag equivalent documents with a different field order. Real Atlas connectivity, replica-set identity, filesystem behavior, large datasets and recovery must be tested in staging before production.
