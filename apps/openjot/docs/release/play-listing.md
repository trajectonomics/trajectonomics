# Play Console — store listing and declarations

Text and answers for the Google Play listing (#35), ready to paste. They only claim what the app does today. Check them against `docs/privacy-policy.md` and [play-data-safety.md](play-data-safety.md) before each submission. Play's limits: name 30 characters, short description 80, full description 4000. Play counts UTF-16 code units, so check each field's length with `.length` in JavaScript, not by eye.

## Store listing

Default language: Thai (th-TH). Add English (en-US) as a translation.

### Thai (th-TH)

**App name:** OpenJot จดรายจ่าย งบ ทรัพย์สิน

**Short description:** อ่านสลิปธนาคารไทย 20 แอป ตั้งงบตามวันเงินเดือน ติดตามทรัพย์สิน ฟรี ไม่มีโฆษณา

**Full description:**

```text
OpenJot จดรายจ่ายจากสลิปธนาคารให้เอง ตั้งงบตามวันเงินเดือน และติดตามทรัพย์สินรวมในที่เดียว ไม่ต้องสมัคร ไม่มีโฆษณา ฟรีทุกฟีเจอร์

3 อย่างหลักของ OpenJot
• จดอัตโนมัติจากสลิป: อ่านสลิปจาก 20 แอปธนาคารและวอลเล็ต เช่น K PLUS, SCB EASY, Krungthai NEXT, MAKE และ TrueMoney อ่าน QR บนสลิปและข้อความภาษาไทยหรืออังกฤษในเครื่อง แล้วแยกหมวดให้เองด้วยกฎร้านค้าในตัว 279 ข้อ ตั้งแต่ 7-Eleven ถึง BTS แก้หมวดครั้งเดียว OpenJot จำไว้ใช้ครั้งหน้า
• งบตามวันเงินเดือน: เริ่มรอบเดือนได้ตั้งแต่วันที่ 1 ถึงวันที่ 28 ดูได้ว่ายังใช้ได้อีกวันละเท่าไหร่ และเทียบกับย้อนหลัง 6 เดือน
• ติดตามทรัพย์สิน: กระเป๋าเงินสด ยอดในบัญชีธนาคาร กระเป๋าย่อย การลงทุน (กองทุน หุ้น คริปโต ทอง) และรายการที่ใครต้องคืนใคร (IOU) คริปโตคิดราคาเป็นบาทจากราคาตลาดของ Bitkub

บัตรเครดิต
• บัตรแต่ละใบเป็นกระเป๋าที่แสดงยอดที่ค้างจ่าย
• นำเข้า e-Statement บัตรเครดิต (PDF ที่ล็อกรหัส) ของ KBank, SCB, KTC, Krungsri, BBL, ttb, UOB และ AEON
• สลิปจ่ายบิลบัตรบันทึกเป็นการโอนเข้าบัตร และรายการที่ตรงกับยอดที่บัตรแสดงไว้แล้วจะไม่ถูกนับซ้ำ

อัปเดตยอดทั้งหมดในครั้งเดียว
ไล่ตรวจทุกกระเป๋าและการลงทุนต่อกันในรอบเดียว ถ้าแอปปิดไปก็ทำต่อจากเดิมได้

ส่งออกได้ตลอด: CSV หรือ JSON ใช้ได้ทั้งภาษาไทยและอังกฤษ เลือกธีมได้ 2 แบบ คือ ชมพูขาว หรือดำส้ม

ความเป็นส่วนตัว
• รายการรายรับรายจ่ายเก็บในมือถือคุณ จะเข้าสู่ระบบหรือไม่ก็ได้ รายการของคุณจะไม่ถูกส่งไปที่บัญชี และไม่มีเซิร์ฟเวอร์ของ OpenJot ที่เก็บรายการของคุณ
• ค่าเริ่มต้นอ่านเฉพาะอัลบั้มสลิปของแอปธนาคารที่คุณเปิดไว้ ไม่เปิดรูปจากกล้อง ภาพหน้าจอ หรือโฟลเดอร์ดาวน์โหลด อ่านเมื่อเปิดแอปหรือกลับมาใช้แอป (ยกเว้นเมื่อเพิ่งสแกนสำเร็จภายใน 10 นาที) และเมื่อคุณกดสแกนหรือดึงลงเพื่อสแกนเอง
• การอัปเดตราคาการลงทุนจะขอไฟล์ชื่อประเภทสินทรัพย์ที่คุณถืออยู่ (fund.json, stock.json, crypto.json หรือ gold.json) จากรายการราคาสาธารณะของ trajectonomics.com ซึ่งเปิดไว้เป็นค่าเริ่มต้นและปิดได้ในหน้าข้อมูล (ตอนนี้มีราคาคริปโตเป็นบาท) คำขอมีแค่ชื่อไฟล์ ไม่มีรายการ ยอดเงิน หรือบัญชีของคุณ
• รูปสลิปจะถูกส่งไปที่ AksonOCR เฉพาะเมื่อมีคีย์ API ของ AksonOCR เก็บอยู่ในเครื่องแล้ว และสลิปยังต้องอ่านภาษาไทย หน้าตั้งค่าไม่มีช่องให้ใส่คีย์นี้ และการติดตั้งใหม่ไม่มีคีย์
• การอ่านข้อความภาษาอังกฤษบนสลิปใช้ ML Kit ของ Google ซึ่งส่งสถิติการทำงานของตัวเองให้ Google (ไม่ส่งรูปหรือข้อความในสลิป)
• สถิติการใช้งานแบบไม่ระบุตัวตนปิดไว้จนกว่าคุณจะเปิดเอง และไม่มีรายการหรือยอดเงินของคุณ
• ส่งความคิดเห็น หรือแชร์สลิปที่เก็บผิดกระเป๋า เฉพาะเมื่อคุณเลือก ชื่อและเลขบัญชีบนสลิปถูกปิดบนมือถือ คุณเห็นทุกอย่างที่จะส่งก่อนส่ง ลบได้ในแอป และบริการเก็บไว้ไม่เกิน 180 วัน

โอเพนซอร์ส
โค้ดของ OpenJot เปิดให้ดูได้ทุกบรรทัด ภายใต้สัญญาอนุญาต AGPL-3.0-only: https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot

OpenJot ไม่มีส่วนเกี่ยวข้องกับธนาคารหรือวอลเล็ตใด ชื่อธนาคารและชื่อแอปเป็นของเจ้าของแต่ละราย
```

### English (en-US)

**App name:** OpenJot: Budget, Slip & Wealth

**Short description:** Free open-source Android expense, budget & wealth tracker for Thai bank slips.

**Full description:**

```text
OpenJot logs the expenses from the payment slips your Thai banking apps save to your phone, and sorts them for you. It also sets a budget on your payday cycle and tracks your wealth in one place. No sign-up, no ads, every feature free.

The three main things OpenJot does
• Auto-logs from slips: reads slips from 20 banking and wallet apps, including K PLUS, SCB EASY, Krungthai NEXT, MAKE and TrueMoney. It reads the slip QR and the Thai or English text on your phone, then sorts each expense with 279 built-in merchant rules, from 7-Eleven to BTS. Fix a category once and OpenJot remembers it
• Payday budgeting: start your month on any day from 1 to 28, and see how much you can still spend each day. Compare with the 6 months before
• Wealth tracking: cash, bank balances, pockets, investments (funds, stocks, crypto, gold) and IOUs, so you know who owes whom. Crypto is priced in baht from Bitkub's market prices

Credit cards
• A card is a wallet that shows what you owe
• Import password-protected credit card e-statements (PDF) from KBank, SCB, KTC, Krungsri, BBL, ttb, UOB and AEON
• A card-bill slip is saved as a transfer to the card, and a record that matches a payment the card already shows is not counted twice

Update every balance at once
Go through all your wallets and investments in one session. If the app closes, you pick up where you left off.

Export any time: CSV or JSON. Thai or English, with two themes: pink and white, or black and orange.

Private by design
• Your ledger stays in a private database on your phone. The Trajectonomics account is optional, your records are never sent to it, and no OpenJot server holds them
• By default it reads only the slip albums of the banking apps you turn on, never your camera photos, screenshots or downloads. It scans when you open or return to the app (unless a scan succeeded in the last 10 minutes), and when you tap Scan or pull down
• Investment price updates request plain asset-class files (fund.json, stock.json, crypto.json or gold.json) for the classes you hold from trajectonomics.com, which is on by default and can be turned off in Info (currently only crypto.json publishes prices). The request names only the class file, never a holding, amount or account
• A slip photo can be sent to AksonOCR only if an AksonOCR API key is already stored on the phone and the slip still needs Thai text. The settings screen does not ask for that key, and a new install has none
• To read English text on slips, OpenJot uses Google ML Kit, which sends Google its own usage metrics (not your photos or their text)
• Anonymous usage stats are off until you turn them on, and never include your records or amounts
• Send feedback or share a misfiled slip only when you choose. A slip's names and account numbers are masked on your phone, you see exactly what will be sent, and you can delete it in the app; the service keeps it at most 180 days

Open source
OpenJot's code is open source under the AGPL-3.0-only license: https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot

OpenJot isn't affiliated with any bank or e-wallet. Bank and app names belong to their owners.
```

### Graphics

- App icon (512×512): resize `src-tauri/icons/launcher-robot-1024.png` (the robot, the default launcher icon).
- Feature graphic (1024×500): export [play-feature-graphic.svg](play-feature-graphic.svg) to PNG.
- Phone screenshots: see "Listing assets" in [play-data-safety.md](play-data-safety.md). Use sample data only, never a real ledger.

### Screenshot captions

Use these in the order of the screenshots. Sample data only.

| # | Thai (th-TH) | English (en-US) |
|---|---|---|
| 1 | สแกนสลิปจาก 20 แอปธนาคารอัตโนมัติ | Auto-scan slips from 20 Thai apps |
| 2 | งบตามวันเงินเดือน พร้อมยอดที่ใช้ได้ต่อวัน | Custom payday budget & daily pace |
| 3 | ติดตามทรัพย์สินรวม: เงินสด กองทุน หุ้น คริปโต และทอง | Track total wealth: cash, funds, stocks, crypto & gold |
| 4 | นำเข้าใบแจ้งยอดบัตรเครดิต PDF โดยไม่นับซ้ำ | Credit card PDF import without double-counting |
| 5 | อัปเดตยอดทุกกระเป๋าในครั้งเดียว | Update every balance in one session |
| 6 | ฟรี 100% โอเพนซอร์ส ข้อมูลอยู่บนมือถือคุณ | 100% free, open source, on-device privacy |

## Store settings

| Field | Value |
|---|---|
| App or game | App |
| Package name | com.trajectonomics.openjot |
| Developer name | Trajectonomics |
| Category | Finance |
| Tags | Budgeting, expense tracking, personal finance, wealth management (pick the closest ones Play offers) |
| Website | https://trajectonomics.com/openjot/ |
| Email | privacy@trajectonomics.com |
| Privacy policy | https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md |

The developer account is a personal account named Trajectonomics. New personal accounts must run a closed test with 12 testers for 14 days before production (trajectonomics/trajectonomics#568).

## App content declarations

| Declaration | Answer |
|---|---|
| Privacy policy | The URL above |
| Ads | No, the app has no ads |
| App access | All functionality is available without special access; the optional sign-in unlocks no feature |
| Content rating | Fill the IARC questionnaire as a utility app with no violence, sexual content, gambling, user-to-user communication, location sharing or purchases. Expect the lowest rating |
| Target audience | 18 and over. The terms say OpenJot is for adults. Don't choose any age under 13, so the Families policy doesn't apply |
| News app | No |
| Government app | No |
| Health apps | No health features |
| Financial features | OpenJot tracks spending the user records. It does not offer banking, payments, loans, investing, insurance or crypto. Pick the personal-finance / budgeting option, or "no financial features" if Play has no such option |
| Advertising ID | No. The app doesn't use it, and the release APK doesn't request `com.google.android.gms.permission.AD_ID` |
| Data safety | [play-data-safety.md](play-data-safety.md) |
| Photo and video permissions | [play-data-safety.md](play-data-safety.md#photo-and-video-permissions) |

## Release

Upload `openjot-android-arm64.aab` from the GitHub release.

When Play Console sets up Play App Signing, choose to **use your own app signing key** and upload the existing `moojot-release.jks` key (Play Console shows the export steps, using its PEPK tool). Play then signs with the same certificate as the GitHub APK (`CN=MooJot`, the app's earlier name, which predates the rename and never changes; SHA-256 `be15a0f5…5041a3a1`). The landing page promises that every release is signed with that key. With the same key, a build installs over another build of the same package, so people can move between the GitHub APK and Play without uninstalling, but only between builds with the new package name `com.trajectonomics.openjot`: versions up to 1.6.0 use `app.moojot.android` and install alongside it. If Play generates its own key instead, a GitHub install has to be uninstalled before the Play version can be installed, and uninstalling deletes the records. This choice can't be undone later.
