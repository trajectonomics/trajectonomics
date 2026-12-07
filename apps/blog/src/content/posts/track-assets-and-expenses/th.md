---
title: ติดตามทรัพย์สินและรายจ่ายไปด้วยกันในแอป Android ฟรี
description: OpenJot เก็บรายจ่ายประจำวัน ยอดในบัญชีธนาคารและวอลเล็ต กองทุน หุ้น คริปโต ทอง และยอดที่คนอื่นติดค้างคุณหรือคุณติดค้างคนอื่น รวมไว้ในสมุดบัญชีเดียวในมือถือ บทความนี้อธิบายว่าหน้า Wallet รวมตัวเลขเหล่านี้อย่างไรและแต่ละตัวมาจากไหน
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/track-assets-and-expenses/cover.webp
  alt: ภาพประกอบสีเข้มของแถบการใช้จ่ายเหนือการ์ดการลงทุนสี่ใบ มีเส้นกราฟขาขึ้น แท่งกราฟ แท่งทองและเหรียญคริปโต ข้อความบนท้องฟ้าด้านบนคือ "Track Wealth & Spending" กับคำว่า "GUIDE · OPENJOT"
  width: 1024
  height: 1024
---

แอปการเงินส่วนใหญ่ตามได้แค่รายจ่าย แต่ทรัพย์สินของคุณอยู่ที่อื่น ทั้งยอดในบัญชีธนาคาร แอปกองทุน บัญชีคริปโต และบัญชีทอง [OpenJot](https://trajectonomics.com/th/openjot/) เก็บทั้งสองอย่างไว้ในสมุดบัญชีเดียวในมือถือของคุณ ได้แก่รายจ่ายประจำวัน ยอดในบัญชีธนาคารและวอลเล็ต การลงทุน และยอดที่คนอื่นค้างคุณหรือคุณค้างคนอื่น แอปนี้ฟรีและเป็น [open source ภายใต้สัญญาอนุญาต AGPL-3.0-only](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/LICENSE)

## การลงทุนสี่ประเภท

การลงทุนหนึ่งรายการเรียกว่า **holding** คือสินทรัพย์หนึ่งอย่างในวอลเล็ตหนึ่งอันของประเภทหนึ่ง OpenJot มีสี่ประเภท และแอปแสดงแต่ละประเภทด้วยป้ายของตัวเอง ([`holdings.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/holdings.ts))

- **กองทุน** (fund)
- **หุ้น** (stock) พร้อมตลาดไทย (SET และ mai) หรือตลาดสหรัฐฯ
- **คริปโต** (crypto)
- **ทอง** (gold)

holding อยู่ในวอลเล็ตได้ทั้งบัญชีธนาคาร วอลเล็ต และแอปลงทุน เช่น Dime ซึ่งเป็นวอลเล็ตธนาคาร คุณจึงไม่ต้องเปิดบัญชีแยกเพื่อติดตามการลงทุน ทะเบียนยังมีแอปลงทุนอีก 58 แอป และแต่ละแอปจะซ่อนไว้จนกว่าคุณจะเพิ่ม holding เข้าไป รายการบัญชีที่คุณเห็นจึงมีแค่แอปที่คุณใช้จริง ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md), [`invest_apps.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/invest_apps.rs))

## ยอดของ holding มาจากไหน

คุณไม่ต้องพิมพ์ราคาตลาดเอง คุณบันทึก **holding check** คือจำนวนหน่วยที่มี มูลค่าที่แอปของคุณบอก และเงินที่จ่ายไปทั้งหมด แต่ละครั้งที่บันทึกจะต่อท้ายไป ไม่ทับของเดิม ประวัติจึงยังอยู่ ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md))

ในรุ่น **v1.10.0** มูลค่าของแต่ละ holding มาจาก check ล่าสุดของคุณ และ holding ที่ไม่ได้เช็กมานานจะคงมูลค่าล่าสุดที่รู้ไว้ไม่ลดลงเป็นศูนย์ ในรุ่นถัดไป **หลัง v1.10.0** (`main`) แอปจะเทียบ check ล่าสุดกับฟีดราคาคริปโตเป็นบาทจาก Bitkub ด้วย ([`prices.js`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/site/prices.js)) ส่วนกองทุน หุ้น และทองยังคงอัปเดตจากการบันทึก check ของคุณเอง

หน่วยเป็นทศนิยมที่แม่นยำ ไม่ใช่เลขทศนิยมแบบลอยตัว สิ่งที่คุณพิมพ์คือสิ่งที่ถูกเก็บ ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md))

## เงินสดกับการลงทุนแยกกันชัดเจน

ส่วนหัวของแท็บ Wallet แบ่ง **สินทรัพย์รวม** เป็นสองส่วนคือ **เงินในบัญชี** และ **ลงทุน** ([`WalletView.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/components/WalletView.svelte)) ส่วนลงทุนคือผลรวมของมูลค่า holding ที่รู้ค่า ช่องเงินสดของแอปลงทุนจะนับเมื่อเริ่มใช้เท่านั้น แอปที่ไม่มีเงินสดจึงไม่ขอให้คุณกรอกยอดที่ไม่มี ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md), หัวข้อ "Wallet totals")

## อัปเดตทุกยอดในรอบเดียว (กำลังมาหลังรุ่น v1.10.0)

ในรุ่นถัดไปหลัง v1.10.0 (`main`) การเช็กบัญชีทั้งหมดจะทำได้ในหนึ่งเซสชัน โดยไล่ทีละช่องเงินในทุกบัญชี วอลเล็ต และ holding ทำการเช็กธรรมดาทีละรายการ และเก็บความคืบหน้าไว้ในเครื่อง ([ADR 0021](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0021-a-balance-session-is-a-series-of-ordinary-checks.md), [`balanceSession.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/balanceSession.ts))

## ใครค้างใคร

เงินที่เพื่อนค้างคุณ หรือที่คุณค้างเขา เป็น **หนี้** ที่มีทิศทาง `owedToYou` (คนอื่นค้างคุณ) หรือ `youOwe` (คุณค้างคนอื่น) และมีสถานะของตัวเอง คือยังค้าง จ่ายแล้ว หรือยกหนี้ ([`debts.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/debts.ts)) กฎอยู่ใน [ADR 0013](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0013-money-owed-back-is-a-debt-on-a-spending-record.md) และ [ADR 0015](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0015-money-the-person-owes-is-a-borrowed-debt-on-an-income-record.md) ส่วนของหนี้ที่ไม่ใช่รายจ่ายในงบจะแสดงแยกต่างหาก จึงไม่ถูกนับรวมในยอดงบของคุณ ([`debts.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/debts.ts))

## ทุกอย่างอยู่ในมือถือ

รายการ จำนวนเงิน และ holding ของคุณเก็บอยู่ในฐานข้อมูลของแอปในมือถือ และ[นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md)ก็ระบุไว้ เมื่อฟีดราคาคริปโตเปิดใช้หลังรุ่น v1.10.0 การดาวน์โหลดราคาจะขอเฉพาะประเภทของทรัพย์สินที่คุณถืออยู่ เป็นชื่อไฟล์ธรรมดา ไม่มี holding จำนวนเงิน หรือตัวระบุใดติดไปด้วย ([นโยบายความเป็นส่วนตัว หัวข้อราคาการลงทุน](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md#ราคาการลงทุน))

เมื่อต้องการข้อมูลออกไปใช้ที่อื่น ให้ส่งออก รายการส่งออกเป็น CSV หรือ JSON ได้ ([`commands.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/commands.rs)) ไฟล์สำรองมี holding และ check ของคุณ แต่ไม่มีแคชราคาสาธารณะ ([ADR 0014](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md), หัวข้อ "Writes")

อ่านเพิ่มเติม: [ตั้งงบตามวันเงินเดือนออก](/th/blog/guides/budget-from-payday/), [บันทึกสลิปธนาคารไทยอัตโนมัติ](/th/blog/guides/auto-track-thai-bank-slips/), [นำเข้าใบแจ้งยอดบัตรเครดิต](/th/blog/guides/import-thai-credit-card-statements/) และ[OpenJot vs เหมียวจด](/th/blog/compare/openjot-vs-meowjot/) ดูแอปเองได้ที่ [OpenJot](/th/openjot/)
