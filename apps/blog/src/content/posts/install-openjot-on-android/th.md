---
title: วิธีติดตั้ง OpenJot แอปจดรายจ่ายฟรีบน Android
description: OpenJot (เดิมชื่อ MooJot) แอปจดรายจ่ายที่อ่านสลิปธนาคารไทยให้เอง ยังไม่เปิดให้ทุกคนโหลดจาก Google Play จึงต้องเข้าร่วมการทดสอบแบบปิดก่อนติดตั้ง พร้อมวิดีโอสอน
type: guide
products: [openjot]
publishedOn: 2026-11-23
updatedOn: 2026-12-11
cover:
  src: /blog/posts/install-openjot-on-android/cover.webp
  alt: 'OpenJot บน Android พร้อมรูปหมูข้างหน้าจอมือถือที่แสดงยอดใช้จ่ายรายเดือนแยกตามหมวดหมู่ ปกเขียนว่า "MooJot", "โอนปุ๊บ มูจดให้ปั๊บ", "Free Android app · reads Thai bank slips"'
  width: 1200
  height: 630
---

[OpenJot](https://trajectonomics.com/th/openjot/) (เดิมชื่อ MooJot) เป็นแอปบันทึกรายจ่ายฟรีและเป็น [open-source](https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot) สำหรับสลิปธนาคารไทย เวลาคุณโอนเงินผ่านแอปธนาคาร แล้วแอปเซฟรูปสลิปลงเครื่อง OpenJot จะอ่านสลิปพวกนั้นแล้วจดรายจ่ายแต่ละรายการพร้อมแยกหมวดหมู่ให้เลย ไม่ต้องสมัครบัญชี และ [บันทึกรายจ่ายของคุณจะอยู่แค่ในเครื่องของคุณ](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md)

ตอนนี้ยังไม่เปิดให้ทุกคนโหลดจาก Google Play จึงต้องเข้าร่วมการทดสอบแบบปิดก่อน และมี [วิดีโอสอนความยาว 2 นาที](https://youtu.be/OIfqAEZv6_M) วิดีโอเป็นภาษาไทยและเผยแพร่ตั้งแต่ตอนแอปยังชื่อ MooJot หน้าจอบางหน้าอาจต่างไปเล็กน้อย ส่วนขั้นตอนด้านล่างนี้ทำตามขั้นตอนการสมัครผู้ทดสอบในปัจจุบัน

<figure>
  <img src="/blog/posts/install-openjot-on-android/steps.webp" alt="ภาพหน้าจอมือถือ 3 หน้า: หน้าจอ Chrome ที่ถามว่าจะดาวน์โหลดไฟล์ moojot-android-arm64.apk ต่อไปหรือไม่ (ไฟล์นี้เปลี่ยนชื่อเป็น openjot-android-arm64.apk แล้ว), หน้าจอ Android ที่ถามว่าจะติดตั้ง moojot หรือไม่ และหน้าแรกของ MooJot ที่มีรูปหมูกับยอดรวมประจำเดือน โดยเบลอรายการธุรกรรมจริงไว้" width="1440" height="1070" loading="lazy" />
  <figcaption>ภาพหน้าจอจากสมัยที่แอปยังชื่อ MooJot: การดาวน์โหลดไฟล์และการติดตั้ง แล้วหน้าจอที่สามคือหน้าจอที่มูแสดงในปัจจุบัน รายการธุรกรรมจริงถูกเบลอไว้</figcaption>
</figure>

## สิ่งที่ต้องมี

มือถือที่ใช้ [Android 7.0 ขึ้นไป แบบ 64-bit](https://trajectonomics.com/th/openjot/) ตอนนี้ยังไม่มีเวอร์ชันสำหรับ iPhone คุณติดตั้ง OpenJot จาก Google Play ได้โดย[สมัครเป็นผู้ทดสอบในหน้า OpenJot](https://trajectonomics.com/th/openjot/#testers) ผู้ทดสอบจะติดตั้ง OpenJot จาก Google Play หลังเข้ากลุ่มทดสอบแล้ว

## 1. เข้าร่วมการทดสอบแบบปิด

ไปที่ [หน้า OpenJot](https://trajectonomics.com/th/openjot/#testers) แล้วสมัครด้วยอีเมลบัญชี Google ที่ใช้ในมือถือของคุณ จากนั้นจะมี 2 ขั้นตอนให้ทำ:

1. เข้ากลุ่มผู้ทดสอบ
2. เป็นผู้ทดสอบใน Google Play

ทั้ง 2 ขั้นตอนใช้บัญชี Google เดียวกัน

## 2. ติดตั้งจาก Google Play

เมื่อเป็นผู้ทดสอบแล้ว ให้ติดตั้ง OpenJot จาก Google Play ด้วยบัญชี Google เดียวกัน

## 3. เปิดแอปแล้วให้มูอ่านสลิป

หน้าแนะนำตอนเปิดแอปครั้งแรกจะให้เลือกภาษา, แสดงให้ดูว่าข้อมูลอะไรบ้างที่เก็บไว้ในเครื่อง และถามว่าจะแชร์สถิติการใช้งานแบบไม่ระบุตัวตนไหม ซึ่งสวิตช์นี้ [ปิดอยู่จนกว่าคุณจะกดเปิดเอง](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md#สถิติการใช้งานแบบไม่ระบุตัวตน) จากนั้นเลือกธีม แล้วกดอนุญาตให้ OpenJot เข้าถึงรูปภาพของคุณ

กด **เริ่มจดเลย** ในหน้าสุดท้าย มูจะอ่านสลิปจากอัลบั้มของแอปธนาคารย้อนหลัง 3 เดือน แล้วสรุปยอดรวมของเดือนนี้ขึ้นมาให้เอง

## การอัปเดต

ผู้ทดสอบจะได้เวอร์ชันใหม่ผ่าน Google Play ด้วยบัญชี Google เดียวกับที่ใช้สมัคร ข้อมูลที่จดไว้จะยังอยู่ครบ ยกเว้น OpenJot 1.7.0 ที่เปลี่ยนชื่อแพ็กเกจ จึงติดตั้งเป็นแอปใหม่แยกจากเดิมและเริ่มต้นแบบว่างเปล่า แอปเดิมยังเก็บรายการไว้จนกว่าคุณจะถอนการติดตั้ง และส่งออกเก็บไว้ก่อนได้ที่ มูของฉัน → สำรองข้อมูลและ OCR ออฟไลน์ → ส่งออก & สำรองข้อมูล → ส่งออก JSON

## อะไรบ้างที่ถูกส่งออกจากเครื่อง

รายการบันทึก ยอดเงิน และรูปสลิปของคุณไม่ได้ถูกส่งออกไปไหน ในการอ่านสลิป OpenJot ใช้ Google ML Kit บนมือถือ ซึ่งตัว ML Kit เองจะส่งข้อมูลการใช้งานของตัวมันให้ Google เช่น รุ่นมือถือของคุณ โดย OpenJot ไม่สามารถปิดส่วนนี้ได้ ใน [นโยบายความเป็นส่วนตัว](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.th.md#ตัวชี้วัดของ-google-ml-kit) มีระบุรายการที่ถูกส่งไปไว้ทั้งหมด

ถ้าเจอขั้นตอนไหนที่ไม่ตรงกับมือถือของคุณ [เปิด issue แจ้งเราได้เลย](https://github.com/trajectonomics/trajectonomics/issues/new/choose) แล้วเราจะแก้คู่มือให้

ใช้เหมียวจดอยู่? อ่าน[บทความเทียบ OpenJot vs เหมียวจด](/th/blog/compare/openjot-vs-meowjot/) แล้วดู[หน้า OpenJot](/th/openjot/)
