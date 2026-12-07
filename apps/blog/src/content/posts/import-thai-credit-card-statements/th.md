---
title: นำเข้าใบแจ้งยอดบัตรเครดิตไทยจาก PDF บน Android ฟรี
description: OpenJot นำเข้าใบแจ้งยอด PDF ที่ตั้งรหัสผ่านจาก KBank, CardX (SCB), KTC, Krungsri, Bangkok Bank, ttb, UOB และ AEON บนมือถือโดยตรง ไม่เก็บรหัสผ่าน และไม่บันทึกซ้ำเมื่อนำเข้าไฟล์เดิม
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

การรูดบัตรเครดิตไม่มีสลิปโอนเงินทีละรายการเหมือนการโอนผ่านแอปธนาคาร แต่จะได้เป็นไฟล์ e-Statement แบบ PDF รายเดือนแทน [OpenJot](https://trajectonomics.com/th/openjot/) นำเข้าใบแจ้งยอด PDF เหล่านั้นบนมือถือได้ฟรี ไม่ต้องสมัครบัญชี และไม่มีค่ารายเดือน

## ผู้ออกบัตรที่อ่านได้

ตัวนำเข้ารู้จักผู้ออกบัตรไทย 8 ราย ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs) ส่วน `Issuer::ALL`):

- บัตรเครดิตกสิกรไทย (KBank)
- CardX (SCB)
- KTC
- บัตรเครดิตกรุงศรี
- บัตรเครดิตกรุงเทพ
- บัตรเครดิตทีทีบี (ttb)
- บัตรเครดิต UOB
- AEON

## นำเข้าไฟล์ PDF

ในแอปให้เลือก **นำเข้าใบแจ้งยอดบัตร** แล้วเลือกไฟล์ PDF ด้วยตัวเลือกไฟล์ของ Android ตัวเลือกนี้ส่งให้ OpenJot เฉพาะไฟล์นั้นไฟล์เดียว แอปจึงไม่ต้องเข้าถึงรูปภาพในมือถือเพื่ออ่านไฟล์นี้ ([นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md))

## PDF ที่ตั้งรหัสผ่าน

ใบแจ้งยอดหลายรายตั้งรหัสผ่านไว้ ให้กรอกในช่อง **รหัสใบแจ้งยอด** ข้อความใต้ช่องบอกว่าใช้เปิด PDF นี้ครั้งเดียวและไม่ถูกบันทึก ส่วนหลังบ้านก็รับประกันแบบเดียวกัน คือรหัสผ่านใช้ในการเรียกครั้งนั้นเท่านั้น และไม่ถูกเขียนลงฐานข้อมูล บันทึก หรือรายงานการนำเข้า ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs)) PDF ถูกถอดรหัสบนมือถือ และถ้ารหัสผิด แอปจะแจ้งกลับมาแทนที่จะเดา

## นำเข้าซ้ำก็ไม่เขียนรายการซ้ำ

แต่ละบรรทัดที่นำเข้าจะมีลายนิ้วมือของตัวเอง ดังนั้นเมื่อนำเข้าใบแจ้งยอด PDF ไฟล์เดิมซ้ำ แอปจะข้ามรายการที่มีอยู่แล้วและไม่เขียนซ้ำ ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs))

## วิธีเลี่ยงการนับยอดชำระบิลซ้ำ

ในรุ่น **v1.10.0** รายการจากใบแจ้งยอดจะถูกบันทึกลงในบัญชีธนาคารของผู้ออกบัตร ดังนั้นหากคุณสแกนสลิปจ่ายบิลบัตรเครดิตจากธนาคารเข้ามาด้วย ให้ทำเครื่องหมายสลิปจ่ายบิลนั้นเป็นการโอนหรือไม่นับเป็นรายจ่าย เพื่อไม่ให้นับซ้ำกับยอดรูดซื้อทีละรายการ

ในรุ่นถัดไป **หลัง v1.10.0** (`main`) ผู้ออกบัตรแต่ละรายจะมีวอลเล็ตบัตรเครดิตแยกของตัวเอง ([`cards.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/cards.rs), [ADR 0020](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)) โดยสลิปจ่ายบิลบัตรเครดิตจากธนาคารจะถูกบันทึกเป็นการโอนเข้าวอลเล็ตบัตรและจับคู่กับบรรทัดชำระในใบแจ้งยอดอัตโนมัติ ทำให้ไม่นับยอดบิลซ้ำ

## ฟรี และอยู่ในมือถือ

ราคาของ OpenJot คือ "ฟรีทุกฟีเจอร์ ไม่มีโฆษณา" ตามตาราง[เทียบกับเหมียวจด](/th/blog/compare/openjot-vs-meowjot/) ซึ่งระบุว่าการนำเข้าใบแจ้งยอดบัตรเครดิตเป็นฟีเจอร์ของแพ็กเกจ Gold ในเหมียวจด ใบแจ้งยอดถูกอ่านบนมือถือ และฐานข้อมูลอยู่บนเครื่องนั้น ([นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md))

อ่านเพิ่มเติม: [บันทึกสลิปธนาคารไทยอัตโนมัติ](/th/blog/guides/auto-track-thai-bank-slips/), [ตั้งงบตามวันเงินเดือนออก](/th/blog/guides/budget-from-payday/) และ[ติดตามทรัพย์สินและรายจ่าย](/th/blog/guides/track-assets-and-expenses/) ดูแอปเองได้ที่ [OpenJot](/th/openjot/)
