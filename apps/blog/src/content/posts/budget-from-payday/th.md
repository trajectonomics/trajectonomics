---
title: ตั้งงบตามวันเงินเดือนออก ไม่ต้องเริ่มวันที่ 1
description: วันเริ่มเดือนของ OpenJot ตั้งได้ตั้งแต่วันที่ 1 ถึง 28 ดังนั้นเงินเดือนออกวันที่ 25 รอบงบก็คือวันที่ 25 ถึง 24 บทความนี้อธิบายว่านับรอบแบบนี้อย่างไร และยอดใช้ได้ต่อวันคำนวณตามรอบอย่างไร
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/budget-from-payday/cover.webp
  alt: ภาพประกอบสีเข้มของหน้าปัดงบและแท่งการใช้จ่ายสามแท่ง ข้อความบนท้องฟ้าด้านบนคือ "Budget From Payday" กับคำว่า "GUIDE · OPENJOT"
  width: 1024
  height: 1024
---

งบส่วนใหญ่มักเริ่มนับจากวันที่ 1 แต่เงินของคุณอาจไม่ได้เป็นแบบนั้น ถ้าเงินเดือนออกวันที่ 25 งบที่รีเซ็ตวันที่ 1 จะตัดรอบเงินเดือนหนึ่งรอบเป็นสองส่วน [OpenJot](https://trajectonomics.com/th/openjot/) ให้วันเริ่มเดือนเป็นวันใดก็ได้ตั้งแต่วันที่ 1 ถึง 28 เพื่อให้งบตามวันเงินเดือนออก คุณตั้งครั้งเดียวตอนทำการตั้งค่าเริ่มต้นหรือในหน้าการตั้งค่า แล้วช่วงเวลาที่แอปแสดงก็จะตามค่านั้น

เพดานอยู่ที่ 28 เพราะวันที่นั้นมีทุกเดือน ค่า 29, 30 หรือ 31 จะถูกปรับเป็น 28 ทั้งในแอปและในส่วนหลังบ้าน ([`period.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/period.ts), [`analytics.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/analytics.rs))

## การนับรอบที่ไม่ใช่วันที่ 1

สมมติว่าเงินเดือนออกวันที่ 25 รอบของคุณจะเริ่มวันที่ 25 ของเดือนหนึ่งและจบวันที่ 24 ของเดือนถัดไป คอมเมนต์ในโค้ดให้ตัวอย่างเดียวกัน คือเมื่อวันเริ่มเดือนเป็นวันที่ 25 ช่วง 25 ต.ค. ถึง 24 พ.ย. 2026 จะใช้คีย์ `2026-10` ซึ่งเป็นเดือนปฏิทินที่รอบเริ่มต้น ([`period.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/period.ts))

ส่วนหลังบ้านคำนวณแบบเดียวกัน วันที่ที่มาก่อนวันเริ่มเดือนจะนับเป็นของรอบก่อนหน้า และแต่ละรอบจบในวันก่อนรอบถัดไปเริ่ม ([`compute_month_period_on` ใน `analytics.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/analytics.rs))

## ยอดใช้ได้ต่อวันคำนวณตามรอบอย่างไร

การ์ดงบในหน้าสรุปจะแสดง **ใช้ได้/วัน** คือเงินที่ยังเหลือในงบ หารด้วยจำนวนวันที่ยังเหลือในรอบ ส่วนหลังบ้านนับแบบนี้ ([`analytics.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/analytics.rs) ส่วนงบ):

- `total_days` คือความยาวของรอบนั้นเอง ไม่ใช่ความยาวของเดือนปฏิทิน
- `elapsed_days` นับวันนี้รวมเข้าไปด้วย และ `days_remaining` เท่ากับ `total_days` ลบ `elapsed_days`
- ยอดต่อวันคือเงินที่เหลือหารด้วย `days_remaining` ถ้าเป็นวันสุดท้ายของรอบ จะแสดงเงินที่เหลือทั้งหมด

ตัวเลขนี้จึงอิงรอบที่คุณได้รับเงิน และความยาวของมันเปลี่ยนตามรอบ ตัวอย่าง งบ 10,000 บาทสำหรับรอบ 25 ต.ค. ถึง 24 พ.ย. มี 31 วัน วันที่ 1 พ.ย. ผ่านไป 8 วัน จึงเหลือ 23 วัน ถ้าใช้ไปแล้ว 3,000 บาท 7,000 ÷ 23 ได้ประมาณ 304 บาทต่อวัน นี่คือการคำนวณจากสูตรข้างบน ไม่ใช่ภาพหน้าจอที่แอปแสดง

หน้าจอคือ [`SummaryView.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/components/SummaryView.svelte) ซึ่งการ์ดแสดงช่อง "ใช้ได้/วัน"

## ค่าใช้จ่าย

รอบงบที่กำหนดวันเองเป็นฟรีใน OpenJot ตารางเทียบระบุ "Custom month start" ว่าฟรี ([OpenJot vs เหมียวจด](/th/blog/compare/openjot-vs-meowjot/) ตรวจเมื่อ 24 พ.ย. 2026) และบทความเดียวกันบอกว่าเหมียวจดเก็บรอบเดือนที่กำหนดเองไว้ในแพ็กเกจ Silver

## วิธีตั้งค่า

1. เปิดการตั้งค่าเริ่มต้นแล้วหา **วันเริ่มเดือน** หรือเปิดหน้าการตั้งค่า คำแนะนำในหน้าตั้งค่าเริ่มต้นเขียนว่า "วันที่เดือนของคุณเริ่ม เช่นวันเงินเดือนออก" ตัวปรับค่าหยุดที่ 1 และ 28 ([`Onboarding.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/components/Onboarding.svelte))
2. เลือกวันเงินเดือนออกของคุณ แล้วดูป้ายรอบบนหน้าแรก ถ้าวันเริ่มไม่ใช่ 1 ป้ายจะแสดงช่วงวันเป็นภาษาอังกฤษ เช่น "25 Oct - 24 Nov" แทนชื่อเดือน ([`+page.svelte`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/routes/+page.svelte), [`period.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/period.ts))

อ่านเพิ่มเติม: [ติดตั้ง OpenJot บน Android](/th/blog/guides/install-openjot-on-android/), [ติดตามทรัพย์สินและรายจ่าย](/th/blog/guides/track-assets-and-expenses/), [บันทึกสลิปธนาคารไทยอัตโนมัติ](/th/blog/guides/auto-track-thai-bank-slips/) และ[นำเข้าใบแจ้งยอดบัตรเครดิต](/th/blog/guides/import-thai-credit-card-statements/) ดูแอปเองได้ที่ [OpenJot](/th/openjot/)
