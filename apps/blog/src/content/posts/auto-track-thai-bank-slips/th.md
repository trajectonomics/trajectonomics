---
title: บันทึกสลิปธนาคารไทยอัตโนมัติบน Android ฟรี
description: OpenJot อ่านสลิปจากแอปธนาคารและวอลเล็ตไทย 20 แอป ตั้งแต่ K PLUS ถึง TrueMoney แล้วจดรายจ่ายให้คุณ บทความนี้บอกว่าแอปรู้จักแอปไหนบ้าง สแกนอัลบั้มไหนโดยค่าเริ่มต้น และมีอะไรที่ออกจากมือถือได้บ้าง
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/auto-track-thai-bank-slips/cover.webp
  alt: ภาพประกอบสีเข้มของมือถือที่แสดงรายการสลิป มีการ์ดชำระเงินวางอยู่ด้านหลัง ข้อความบนท้องฟ้าด้านบนคือ "Auto-Track Thai Slips" กับคำว่า "GUIDE · OPENJOT"
  width: 1024
  height: 1024
---

ทุกครั้งที่คุณจ่ายเงินผ่านแอปธนาคารไทย แอปจะเซฟสลิปลงมือถือ [OpenJot](https://trajectonomics.com/th/openjot/) อ่านสลิปพวกนั้นแล้วจดรายจ่ายไว้ให้ คุณจึงไม่ต้องพิมพ์เอง แอปนี้ฟรี เป็น open source และไม่ต้องมีบัญชี

## แอปที่อ่านได้

OpenJot รู้จักแอปธนาคารและวอลเล็ต 20 แอป ทั้งรหัสธนาคารแห่งประเทศไทยและชื่ออัลบั้มของแต่ละแอปอยู่ในทะเบียนของแอป ([`banks.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/banks.rs))

ธนาคาร (17 แอป): K PLUS (กสิกรไทย), SCB, Krungthai NEXT (กรุงไทย), Bualuang mBanking (กรุงเทพ), ttb touch, MyMo (ออมสิน), Krungsri (กรุงศรี), CIMB Thai, UOB, CLICX, Kept, DIME, KKP, GHB ALL, BAAC, TISCO และ LH Bank

วอลเล็ต (3 แอป): TrueMoney Wallet, MAKE by KBank และ Paotang

บางแอปใช้รหัสธนาคารแห่งประเทศไทยร่วมกัน เช่น K PLUS กับ MAKE ซึ่งจะแยกกันด้วยข้อความที่แต่ละแอปพิมพ์บนสลิป และชื่ออัลบั้มช่วยได้ เว้นแต่อัลบั้มนั้นจะใช้ร่วมกับแอปอื่น มีเพียง Krungthai NEXT และ MyMo ที่ใช้อัลบั้มร่วม ([`banks.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/banks.rs))

## สแกนอะไร และเมื่อไหร่

โดยค่าเริ่มต้น OpenJot อ่านเฉพาะอัลบั้มสลิปของแอปธนาคารคุณ ไม่สแกนรูปถ่ายจากกล้อง ภาพหน้าจอ หรือไฟล์ดาวน์โหลด และอัลบั้มร่วมจะปิดไว้จนกว่าคุณจะเปิดเอง ([นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md), [เนื้อหา Play listing](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/release/play-listing.md))

การสแกนครั้งแรกจะย้อนดู 3 เดือน ([`firstScan.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/firstScan.ts)) หลังจากนั้นจะสแกนตอนเปิดหรือกลับเข้าแอป และเว้นอย่างน้อย 10 นาทีระหว่างการสแกนอัตโนมัติแต่ละครั้ง ([`autoScan.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/autoScan.ts)) คุณจะกดสแกนเองก็ได้

## สลิปกลายเป็นรายการได้อย่างไร

1. **QR code** สลิปมี QR code แอปถอดรหัส QR แบบ Slip-Verify ของธนาคารแห่งประเทศไทยและ QR ของ TrueMoney และตรวจ CRC-16 ของโค้ด ([`slip_parser.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/slip_parser.rs))
2. **ข้อความ** ยอด วันที่ ผู้โอน และผู้รับมาจากข้อความภาษาไทยและอังกฤษบนสลิป สลิปไทยใช้ปีพุทธศักราช และตัวแยกข้อความก็อ่านได้ ([`slip_parser.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/slip_parser.rs))
3. **หมวดหมู่** OpenJot มีกฎร้านค้าในตัว 279 ข้อใน [`categorizer.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/categorizer.rs) ดังนั้น 7-Eleven หรือการเติมเงิน BTS ได้หมวดให้เองโดยไม่ต้องช่วย เมื่อคุณแก้หมวดครั้งเดียว OpenJot จำการแก้ไขนั้นไว้ ([`categorizer.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/categorizer.rs))
4. **โอนเข้าบัญชีตัวเอง** เมื่อผู้โอนและผู้รับตรงกับบัญชีหรือชื่อของคุณเอง สลิปนั้นจะถูกทำเครื่องหมายว่าเป็นการโอนเข้าบัญชีตัวเอง ไม่ใช่รายจ่าย ([`slip_parser.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/slip_parser.rs), `detect_self_transfer`)

## อะไรอยู่ในมือถือ และอะไรออกไปได้บ้าง

การอ่านทำบนมือถือ ตัวถอดรหัส QR การอ่านข้อความภาษาอังกฤษด้วย Google ML Kit และตัวอ่านภาษาไทยบนเครื่อง AksonOCR-Lite ทำงานบนเครื่องทั้งหมด และรูปสลิปไม่ถูกส่งออกในขั้นตอนเหล่านี้ ([นโยบายความเป็นส่วนตัว หัวข้อข้อมูลเข้ามาอยู่ในแอปได้อย่างไร](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md#ข้อมูลเข้ามาอยู่ในแอปได้อย่างไร))

สิ่งที่อาจส่งออกจากมือถือระหว่างการอ่านสลิป และรายการอื่นที่ระบุใน[นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md) ได้แก่:

- **สถิติของ ML Kit (ทำงานเมื่อต่อเน็ตและปิดไม่ได้)** ML Kit ส่งสถิติการใช้งานของตัวเองให้ Google เช่น รุ่นมือถือ OpenJot ปิดส่วนนี้ไม่ได้ ([นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md#ตัวชี้วัดของ-google-ml-kit))
- **การอ่านบนคลาวด์ (ปิดไว้จนกว่าจะใส่คีย์)** ถ้าคุณใส่คีย์ API ของ AksonOCR และสลิปยังต้องการข้อความภาษาไทย รูปสลิปนั้นจะถูกส่งไป AksonOCR ถ้าไม่ได้ตั้งคีย์ แอปจะไม่เรียกบริการนี้เลย ([นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md#การอัปโหลดไปยัง-aksonocr-ไม่บังคับ), [`commands.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/commands.rs))
- **ตัวเลือกอื่นที่คุณกดเอง** สถิติการใช้งานแบบไม่ระบุตัวตน (ปิดไว้เป็นค่าเริ่มต้น), การล็อกอินบัญชี (ไม่บังคับ), การส่งความคิดเห็นหรือแชร์สลิปที่เบลอชื่อและเลขบัญชีเมื่อคุณเลือกส่ง และการส่งออก CSV/JSON ล้วนอธิบายไว้ใน[นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md)

## สลิปจ่ายบิลบัตรเครดิต (กำลังมาหลังรุ่น v1.10.0)

ในรุ่นถัดไปหลัง v1.10.0 (`main`) สลิปที่จ่ายบิลบัตรเครดิตจะถูกบันทึกเป็นการโอนเข้าบัตรนั้น เมื่อวอลเล็ตของบัตรเปิดใช้อยู่และชื่อผู้รับตรงกับผู้ออกบัตรเพียงรายเดียว ([ADR 0020 ข้อ 7](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)) จึงไม่ถูกนับเป็นรายจ่ายซ้ำ โดยรายการรูดซื้อแต่ละรายการจะเข้ามาจากใบแจ้งยอดของบัตรแทน ดู[นำเข้าใบแจ้งยอดบัตรเครดิต](/th/blog/guides/import-thai-credit-card-statements/)

อ่านเพิ่มเติม: [ตั้งงบตามวันเงินเดือนออก](/th/blog/guides/budget-from-payday/), [ติดตามทรัพย์สินและรายจ่าย](/th/blog/guides/track-assets-and-expenses/) และ[OpenJot vs เหมียวจด](/th/blog/compare/openjot-vs-meowjot/) ดูแอปเองได้ที่ [OpenJot](/th/openjot/)
