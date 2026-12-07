---
title: นำเข้าใบแจ้งยอดบัตรเครดิตไทยจาก PDF โดยไม่นับยอดบิลซ้ำ
description: OpenJot นำเข้าใบแจ้งยอด PDF จาก KBank, CardX (SCB), KTC, Krungsri, Bangkok Bank, ttb, UOB และ AEON เปิดไฟล์ที่ตั้งรหัสผ่านไว้บนมือถือ และไม่นับยอดชำระบิลซ้ำ บทความนี้อธิบายว่าทำงานอย่างไร
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/import-thai-credit-card-statements/cover.webp
  alt: ภาพประกอบสีเข้มของบัตรเครดิตที่มีรูปกุญแจ และแผ่นใบแจ้งยอดรายการอยู่ด้านหลัง ข้อความบนท้องฟ้าด้านบนคือ "Credit Card PDF Import" กับคำว่า "GUIDE · OPENJOT"
  width: 1024
  height: 1024
---

ใบแจ้งยอดบัตรเครดิตมีรายการซื้อทุกรายการบนบัตร และสลิปจากธนาคารแสดงการชำระที่ปิดยอดบิล ถ้าใส่ทั้งสองอย่างด้วยมือ ยอดบิลจะถูกนับสองครั้ง [OpenJot](https://trajectonomics.com/th/openjot/) นำเข้าใบแจ้งยอด PDF และทำให้ไม่เกิดการนับซ้ำ

## ผู้ออกบัตรที่อ่านได้

ตัวนำเข้ารู้จักผู้ออกบัตร 8 ราย โดยแต่ละรายมีวอลเล็ตบัตรของตัวเอง ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs) ส่วน `Issuer::ALL`, [`cards.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/cards.rs))

- บัตรเครดิตกสิกรไทย (KBank)
- CardX (SCB)
- KTC
- บัตรเครดิตกรุงศรี
- บัตรเครดิตกรุงเทพ
- บัตรเครดิตทีทีบี (ttb)
- บัตรเครดิต UOB
- AEON

วอลเล็ตบัตรแต่ละใบเริ่มต้นในสถานะปิด การนำเข้าใบแจ้งยอดของผู้ออกรายนั้นจะเปิดวอลเล็ตนั้น ([ADR 0020 ข้อ 6](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md))

## นำเข้าไฟล์ PDF

ในแอปให้เลือก **นำเข้าใบแจ้งยอดบัตร** แล้วเลือกไฟล์ PDF ด้วยตัวเลือกไฟล์ของ Android ตัวเลือกนี้ส่งให้ OpenJot เฉพาะไฟล์นั้นไฟล์เดียว แอปจึงไม่ต้องเข้าถึงรูปภาพในมือถือเพื่ออ่านไฟล์นี้ ([นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md))

## PDF ที่ตั้งรหัสผ่าน

ใบแจ้งยอดหลายรายตั้งรหัสผ่านไว้ ให้กรอกในช่อง **รหัสใบแจ้งยอด** ข้อความใต้ช่องบอกว่าใช้เปิด PDF นี้ครั้งเดียวและไม่ถูกบันทึก ส่วนหลังบ้านก็รับประกันแบบเดียวกัน คือรหัสผ่านใช้ในการเรียกครั้งนั้นเท่านั้น และไม่ถูกเขียนลงฐานข้อมูล บันทึก หรือรายงานการนำเข้า ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs)) PDF ถูกถอดรหัสบนมือถือ และถ้ารหัสผิด แอปจะแจ้งกลับมาแทนที่จะเดา

## ทุกบรรทัดลงที่บัตรใบนั้น

แต่ละรายการซื้อจะถูกบันทึกเป็นรายจ่ายบนวอลเล็ตของบัตรผู้ออกรายนั้น แต่ละบรรทัดมีลายนิ้วมือของตัวเอง ดังนั้นเมื่อนำเข้าใบแจ้งยอดเดิมซ้ำ แอปจะพบบรรทัดที่มีอยู่แล้ว และจะไม่เขียนซ้ำ ([ADR 0020 ข้อ 6](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md))

## ทำไมยอดบิลไม่ถูกนับซ้ำ

ใบแจ้งยอดมีสองชนิดของบรรทัด รายการซื้อคือรายจ่าย ส่วนบรรทัดชำระคือการจ่ายบิลที่ธนาคารโอนไปแล้ว

OpenJot จับคู่สองอย่างนี้เข้าด้วยกัน สลิปจากธนาคารที่ชำระบัตรจะถูกบันทึกเป็นการโอนเข้าบัตร เมื่อวอลเล็ตของบัตรเปิดใช้อยู่และชื่อผู้รับตรงกับผู้ออกบัตรเพียงรายเดียว ([ADR 0020 ข้อ 7](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)) เมื่อบรรทัดชำระในใบแจ้งยอดมาถึง บรรทัดนั้นจะถูกดูดซับเข้ากับการโอนนั้น แทนที่จะเขียนซ้ำ ([ADR 0020 ข้อ 6](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)) ถ้าสลิปจากธนาคารยังไม่มาถึง การชำระจะถูกบันทึกเป็นรายการจองไว้ก่อน และสลิปที่จ่ายจะถูกจับคู่กับรายการจองนั้น ไม่ถูกเขียนซ้ำ ([ADR 0020 ข้อ 7](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md))

ผลคือรายการซื้อถูกนับครั้งเดียวในฐานะรายจ่าย และการชำระบิลย้ายเงินไปยังบัตร แทนที่จะเพิ่มค่าใช้จ่ายอีกครั้ง

## ฟรี และอยู่ในมือถือ

ราคาของ OpenJot คือ "ฟรีทุกฟีเจอร์ ไม่มีโฆษณา" ตามตาราง[เทียบกับเหมียวจด](/th/blog/compare/openjot-vs-meowjot/) ซึ่งระบุว่าการนำเข้าใบแจ้งยอดบัตรเครดิตเป็นฟีเจอร์ของแพ็กเกจ Gold ในเหมียวจด ใบแจ้งยอดถูกอ่านบนมือถือ และฐานข้อมูลอยู่บนเครื่องนั้น ([นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md))

อ่านเพิ่มเติม: [บันทึกสลิปธนาคารไทยอัตโนมัติ](/th/blog/guides/auto-track-thai-bank-slips/), [ตั้งงบตามวันเงินเดือนออก](/th/blog/guides/budget-from-payday/) และ[ติดตามทรัพย์สินและรายจ่าย](/th/blog/guides/track-assets-and-expenses/) ดูแอปเองได้ที่ [OpenJot](/th/openjot/)
