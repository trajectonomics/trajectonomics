# Thai copy for trajectonomics.com: review and rewrite

Scope: the Thai org home (`/`), OpenRetire (`/openretire/`) and OpenJot (`/openjot/`), including the shared header, footer, cookie card and the live demo frame. The data site (`apps/data`) has no Thai, so nothing there changes. Method: `visual-first` clarify pass plus `DESIGN_PRINCIPLES.md`. Every string was read where it renders, in the live 360px and 1280px screenshots.

**How the line breaks were checked.** I rendered the candidate hero copy at 360px in Noto Sans Thai, the face the screenshots use, with the live sizes (h1 36px, subline 16px). First I calibrated the width until the current subline broke exactly as it does live (4 lines, first line ending at "ของ"). Renders: `review-thai/render/hero-360.png`, `more-360.png`, `org-360.png`.

**First-screen words, before → after** (Thai word segmenter, `Intl.Segmenter("th")`, `review-thai/count.ts`):

| Screen at 360px | Before | After |
|---|---|---|
| OpenRetire hero | 56 | 30 |
| OpenJot hero | 54 | 44 |
| Home hero | 35 | 34 |
| Cookie card (every page) | 33 | 26 |

At 360px the OpenRetire headline goes from 3 lines to 2 and the subline from 4 lines to 2.

---

## 1. The 10 worst Thai strings

| # | Where | Current | Why it is bad |
|---|---|---|---|
| 1 | `th.ts` `heroHeadingPrefix` + `heroHeadingAccent` (and `documentTitle`, `shareCaption`) | ซอฟต์แวร์จำลองการเงิน / สำหรับเดสก์ท็อป | A word-for-word copy of "Financial simulation software for your desktop". Nobody in Thailand says or searches "จำลองการเงิน": it is engineering jargon. "ซอฟต์แวร์" and "เดสก์ท็อป" are two transliterations in five words. It never says "retirement", the one word the visitor came for. On a phone it takes 3 lines. |
| 2 | `th.ts` `heroSubline` | จำลองการเงินโอเพนซอร์สฟรีบนเดสก์ท็อปของคุณ — ข้อมูลอยู่บนเครื่อง ไม่ต้องสร้างบัญชี ไม่ต้องสมัครสมาชิก และยังใช้ได้ผ่าน traj CLI กับสกิล AI | 4 lines on a phone. It uses the English em dash, which is not Thai punctuation. In Thai, "ไม่ต้องสร้างบัญชี ไม่ต้องสมัครสมาชิก" says "no sign-up" twice, because "no subscriptions" (no monthly fee) came out as "no membership sign-up". "ของคุณ" copies "your", and Thai drops it. "traj CLI กับสกิล AI" is developer jargon on a page for a 40-year-old office worker. |
| 3 | `th-sections.ts` `featureCopies[3]` | รันบนเดสก์ท็อป โดยเก็บบัญชีไว้ในไฟล์เดียวบนเครื่องคุณ ไม่ต้องสร้างบัญชี ไม่ผูกกับคลาวด์ ไม่ต้องสมัครสมาชิก | "บัญชี" means two different things in one sentence. As "ledger" it reads "we keep your account in a file… no need to create an account". "ไม่ผูกกับคลาวด์" is a literal copy of "no cloud lock-in", and "รัน" is developer slang. Across the pages "บัญชี" carries three meanings: ledger, user account and bank account. |
| 4 | `th-sections.ts` `featureTitles[2]` "ให้ผลแน่นอน" and `faqQuestions[7]` | ให้ผลแน่นอน / ให้ผลแน่นอน หมายความว่าอย่างไร | This translates "deterministic", but a Thai reader on a finance page hears "guaranteed returns", which is the wording of an investment scam. It is the most dangerous mistranslation on the site. |
| 5 | `th-sections.ts` `featureCopies[0]` | ทุกการคาดการณ์ การเปรียบเทียบ และผล FI มาจากเอนจิน traj — ตรวจวันที่ตั้งต้น เวอร์ชัน และสถานการณ์ใน JSON ได้ทุกเมื่อ | It is made of engine words: "ผล FI", "เอนจิน traj", "JSON", "สถานการณ์" for *scenario*. It is also wrong: "as-of date" became "วันที่ตั้งต้น" (start date), which is a different idea. The right word is วันที่ของข้อมูล. |
| 6 | `th.ts` `heroDownloadSoon`, `factTexts[0]`; `th-sections.ts` `ctaLede`, `faqAnswers[0]`, `agentsLede` | ลิงก์ดาวน์โหลดเร็วๆ นี้ / ลิงก์ดาวน์โหลดแอปเดสก์ท็อปจะมาเร็วๆ นี้ ลองพรีวิวด้านบน… | "The link will come" is copied from "download link coming soon". A Thai speaker says ดาวน์โหลดได้เร็วๆ นี้, because the app comes, not the link. The phrase appears 5 times. "พรีวิว" breaks as "ลองพรี / วิวด้านบน" on a phone (see the 360px full shot). |
| 7 | `th-sections.ts` `featureTitles[1]` "ภาษีเมื่อคุณขอ", plus `featureCopies[1]`, `faqAnswers[6]`, `footerDisclaimer` | ภาษีเมื่อคุณขอ / ระบบคำนวณภาษีเมื่อคุณขอเท่านั้น | A word-for-word copy of "Tax on request". "ระบบ…" (the system…) as the subject is a classic translation tell: Thai copy names the app, or no subject at all. |
| 8 | `th-consent.ts` `consentText` (every page, covers the hero on a phone) | ขออนุญาตตั้งคุกกี้ที่เก็บรหัสสุ่ม เพื่อแยกผู้ที่กลับมาจากผู้มาใหม่ได้ไหม คุกกี้นี้มีอายุหกเดือนและไม่เก็บข้อมูลอื่น | It follows the English "May we…?" shape, with ได้ไหม hung on the end of a long clause. "ตั้งคุกกี้" copies "set a cookie", and "หกเดือน" is spelled out. It breaks as "ผู้ / มาใหม่" at 360px. |
| 9 | `th-org.ts` `heroSubline` (home, first screen) | เราทำเครื่องมือการเงินฟรี โอเพนซอร์ส ข้อมูลเก็บอยู่ในเครื่องคุณ ตัวเลขเดิมได้คำตอบเดิมเสมอ | "เครื่องมือการเงิน" copies "money tools". To Thai ears both products are แอป. "ตัวเลขเดิมได้คำตอบเดิมเสมอ" means nothing without the contrast it is drawing (not an AI guess). A reader thinks "of course it does". |
| 10 | Terms that change from page to page | demo: ตัวอย่างแอป / พรีวิว / ลองใช้แอปจริง / ลองตัวอย่างแอป / ลองใช้ตัวอย่างแอป / ตัวอย่าง OpenJot · store: Google Play / Play Store · full screen: เต็มหน้า / เต็มหน้าจอ · net worth: มูลค่าสุทธิ / ความมั่งคั่งสุทธิ · features: คุณสมบัติ / ฟีเจอร์ · questions: "?" on OpenJot, none on OpenRetire; อย่างไร / ยังไง | One idea gets six names. "Play Store" and "Google Play" sit in the same hero. "คุณสมบัติ" is the textbook word for "features", while OpenJot already says "ฟีเจอร์". |

Also translated word for word, and fixed in the table below: "โดนัทแยกตามหมวด" (a donut chart, which reads as a doughnut), "ค่าเริ่มต้นจะไม่เปิด…" ("the default will not open…"), "เอกสารประกอบ", and "รุ่นที่เผยแพร่" (in Thai, รุ่น is a phone model, not a release).

**Already natural, kept as they are:** เห็นตัวเลขก่อน / ค่อยตัดสินใจ · โอนปุ๊บ / OpenJot จดให้ปั๊บ · เรื่องเงิน เป็นเรื่องของคุณ · เงินฉันไปไหนหมด · ช่วยพา OpenJot ขึ้น Google Play · รู้ว่าหยุดทำงานได้เมื่อไหร่ · ได้รับอีเมลแล้ว เหลืออีก 2 ขั้นตอน.

---

## 2. OpenRetire: headline and subline

The headline is two spans: `heroHeadingPrefix` (white) and `heroHeadingAccent` (orange, on its own line). Each must fit on one line at 360px, which is about 14 Thai letters at 36px. All three options below were rendered: each takes **2 headline lines and 2 subline lines** at 360px (`render/hero-360.png`).

### Option A: the question people ask (my pick)

- **TH:** เงินพอเกษียณไหม / **เช็กได้ฟรี**
- **TH subline:** แอปวางแผนเกษียณบนคอมพิวเตอร์ ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่
- **EN:** Enough to retire? / **Find out for free.**
- **EN subline:** A retirement planner for your desktop. Enter your savings and spending, and see when you can stop working.

### Option B: names the category

- **TH:** วางแผนเกษียณ / **ฟรี บนคอมพิวเตอร์**
- **TH subline:** ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่ ข้อมูลอยู่ในเครื่องคุณ ไม่ต้องสมัคร
- **EN:** Plan your retirement / **free, on your desktop.**
- **EN subline:** Enter your savings and spending, and see when you can stop working. Your data stays on your computer, with no sign-up.

### Option C: leads with the answer

- **TH:** เกษียณได้ตอนไหน / **ให้ตัวเลขตอบ**
- **TH subline:** แอปวางแผนเกษียณฟรีบนคอมพิวเตอร์ คำนวณจากเงินเก็บและรายจ่ายจริงของคุณ ไม่ได้ให้ AI เดา
- **EN:** When can you retire? / **Let your numbers answer.**
- **EN subline:** A free retirement planner for your desktop. It works from your real savings and spending, not an AI guess.

**Pick: A.** "เงินพอเกษียณไหม" is the exact worry of a salaried Thai aged 30 to 50, in the words they would say it. It is also true to what the app computes: the stop-working date is the date your money is enough. The subline then sets the category (แอปวางแผนเกษียณ), the platform (บนคอมพิวเตอร์) and the promise. "Free" is said once, in the orange accent. The page title and the home card use the same question, so the visitor meets one message everywhere.

Caveat for the owner: until the download is live, "เช็กได้ฟรี" stretches the truth a little, because the demo in the hero runs on sample data, not the visitor's own numbers. To avoid even that, ship B now and switch to A the day the download goes live. Both fit the same layout.

The hero keeps one action, `heroDownloadSoon` = **ดาวน์โหลดได้เร็วๆ นี้**. Put a no-break space (U+00A0) between ๆ and นี้, or the button can wrap to start a line with "นี้". The live demo directly below is the second way in.

### Title, description and share card

| Key | TH | EN |
|---|---|---|
| `th.ts` / `en.ts` `documentTitle` | OpenRetire — แอปวางแผนเกษียณฟรี บนคอมพิวเตอร์ | OpenRetire — free retirement planner for your desktop |
| `description` | OpenRetire แอปวางแผนเกษียณฟรีบนคอมพิวเตอร์ ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่ จะให้คำนวณภาษีเงินได้ด้วยก็ได้ ข้อมูลอยู่ในเครื่องคุณ ไม่ต้องสมัคร ดาวน์โหลดได้เร็วๆ นี้ | OpenRetire is a free retirement planner for your desktop. Enter your savings and spending and see when you can stop working, with Thai income tax if you want it. Your data stays on your computer, with no sign-up. Download coming soon. |
| `shareCaption` (drawn on the share image) | แอปวางแผนเกษียณฟรี บนคอมพิวเตอร์ | Free retirement planner for your desktop |

Drop "ดาวน์โหลดได้เร็วๆ นี้ / Download coming soon" from the description on launch day. "แอปวางแผนเกษียณ" and "รายรับรายจ่าย" (on OpenJot) are the phrases Thai people actually type into a search box.

---

## 3. Full string table

Legend: **keep** = no change. **delete** = the owner's cuts, or a string with nothing left to say once they are made. The EN column is filled only where the meaning changes; elsewhere the English twin stays.

### 3a. Shared on OpenRetire and OpenJot: header, cookie card, product footer (`th.ts`, `th-consent.ts`, `th-sections.ts`)

| Key | Current TH | Proposed TH | New EN | Note |
|---|---|---|---|---|
| th.ts `languageName` | ไทย | keep | | |
| th.ts `languageSwitchLabel` | ไทย | keep | | The menu's `aria-label` reuses this, so a screen reader hears "ไทย" rather than "ภาษา". See §5. |
| th.ts `docsLink` | เอกสาร | keep | | The docs are English CLI and developer docs, and for those "เอกสาร" is the right word. |
| th.ts `blogLink` | บล็อก | keep | | |
| th.ts `dataLink` | ข้อมูล | keep | | Vague (it also means "your data"), but the data site is English-only. Revisit when it gets Thai. |
| th.ts `openretireLink`, `openjotLink` | OpenRetire, OpenJot | keep | | |
| th.ts `repoLinkLabel` | ดาวบน GitHub | keep | | |
| th-consent.ts `consentLabel` | ตั้งค่าคุกกี้ | keep | | |
| th-consent.ts `consentText` | ขออนุญาตตั้งคุกกี้ที่เก็บรหัสสุ่ม เพื่อแยกผู้ที่กลับมาจากผู้มาใหม่ได้ไหม คุกกี้นี้มีอายุหกเดือนและไม่เก็บข้อมูลอื่น | ขอเก็บคุกกี้รหัสสุ่ม 1 ตัว ไว้นับผู้เข้าชมซ้ำ หมดอายุใน 6 เดือน และไม่เก็บข้อมูลอื่น | | Same claim, 2 lines at 360px, and it breaks at a space. |
| th-consent.ts `consentAllow` / `consentDecline` | อนุญาต / ไม่อนุญาต | keep | | |
| th-consent.ts `footerCookieLink` | ตั้งค่าคุกกี้ | keep | | |
| th-sections.ts `footerTagline` | เครื่องมือการเงินฟรี โอเพนซอร์ส OpenRetire และ OpenJot | แอปการเงินฟรีและโอเพนซอร์ส: OpenRetire และ OpenJot | Free, open-source money apps: OpenRetire and OpenJot. | |
| th-sections.ts `footerProductLabel` | ผลิตภัณฑ์ | keep | | |
| th-sections.ts `footerSourceLabel` | โอเพนซอร์ส | keep | | |
| th-sections.ts `footerHelpLabel` | ช่วยเหลือ | keep | | |
| th-sections.ts `footerDocsLink` | เอกสารประกอบ | เอกสารทั้งหมด | All docs | Must read differently from the header's "เอกสาร" (dictionary rule). "เอกสารประกอบ" is a translation word. |
| th-sections.ts `footerCliDocsLink` | เอกสาร CLI | **delete** | | CLI. |
| th-sections.ts `footerInstallLink` | การติดตั้ง | **delete** | | Links to the CLI install page. |
| th-sections.ts `footerPrivacyLink` | ความเป็นส่วนตัว | keep | | |
| th-sections.ts `footerCliRepo` | traj CLI บน GitHub | **delete** | | CLI. |
| th-sections.ts `footerSkillsRepo` | สกิลบน GitHub | **delete** | | AI skills. |
| th-sections.ts `footerIssues` | แจ้งบั๊ก | keep | | Point it at the repository's issues, not `apps/cli`. |
| th-sections.ts `footerReleases` | รุ่นที่เผยแพร่ | **delete**; when desktop releases exist: เวอร์ชันทั้งหมด | All versions | It links to CLI releases. In Thai, รุ่น means a phone model. |
| th.ts `factLabels` | แอปเดสก์ท็อป · สกุลเงิน · CLI และเอเจนต์ | แอปบนคอมพิวเตอร์ · สกุลเงิน · ภาษาในแอป | Desktop app · Currency · App language | The third fact is new: see the next row. |
| th.ts `factTexts` | ลิงก์ดาวน์โหลดเร็วๆ นี้ ทำงานบนเครื่องคุณ · ตอนนี้ใช้ได้เฉพาะเงินบาท · ใช้ได้วันนี้: traj CLI (…100 MB) และสกิล… | ดาวน์โหลดได้เร็วๆ นี้ ทำงานในเครื่องคุณ · ตอนนี้ใช้ได้แค่เงินบาท · หน้าจอในแอปยังเป็นภาษาอังกฤษ | Download coming soon. Runs on your computer. · Thai baht only, for now. · The app's screens are in English for now. | The CLI fact goes. The Dashboard UI is English (`apps/web` has about 50 Thai strings, nearly all parsers), and a Thai visitor should know that before downloading. **The owner should confirm this fact.** If not wanted, the facts drop to two. |
| th.ts `footerDisclaimer` | ยังอาจมีบั๊ก ระบบจะคำนวณภาษีเมื่อคุณขอเท่านั้น และทุกตัวเลขบอกว่ารวมภาษีหรือไม่ เชื่อตัวเลขที่ traj ส่งกลับ หากพบบั๊ก ให้เปิด issue ที่ https://github.com/… แล้วเราจะอัปเดตโดยเร็ว | ยังอาจมีบั๊ก แอปคำนวณภาษีเฉพาะเมื่อคุณเปิดใช้ และทุกตัวเลขบอกไว้ว่ารวมภาษีแล้วหรือยัง ถ้าเจอบั๊ก แจ้งเราทาง GitHub แล้วเราจะรีบแก้ | A bug is still possible. Tax is included only when you turn it on, and every figure says whether it includes tax. If you find a bug, report it on GitHub and we will fix it as soon as we can. | Drops "traj" and the raw URL. **The raw URL overflows the 360px screen today** (the 360px full shot cuts it at "…trajectonomics/tre"). The Help column's "แจ้งบั๊ก" is the link. The owner approved the old text (pinned in `dictionary-strings.test.ts`), so this needs the owner's yes. |
| th.ts `licence`, `org` | AGPL-3.0-only, trajectonomics | keep | | Code strings. |
| th.ts `releaseLine` / `releaseDate` | (generated) "v0.8.0 — traj CLI + traj-onboarding" · 28 พ.ย. 2026 | — | | Not Thai copy, but the footer still prints "traj CLI" on the OpenRetire page. Show the desktop app's version or drop the line. See §5. |
| th.ts `notFoundHeading` | ไม่พบหน้านี้ | keep | | |
| th.ts `notFoundBody` | ลิงก์นี้อาจถูกย้ายหรือพิมพ์ผิด | ลิงก์นี้อาจย้ายไปแล้ว หรือพิมพ์ผิด | | Active voice. "ถูกย้าย" is a passive copied from English. |

### 3b. OpenRetire page (`th.ts`, `th-sections.ts`, `th-live-demo.ts`)

| Key | Current TH | Proposed TH | New EN | Note |
|---|---|---|---|---|
| th.ts `documentTitle`, `description`, `shareCaption` | see §2 | see §2 | see §2 | |
| th.ts `shareMonths` | ม.ค. … ธ.ค. | keep | | |
| th.ts `shareFreeLabel` | หยุดทำงานได้ | keep | | |
| th.ts `shareChartAlt` | เส้นมูลค่าสุทธิสีเทาตอนยังทำงาน เปลี่ยนเป็นสีส้มที่ {date}: {free} | เส้นความมั่งคั่งสุทธิเป็นสีเทาช่วงที่ยังทำงาน แล้วเปลี่ยนเป็นสีส้มตั้งแต่ {date}: {free} | | One word for net worth: ความมั่งคั่งสุทธิ. |
| th.ts `heroVersion` / `heroLicence` | v0.8.0 / AGPL-3.0 · โอเพนซอร์ส | **delete** | | The owner's cut (the top pill). |
| th.ts `heroHeadingPrefix` | ซอฟต์แวร์จำลองการเงิน | เงินพอเกษียณไหม | Enough to retire? | §2, option A. |
| th.ts `heroHeadingAccent` | สำหรับเดสก์ท็อป | เช็กได้ฟรี | Find out for free. | |
| th.ts `heroSubline` | จำลองการเงินโอเพนซอร์สฟรีบนเดสก์ท็อปของคุณ — … traj CLI กับสกิล AI | แอปวางแผนเกษียณบนคอมพิวเตอร์ ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่ | A retirement planner for your desktop. Enter your savings and spending, and see when you can stop working. | 2 lines at 360px. "Savings" and "spending" are the app's own Start steps (`/start/have`, `/start/spending`). |
| th.ts `heroDownloadSoon` | ลิงก์ดาวน์โหลดเร็วๆ นี้ | ดาวน์โหลดได้เร็วๆ นี้ | Download coming soon | U+00A0 before นี้. |
| th.ts `heroSecondaryLink` | ใช้ traj CLI และสกิล | **delete** | | CLI. The live demo below is the second way in. |
| th-live-demo.ts `liveDemoTitle` | ตัวอย่างแอป OpenRetire | OpenRetire · ข้อมูลตัวอย่าง | OpenRetire · sample data | It is the real app with sample data, not a sample of the app. |
| th-live-demo.ts `liveDemoZoom`, `liveDemoZoomOut`, `liveDemoZoomIn` | ซูม, ซูมออก, ซูมเข้า | keep | | |
| th-live-demo.ts `liveDemoZoomReset` | รีเซ็ตการซูม | ขนาดปกติ | | Says the result, not the action. |
| th-live-demo.ts `liveDemoStart` | ลองใช้แอปจริง | ลองใช้แอป | Try the app | The demo's one name everywhere (glossary). |
| th-live-demo.ts `liveDemoOpen` | เปิดเต็มหน้า | เปิดเต็มจอ | Open full screen | Same as OpenJot. |
| th-live-demo.ts `liveDemoFrameTitle` | ตัวอย่างแอป OpenRetire | OpenRetire ด้วยข้อมูลตัวอย่าง | OpenRetire with sample data | |
| th-sections.ts `action*` (all 22 keys: `actionHeading` … `actionProvenance`) | ดูการทำงานจริง … | **delete** with the CLI story | | Not rendered on the page; used only in `llms-full.txt`, and it is the agent-plus-CLI demo. |
| th.ts `copy`, `copied`, `copiedLabel`, `copyFailed`, `cliInstallLink` | คัดลอกพรอมต์… / ติดตั้ง CLI โดยตรง | **delete** | | The AgentsCli section goes. |
| th-sections.ts `agentsEyebrow`, `agentsHeading`, `agentsLede` | CLI และเอเจนต์ AI … | **delete** | | The owner's cut. |
| th-sections.ts `featuresEyebrow` | คุณสมบัติ | ฟีเจอร์ | | Same word as OpenJot. |
| th-sections.ts `featuresHeading` | บนเดสก์ท็อป พร้อมให้ตรวจสอบ | OpenRetire ทำอะไรได้บ้าง | What OpenRetire can do | Mirrors OpenJot's heading, so both product pages read alike. |
| th-sections.ts `featureTitles[0]` | แสดงวิธีคำนวณ | บอกที่มาของตัวเลข | | Same as the home's principle. |
| `featureCopies[0]` | ทุกการคาดการณ์ การเปรียบเทียบ และผล FI มาจากเอนจิน traj — ตรวจวันที่ตั้งต้น เวอร์ชัน และสถานการณ์ใน JSON ได้ทุกเมื่อ | ทุกตัวเลขบอกว่าคำนวณจากข้อมูลวันไหน ด้วยแอปเวอร์ชันไหน จะตรวจย้อนหลังก็ได้ทุกเมื่อ | Every figure shows the date of the data behind it and the app version that worked it out, so you can check it any time. | Fixes "as-of date". Claims only what the FI screen shows (per `featureShotAlts[0]`). Pinned in a test. |
| `featureTitles[1]` | ภาษีเมื่อคุณขอ | คำนวณภาษีให้ด้วย | Thai income tax, when you want it | |
| `featureCopies[1]` | ระบบคำนวณภาษีเมื่อคุณขอเท่านั้น และทุกตัวเลขบอกว่ารวมภาษีหรือไม่ | เปิดคำนวณภาษีเงินได้บุคคลธรรมดาเมื่อต้องการ แล้วดูขั้นภาษีของคุณกับค่าลดหย่อนที่ช่วยลดภาษี ทุกตัวเลขบอกว่ารวมภาษีแล้วหรือยัง | Turn on Thai personal income tax when you want it, and see your bracket and the deductions that lower it. Every figure says whether tax is in it. | The card's screenshot is the Tax view, so the copy now describes what is in it. |
| `featureTitles[2]` | ให้ผลแน่นอน | ตัวเลขเดิม คำตอบเดิม | Same numbers, same answer | Removes the "guaranteed returns" reading. |
| `featureCopies[2]` | ตัวเลขเดิม คำตอบเดิม ทั้งแอปเดสก์ท็อปและ traj ไม่เรียกโมเดลมาคำนวณแผน ผลลัพธ์จึงทำซ้ำได้ | ใส่ข้อมูลชุดเดิม ได้คำตอบเดิมทุกครั้ง เพราะแอปคำนวณด้วยสูตร ไม่ได้ให้ AI เดา | The same data gives the same answer every time: the app works it out with plain code, not an AI guess. | "ไม่เรียกโมเดล" is engine-speak. |
| `featureTitles[3]` | ทำงานบนเครื่องคุณ | ข้อมูลอยู่ในเครื่องคุณ | Your data stays on your computer | Pinned in a test. |
| `featureCopies[3]` | รันบนเดสก์ท็อป โดยเก็บบัญชีไว้ในไฟล์เดียวบนเครื่องคุณ ไม่ต้องสร้างบัญชี ไม่ผูกกับคลาวด์ ไม่ต้องสมัครสมาชิก | ข้อมูลทั้งหมดอยู่ในไฟล์เดียวบนคอมพิวเตอร์ของคุณ ไม่ต้องสมัคร ไม่ต้องใช้คลาวด์ | Everything lives in one file on your computer. No sign-up, no cloud needed. | Avoids "no subscriptions", which would clash with the paid Sync waitlist. Pinned in a test. |
| `featureTitles[4]` | โอเพนซอร์ส | ฟรีและโอเพนซอร์ส | Free and open source | |
| `featureCopies[4]` | ฟรีและใช้สัญญาอนุญาต AGPL-3.0 อ่านโค้ดของแอปเดสก์ท็อปและเอนจินที่คำนวณอนาคตของคุณได้ | ใช้ฟรี โค้ดของแอปและสูตรคำนวณทั้งหมดเปิดให้อ่านบน GitHub ภายใต้สัญญาอนุญาต AGPL-3.0 | Free to use. The app's code and every formula behind it are open on GitHub, under AGPL-3.0. | |
| `featureTitles[5]` / `featureCopies[5]` | พร้อมใช้ CLI และเอเจนต์ / … | **delete** | | CLI. That leaves 5 features: 2 wide cards and 3 small ones. The test that pins 6 changes. |
| `featureShotNote` | แอปเดสก์ท็อป ใช้ข้อมูลตัวอย่าง | ภาพจากแอป ใช้ข้อมูลตัวอย่าง | The app, with sample data. | |
| `featureShotAlts[0]` | หน้าวันอิสรภาพทางการเงินในแอปเดสก์ท็อป: วันที่คุณหยุดทำงานได้ กราฟความมั่งคั่งสุทธิ และวันที่ของข้อมูลกับเวอร์ชันเอนจินที่คำนวณ | หน้าวันที่หยุดทำงานได้ในแอป: วันที่คุณหยุดทำงานได้ กราฟความมั่งคั่งสุทธิ และวันที่ของข้อมูลกับเวอร์ชันที่ใช้คำนวณ | | |
| `featureShotAlts[1]` | หน้าภาษีในแอปเดสก์ท็อป: อัตราภาษีสูงสุดของคุณบนกราฟขั้นภาษี และค่าลดหย่อนที่ช่วยลดภาษีได้ | หน้าภาษีในแอป: ขั้นภาษีของคุณบนกราฟขั้นภาษี และค่าลดหย่อนที่ช่วยลดภาษี | | "อัตราภาษีสูงสุด" reads as the 35% top rate of the law, not the reader's own bracket. |
| `faqEyebrow` | คำถามที่พบบ่อย | คำถาม | | Same as OpenJot. The eyebrow repeated the heading. |
| `faqHeading` | คำถามที่หลายคนสงสัย | คำถามที่พบบ่อย | | |
| `faqQuestions[0]` | ลิงก์ดาวน์โหลดแอปเดสก์ท็อปจะมาเมื่อไหร่ | ดาวน์โหลดแอปได้เมื่อไหร่ | When can I download the app? | |
| `faqAnswers[0]` | ลิงก์ดาวน์โหลดแอปเดสก์ท็อปจะมาเร็วๆ นี้ … traj CLI และสกิลเอเจนต์ | เร็วๆ นี้ ระหว่างนี้ลองใช้แอปกับข้อมูลตัวอย่างได้ที่ด้านบนของหน้านี้ ไม่ต้องสมัคร | Soon. Until then, try the app with sample data at the top of this page, with no sign-up. | |
| `faqQuestions[1]` | OpenRetire ใช้ฟรีไหม | keep | | |
| `faqAnswers[1]` | ฟรี ทั้ง OpenRetire traj CLI และสกิลเอเจนต์ใช้สัญญาอนุญาต AGPL-3.0 ไม่ต้องสร้างบัญชี และไม่ต้องสมัครสมาชิก | ฟรี ไม่ต้องสมัคร และเป็นโอเพนซอร์สภายใต้สัญญาอนุญาต AGPL-3.0 | Yes. There is nothing to sign up for, and it is open source under AGPL-3.0. | |
| `faqQuestions[2]` | ข้อมูลการเงินของฉันออกจากเครื่องไหม | ข้อมูลการเงินของฉันออกนอกเครื่องไหม | | |
| `faqAnswers[2]` | ไม่ แอปเดสก์ท็อปและ traj เก็บบัญชีของคุณไว้ในไฟล์เดียวบนเครื่อง คือ ~/.traj/traj.db … ผู้ให้บริการโมเดลที่คุณเลือก | ไม่ออก ข้อมูลการเงินทั้งหมดเก็บเป็นไฟล์เดียวในคอมพิวเตอร์ของคุณ และแอปคำนวณทุกอย่างในเครื่อง | No. All your financial data is kept in one file on your computer, and the app does every calculation there. | Drops the path and the agent caveat. The claim is limited to *financial* data on purpose: `traj` sends anonymous usage counts. |
| `faqQuestions[3]` / `faqAnswers[3]` | ใช้กับเอเจนต์ AI หรือ CLI ได้ไหม / … | **delete** | | CLI. Also update the FAQ structured data. |
| `faqQuestions[4]` | ทำไมรองรับแค่เงินบาท | ทำไมใช้ได้แค่เงินบาท | | |
| `faqAnswers[4]` | รุ่นแรก ๆ ออกแบบมาสำหรับประเทศไทย ใช้จำนวนเงินเป็นบาท และคำนวณภาษี…เมื่อคุณขอ ตอนนี้ยังไม่รองรับสกุลเงินอื่น | เวอร์ชันแรกๆ ทำมาสำหรับคนไทย ใช้เงินบาท และคำนวณภาษีเงินได้บุคคลธรรมดาของไทยเมื่อคุณเปิดใช้ ยังไม่รองรับสกุลเงินอื่น | | รุ่น → เวอร์ชัน. |
| `faqQuestions[5]` | นี่คือคำแนะนำทางการเงินไหม | OpenRetire แนะนำการลงทุนไหม | | The English twin can stay. |
| `faqAnswers[5]` | ไม่ใช่ OpenRetire และ traj คำนวณสิ่งที่ตัวเลขและสถานการณ์ของคุณเองบ่งบอก ไม่แนะนำผลิตภัณฑ์… | ไม่ OpenRetire คำนวณจากตัวเลขของคุณเองเท่านั้น ไม่แนะนำกองทุน ประกัน หรือผลิตภัณฑ์ใดๆ และไม่บอกว่าคุณควรทำอะไร ตรวจตัวเลขก่อนตัดสินใจทุกครั้ง | No. OpenRetire works only from your own numbers. It does not recommend funds, insurance or any other product, or tell you what to do, so check the figures before you act on them. | Funds and insurance are the products a Thai reader actually thinks of. |
| `faqQuestions[6]` | จัดการภาษีอย่างไร | คำนวณภาษียังไง | | |
| `faqAnswers[6]` | ระบบคำนวณภาษีเมื่อคุณขอเท่านั้น สถานการณ์ที่ไม่มีภาษีจะคาดการณ์แบบก่อนหักภาษี… | แอปคำนวณภาษีเมื่อคุณเปิดใช้เท่านั้น ถ้าไม่เปิด ตัวเลขทั้งหมดเป็นยอดก่อนหักภาษี และทุกตัวเลขบอกไว้ว่ารวมภาษีแล้วหรือยัง | Tax is included only when you turn it on. Without it, every figure is before tax, and each one says whether tax is in it. | |
| `faqQuestions[7]` | ให้ผลแน่นอน หมายความว่าอย่างไร | คำตอบจะเปลี่ยนไปมาไหม | Will the answer change if I ask again? | |
| `faqAnswers[7]` | บัญชี สถานการณ์ และวันที่ชุดเดิม ให้คำตอบเดิมเสมอ … ไม่อ่านนาฬิการะหว่างจำลอง… | ไม่เปลี่ยน ข้อมูลชุดเดิมกับวันที่เดิมให้คำตอบเดิมเสมอ เพราะแอปคำนวณด้วยสูตร ไม่ได้ให้ AI เดา ใครจะตรวจตัวเลขซ้ำก็ได้ | No. The same data and dates always give the same answer: the app works it out with plain code, not an AI guess, so anyone can check a figure. | |
| `ctaEyebrow` | แอปเดสก์ท็อป | แอปบนคอมพิวเตอร์ | | |
| `ctaHeading` | รู้ว่าหยุดทำงานได้เมื่อไหร่ | keep | | Already natural. |
| `ctaLede` | ลิงก์ดาวน์โหลดแอปเดสก์ท็อปจะมาเร็วๆ นี้ ลองพรีวิวด้านบน หรือเริ่มได้เลยด้วย traj CLI และสกิลเอเจนต์ AI | ดาวน์โหลดได้เร็วๆ นี้ ระหว่างนี้ลองใช้แอปกับข้อมูลตัวอย่างได้เลย | The download is coming soon. Until then, try the app with sample data. | |
| `ctaDemoLink` | ลองใช้ตัวอย่างแอป | ลองใช้แอป | Try the app | |
| `ctaInstallLink` | เริ่มใช้ด้วย CLI และสกิล | **delete** | | CLI. |

### 3c. Org home (`th-org.ts`)

| Key | Current TH | Proposed TH | New EN | Note |
|---|---|---|---|---|
| `documentTitle` | Trajectonomics — เครื่องมือการเงินฟรีและโอเพนซอร์ส | Trajectonomics — แอปการเงินฟรีและโอเพนซอร์ส | Trajectonomics — free, open-source money apps | |
| `description` | Trajectonomics ทำเครื่องมือการเงินฟรี โอเพนซอร์ส: OpenRetire บอกว่าคุณจะหยุดทำงานได้เมื่อไหร่ ส่วน OpenJot จดว่าเงินหมดไปกับอะไร | Trajectonomics ทำแอปการเงินฟรีและโอเพนซอร์ส: OpenRetire ช่วยวางแผนเกษียณ ส่วน OpenJot อ่านสลิปแล้วจดรายจ่ายให้ | Trajectonomics builds free, open-source money apps: OpenRetire plans your retirement, and OpenJot reads your slips and logs your spending. | |
| `heroEyebrow` | Trajectonomics | keep | | |
| `heroHeadingPrefix` / `heroHeadingAccent` | เห็นตัวเลขก่อน / ค่อยตัดสินใจ | keep | | Natural Thai. Pinned in a test. |
| `heroSubline` | เราทำเครื่องมือการเงินฟรี โอเพนซอร์ส ข้อมูลเก็บอยู่ในเครื่องคุณ ตัวเลขเดิมได้คำตอบเดิมเสมอ | เราทำแอปการเงินฟรีและโอเพนซอร์ส เก็บข้อมูลไว้ในเครื่องคุณ และคำนวณด้วยสูตร ไม่ใช่ AI เดา | We build free, open-source money apps. They keep your data on your device and work things out with plain code, not AI guesses. | 2 lines at 360px (`render/org-360.png`). |
| `heroCta` | ดูเครื่องมือของเรา | ดูแอปของเรา | See our apps | |
| `productsEyebrow` | ผลิตภัณฑ์ | keep | | |
| `productsHeading` | สองเครื่องมือ ตอบคนละคำถาม | สองแอป ตอบคนละคำถาม | Two apps, one question each | |
| `productsLede` | ตัวหนึ่งมองไปข้างหน้า อีกตัวจดรายจ่ายแต่ละวัน ทั้งคู่เก็บข้อมูลไว้กับคุณ | ตัวหนึ่งมองไปข้างหน้า อีกตัวจดสิ่งที่จ่ายไปแล้ว | One looks ahead; the other records what you have spent. | "Keeps your data" was already said in the hero. |
| `openRetireName` | OpenRetire | keep | | |
| `openRetireQuestion` | ฉันหยุดทำงานได้เมื่อไหร่ | เงินพอเกษียณไหม | Enough to retire? | Same question as the OpenRetire hero, and a pair with OpenJot's "เงินฉันไปไหนหมด". |
| `openRetireLine` | คาดการณ์ว่าคุณจะหยุดทำงานได้เมื่อไหร่ และประมาณภาษีเงินได้บุคคลธรรมดาของไทย ใช้บนเดสก์ท็อปหรือผ่านเอเจนต์ AI ก็ได้ | แอปวางแผนเกษียณบนคอมพิวเตอร์ บอกว่าคุณหยุดทำงานได้เมื่อไหร่ และคำนวณภาษีเงินได้ให้ด้วย | A retirement planner for your desktop: it shows when you can stop working, and works out your Thai income tax too. | Drops "AI agent" to match the OpenRetire page. **Owner decision:** the cut was named for the OpenRetire page; I extend it to the card for consistency. |
| `openRetirePlatforms` | เดสก์ท็อป · CLI · เอเจนต์ AI | คอมพิวเตอร์ | Desktop | Name the operating systems once the download ships. |
| `openRetireStatus` | แอปเดสก์ท็อปมาเร็วๆ นี้ · CLI ใช้ได้แล้ว | ดาวน์โหลดได้เร็วๆ นี้ | Download coming soon | |
| `openRetireImageAlt` | หน้าวันอิสรภาพทางการเงินในแอปเดสก์ท็อป: … | หน้าวันที่หยุดทำงานได้ในแอป: วันที่คุณหยุดทำงานได้ กราฟความมั่งคั่งสุทธิ วันที่ของข้อมูล และเวอร์ชันที่ใช้คำนวณ | | |
| `openRetireLink` | ดู OpenRetire | keep | | |
| `openRetireDemoLink` | ลองตัวอย่างแอป | ลองใช้แอป | Try the app | |
| `openJotName` | OpenJot | keep | | |
| `openJotQuestion` | เงินฉันไปไหนหมด | keep | | Natural. |
| `openJotLine` | แอป Android ฟรี โอเพนซอร์ส อ่านสลิปธนาคารไทยแล้วจดเป็นรายจ่ายให้ | อ่านสลิปในมือถือ แล้วจดรายจ่ายให้เอง ฟรี ไม่มีโฆษณา | Reads the slips on your phone and logs every expense for you. Free, no ads. | "Android" is already on the platform line under it. "สลิปธนาคารไทย" is how a translator writes it; Thai readers just say สลิป. The space after มือถือ stops the "มือ / ถือ" break seen in the render. |
| `openJotPlatforms` | Android | keep | | |
| `openJotStatus` | กำลังทดสอบแบบปิดบน Google Play · รับสมัครผู้ทดสอบ | ทดสอบก่อนขึ้น Google Play · รับผู้ทดสอบ | | "ทดสอบแบบปิด" copies "closed testing". |
| `openJotImageAlt` | หน้าแรกของ OpenJot: ไทม์ไลน์รายจ่ายของวัน พร้อมหมวดของแต่ละรายการ | หน้าแรกของ OpenJot: รายจ่ายของวันเรียงตามเวลา แต่ละรายการมีหมวด | | |
| `openJotLink` | ดู OpenJot | keep | | |
| `buildEyebrow` | หลักการ | keep | | |
| `buildHeading` | เราทำเครื่องมือแบบนี้ | เราทำแอปแบบนี้ | | |
| `buildTitles` | บอกที่มาของตัวเลข · ตัวเลขเดิม คำตอบเดิม · ข้อมูลอยู่กับคุณ · ฟรีและโอเพนซอร์ส | keep · keep · ข้อมูลอยู่ในเครื่องคุณ · keep | 3rd: Your data stays on your device | |
| `buildCopies[0]` | ทุกตัวเลขใน OpenRetire บอกว่าคำนวณมาจากอะไร และใช้ข้อมูลของวันไหน | ทุกตัวเลขใน OpenRetire บอกว่าคำนวณจากอะไร และใช้ข้อมูลของวันไหน | | Small trim. |
| `buildCopies[1]` | ยอดรวมและการคาดการณ์คิดด้วยโค้ด ไม่ได้ให้ AI คิดเลข จึงตรวจสอบและคำนวณซ้ำได้ | ยอดรวมและตัวเลขคาดการณ์คำนวณด้วยสูตรในโค้ด ไม่ได้ให้ AI คิด จึงตรวจและคำนวณซ้ำได้ทุกครั้ง | | |
| `buildCopies[2]` | ข้อมูลอยู่ในคอมพิวเตอร์หรือมือถือของคุณ ไม่ต้องสร้างบัญชี | ข้อมูลอยู่ในคอมพิวเตอร์หรือมือถือของคุณ ไม่ต้องสมัคร | | Glossary. |
| `buildCopies[3]` | ใช้ฟรี สัญญาอนุญาต AGPL-3.0 โค้ดทุกบรรทัดเปิดดูได้บน GitHub | ใช้ฟรี โค้ดทุกบรรทัดเปิดให้ดูบน GitHub ภายใต้สัญญาอนุญาต AGPL-3.0 | | |
| `openEyebrow` | โอเพนซอร์ส | keep | | |
| `openHeading` | ทำงานกันแบบเปิดเผย | เปิดให้ดูทุกอย่าง | | |
| `openLede` | โค้ด ข้อมูล และบันทึกการตัดสินใจ เปิดให้ทุกคนดู อ่านหน้าไหนก็ตรวจสอบหน้านั้นได้ | โค้ด ข้อมูล และเหตุผลของทุกการตัดสินใจ เปิดให้ทุกคนดู ทุกอย่างที่คุณอ่านจึงตรวจสอบได้ | | |
| `openDataLink` | เปิดดูสถิติการใช้งาน | ดูสถิติการใช้งาน | | |
| `openBlogLink`, `openDocsLink` | บล็อก, เอกสาร | keep | | |
| `footerProductsLabel`, `footerSourceLabel`, `footerMoreLabel` | ผลิตภัณฑ์, โอเพนซอร์ส, เพิ่มเติม | keep | | |
| `footerLiveDemoLink` | ตัวอย่างแอป | ลองใช้ OpenRetire | Try OpenRetire | |
| `footerGithubLink`, `footerOrgLink`, `footerLicenceLink` | GitHub, trajectonomics, AGPL-3.0-only | keep | | |
| `footerDocsLink`, `footerBlogLink`, `footerDataLink`, `footerPrivacyLink` | เอกสาร, บล็อก, ข้อมูล, ความเป็นส่วนตัว | keep | | |
| `shareStatement` | เห็นตัวเลขก่อน ค่อยตัดสินใจเรื่องเงิน ด้วย OpenRetire และ OpenJot | keep | | |

### 3d. OpenJot page (`th-openjot.ts`, `-faq`, `-privacy`, `-testers`)

D4 in [`README.md`](README.md) overrules three rows below: `downloadCta` stays (as `ดาวน์โหลดแอป` / "Download the app"), `inAppTitle` and `inAppText` stay, and the FAQ keeps one plain answer on installing (`ติดตั้งแอปยังไง` / "How do I install the app?").

| Key | Current TH | Proposed TH | New EN | Note |
|---|---|---|---|---|
| `documentTitle` | OpenJot — แอปจดรายรับรายจ่ายฟรีสำหรับ Android | OpenJot — แอปจดรายรับรายจ่ายจากสลิป ฟรีบน Android | | "จดรายรับรายจ่าย" is the search term. "จากสลิป" matches the Play listing's app name. |
| `description` | OpenJot คือแอป Android ฟรีและโอเพนซอร์สที่อ่านสลิปธนาคารไทย แล้วจดเป็นรายรับรายจ่ายในมือถือคุณ ไม่ต้องสมัคร | OpenJot แอปจดรายรับรายจ่ายฟรีบน Android อ่านสลิปในมือถือแล้วจดให้เอง แยกหมวดให้ ไม่ต้องสมัคร ไม่มีโฆษณา | OpenJot is a free Android app that reads the bank slips on your phone and logs your spending, sorted by category. No sign-up, no ads. | "คือ" is the English "is". The share image's alt text reuses this string. |
| `heroEyebrow` | ฟรี · โอเพนซอร์ส · สำหรับ Android | **delete** | | The owner's cut. "Android" moves into the lede. |
| `heroHeadingPrefix` / `heroHeadingAccent` | โอนปุ๊บ / OpenJot จดให้ปั๊บ | keep | | The best line on the site. |
| `heroLede` | อ่านสลิปในมือถือ แล้วจดรายจ่ายให้เอง ไม่ต้องสมัคร ไม่มีโฆษณา ฟรี | แอป Android ที่อ่านสลิปในมือถือ แล้วจดรายจ่ายให้เอง ฟรี ไม่ต้องสมัคร ไม่มีโฆษณา | An Android app that reads the slips on your phone and logs every expense. Free, no sign-up, no ads. | 2 lines at 360px. "ฟรี" no longer dangles at the end. |
| `downloadCta` (hero and closing) | ดาวน์โหลดสำหรับ Android | **delete** (recommended) | | It downloads the APK. Once the APK notes and install steps go, a bare APK button leaves people stuck at Android's "unknown app" warning. Make `testerHeroLink` the primary action. If the owner keeps a direct download, use "ดาวน์โหลดแอป". |
| `installCta`, `requirement`, `releasesLink` | ดูวิธีติดตั้ง / ไฟล์ APK · Android 7.0 ขึ้นไป (64 บิต) / เวอร์ชันและไฟล์ตรวจสอบ | **delete** | | The owner's cut. |
| `inAppTitle`, `inAppText` | เปิดจากในแอป Instagram, LINE หรือ Facebook อยู่ใช่ไหม? / … ก่อนดาวน์โหลด… | **delete** with the download | | They exist only to make the APK download work. |
| `demoStart` | ลองใช้แอป | keep | | |
| `demoHint` | แอปจริง ข้อมูลตัวอย่าง เพิ่มรายการหรือสแกนสลิป | แอปจริง ใช้ข้อมูลตัวอย่าง ลองเพิ่มรายการหรือสแกนสลิปได้เลย | | |
| `demoOpen` | เปิดเต็มหน้าจอ | เปิดเต็มจอ | | Same as OpenRetire. |
| `demoFrameTitle` | ตัวอย่าง OpenJot | OpenJot ด้วยข้อมูลตัวอย่าง | OpenJot with sample data | |
| `screensEyebrow`, `screensHeading`, `screenCaptions`, `screensNote` | หน้าตา / หน้าตาในแอป / … | **delete** | | The owner's cut (screenshots section). |
| `screenAlts[0]` | หน้าแรก: ไทม์ไลน์รายจ่ายของวัน พร้อมหมวดของแต่ละรายการ | หน้าแรก: รายจ่ายของวันเรียงตามเวลา แต่ละรายการมีหมวด | | **Survives:** `OpenJotWindow.astro` uses it as the demo poster's alt text. Indexes 1–3 go with the section. |
| `featuresEyebrow` | ฟีเจอร์ | keep | | |
| `featuresHeading` | OpenJot ทำอะไรได้บ้าง | keep | | It breaks as "OpenJot ทำ / อะไรได้บ้าง" at the live h2 size. Put U+00A0 after "OpenJot", or a smaller h2. |
| `featureTitles` | อ่านสลิปได้ 20 แอป · แยกหมวดให้เอง · รู้ว่าโอนเข้าบัญชีตัวเอง · ตั้งงบ · นำเข้าบิลบัตรเครดิต · ส่งออก CSV/JSON | อ่านสลิปจาก 20 แอป · keep · keep · keep · นำเข้าใบแจ้งยอดบัตรเครดิต · keep | | ใบแจ้งยอด is what the banks call the statement. |
| `featureCopies[0]` | K PLUS, SCB EASY, Krungthai NEXT, MAKE, TrueMoney, Dime! และอีกเพียบ อ่าน QR และข้อความภาษาไทยด้วย OCR ในเครื่อง | อ่าน QR และตัวหนังสือบนสลิปได้ในเครื่อง ไม่ต้องพิมพ์เอง | Reads the slip's QR code and text right on your phone, so you never type it in. | The app chips under the features already list the banks, so the list was said twice. "OCR" is jargon. |
| `featureCopies[1]` | มีกฎร้านค้าไทยและอังกฤษในตัว 247 ข้อ ตั้งแต่ 7-Eleven ถึง BTS แก้หมวดครั้งเดียว OpenJot จำไว้ใช้ครั้งหน้า | มีกฎแยกหมวดร้านค้าในตัว 247 ข้อ ตั้งแต่ 7-Eleven ถึง BTS แก้หมวดครั้งเดียว ครั้งหน้า OpenJot จำได้เอง | | |
| `featureCopies[2]` | ย้ายเงินข้ามธนาคารของตัวเองไม่ใช่รายจ่าย OpenJot ดูออกและไม่นับซ้ำ | โอนเงินระหว่างบัญชีของตัวเองไม่ใช่รายจ่าย OpenJot ดูออก และไม่นับซ้ำ | | |
| `featureCopies[3]` | โดนัทแยกตามหมวดหรือแท็ก เทียบย้อนหลัง 6 เดือน และงบที่บอกว่ายังใช้ได้อีกวันละเท่าไหร่ | ตั้งงบแล้วรู้ว่ายังใช้ได้อีกวันละเท่าไหร่ ดูกราฟแยกตามหมวด และเทียบย้อนหลัง 6 เดือน | Set a budget and see what you can still spend each day, with a chart by category and a 6-month comparison. | Leads with the title's subject (budgets). No more "doughnut". |
| `featureCopies[4]` | นำเข้า e-Statement PDF ที่ล็อกรหัสไว้ได้ ทั้ง KBank, SCB, KTC, Krungsri, BBL, ttb, UOB และ AEON | นำเข้าใบแจ้งยอด PDF ที่ตั้งรหัสไว้ได้เลย ทั้ง KBank, SCB, KTC, Krungsri, BBL, ttb, UOB และ AEON | | |
| `featureCopies[5]` | ส่งออก CSV หรือ JSON ได้ตลอด ใช้ได้ทั้งไทยและอังกฤษ เลือกธีมชมพูหรือดำส้ม | ส่งออกเป็น CSV หรือ JSON ได้ทุกเมื่อ แอปมีภาษาไทยและอังกฤษ ธีมชมพูหรือดำส้ม | | |
| `supportedAppsLabel` | ใช้ได้กับ | keep | | |
| `privacyEyebrow`, `privacyHeading` | ความเป็นส่วนตัว / เรื่องเงิน เป็นเรื่องของคุณ | keep | | |
| `privacyTitles` | อยู่ในเครื่องเท่านั้น · อ่านเฉพาะอัลบั้มสลิป · ไม่ต้องมีบัญชี · ไม่มีโฆษณา ไม่แอบเก็บข้อมูล | อยู่ในมือถือคุณ · keep · ไม่ต้องสมัคร · keep | | ADR 0032 keeps these claims identical to the app's own landing page. These are the same claims in plainer words; mirror the change in `apps/openjot/site/public/index.html` if that page still exists. |
| `privacyCopies[0]` | บัญชีรายรับรายจ่ายเก็บในมือถือคุณ และ OpenJot ไม่ส่งไปที่ไหน | รายการรายรับรายจ่ายเก็บในมือถือคุณ OpenJot ไม่ส่งไปไหน | | บัญชี → รายการ (glossary). |
| `privacyCopies[1]` | ค่าเริ่มต้นจะไม่เปิดรูปจากกล้อง ภาพหน้าจอ หรือโฟลเดอร์ดาวน์โหลดเลย | ถ้าคุณไม่เปลี่ยนการตั้งค่า แอปจะไม่เปิดรูปจากกล้อง ภาพหน้าจอ หรือไฟล์ในโฟลเดอร์ดาวน์โหลดเลย | | "ค่าเริ่มต้นจะ…" is "the default will…". |
| `privacyCopies[2]` | ไม่ต้องสมัคร ไม่ต้องล็อกอิน บัญชี Trajectonomics เป็นทางเลือก | ไม่ต้องสมัคร ไม่ต้องล็อกอิน จะใช้บัญชี Trajectonomics ด้วยก็ได้ | | |
| `privacyCopies[3]` | OpenJot ไม่ส่งอะไรของตัวเองเว้นแต่คุณเลือก ได้แก่ … เว็บนี้ใช้คุกกี้เฉพาะเมื่อคุณอนุญาต | OpenJot ไม่ส่งอะไรออกไปเอง เว้นแต่คุณเลือกส่ง: สถิติแบบไม่ระบุตัวตน ความคิดเห็น หรือสลิปที่คุณดูแล้วและปิดข้อมูลไว้ และจะไม่ส่งรายการหรือยอดเงินเด็ดขาด ส่วน ML Kit ของ Google ที่ช่วยอ่านภาษาอังกฤษบนสลิป จะส่งสถิติการใช้งานของตัวเองให้ Google แต่ไม่ส่งรูปหรือข้อความบนสลิป เว็บนี้ใช้คุกกี้เมื่อคุณอนุญาตเท่านั้น | | Same claims, in Thai order. |
| `privacyDetails`, `privacyPolicyLink`, `termsLink`, `privacyContactLink` | รายละเอียด / นโยบายความเป็นส่วนตัว / ข้อตกลงการใช้งาน / ติดต่อเรื่องความเป็นส่วนตัว | keep | | |
| `testersEyebrow` | รับสมัครผู้ทดสอบ | keep | | |
| `testersHeading` | ช่วยพา OpenJot ขึ้น Google Play | keep | | Natural. |
| `testersLede` | Google Play กำหนดให้มีกลุ่มทดสอบก่อน สมัครด้วยอีเมลบัญชี Google ที่ใช้บนมือถือ Android ของคุณ | Google Play ให้แอปใหม่ผ่านการทดสอบก่อน สมัครด้วยอีเมล Google ที่ใช้ในมือถือ Android | Google Play asks new apps to be tested first. Join with the Google email on your Android phone. | 2 lines at 360px. |
| `testerStepTitles` | ใส่อีเมล · กดเข้าร่วม 2 ปุ่ม · อยู่ต่อ 14 วัน | keep · keep · อยู่ในกลุ่ม 14 วัน | | "อยู่ต่อ 14 วัน" reads like extending a hotel stay. |
| `testerStepCopies` | ใช้บัญชี Google เดียวกับบนมือถือ Android · เข้ากลุ่มผู้ทดสอบ แล้วกดสมัครเป็นผู้ทดสอบบน Google Play · ติดตั้งจาก Google Play และอยู่ในกลุ่มทดสอบต่อไป | ใช้บัญชี Google เดียวกับที่ใช้ในมือถือ · เข้ากลุ่มผู้ทดสอบ แล้วกด "เป็นผู้ทดสอบ" ใน Google Play · ติดตั้งแอปจาก Google Play และอย่าออกจากกลุ่ม | | "เป็นผู้ทดสอบ" should match the button on Google Play's Thai opt-in page: check the live page before shipping. |
| `testerEmailLabel` | อีเมลบัญชี Google | keep | | |
| `testerEmailPlaceholder` | you@gmail.com | keep | | |
| `testerButton` | สมัครทดสอบ | keep | | |
| `testerNote` | เราใช้อีเมลนี้เพื่อติดต่อคุณเรื่องการทดสอบเท่านั้น และจะลบเมื่อการทดสอบจบ หรือเร็วกว่านั้นเมื่อคุณขอ | เราใช้อีเมลนี้ติดต่อเรื่องการทดสอบเท่านั้น และจะลบทิ้งเมื่อทดสอบเสร็จ หรือทันทีที่คุณขอ | | |
| `testerPrivacyLink` | นโยบายความเป็นส่วนตัว | keep | | |
| `testerThanks`, `testerError`, `testerGroupLink` | ได้รับอีเมลแล้ว เหลืออีก 2 ขั้นตอน / ส่งไม่สำเร็จ ตรวจอีเมลแล้วลองอีกครั้ง / 1. เข้ากลุ่มผู้ทดสอบ | keep | | |
| `testerOptInLink` | 2. สมัครทดสอบบน Google Play | 2. เป็นผู้ทดสอบใน Google Play | | Matches Google Play's own button. |
| `testerSameAccount` | ใช้บัญชี Google เดียวกับบนมือถือ Android ทั้งสองขั้นตอน | ทั้ง 2 ขั้นตอนใช้บัญชี Google เดียวกับในมือถือ | | |
| `testerHeroLink` | สมัครเป็นผู้ทดสอบ | keep | | Becomes the hero's primary action. |
| `testerProgressEyebrow` | ช่วยพา OpenJot ขึ้น Play Store | ช่วยพา OpenJot ขึ้น Google Play | | One store name. |
| `testerProgressCount`, `testerProgressAria` | {current} จาก {goal} คน | keep | | |
| `testerProgressRemaining` | อีก {remaining} คน แล้ว OpenJot จะได้ขึ้น Play Store | ขาดอีก {remaining} คน OpenJot ก็ขึ้น Google Play ได้ | | |
| `testerProgressReached` | ครบ {goal} คนแล้ว OpenJot ขึ้น Play Store ได้ | ครบ {goal} คนแล้ว OpenJot ขึ้น Google Play ได้ | | |
| `installEyebrow` … `checkFileWarning` (all 14 install keys) | ติดตั้ง / ติดตั้งใน 3 ขั้นตอน / … | **delete** | | The owner's cut (APK and GitHub download instructions). |
| `faqEyebrow`, `faqHeading` | คำถาม / คำถามที่พบบ่อย | keep | | OpenRetire now matches. |
| `faqQuestions[0]` | MooJot เปลี่ยนชื่อเป็นอะไร? | MooJot เปลี่ยนชื่อเป็นอะไร | | No "?": the question word already marks it (glossary). |
| `faqAnswers[0]` | MooJot เปลี่ยนชื่อเป็น OpenJot แล้ว เป็นแอปเดิมโดย Trajectonomics ติดตั้งเวอร์ชันใหม่ทับ MooJot แล้วรายการของคุณยังอยู่ครบ | MooJot เปลี่ยนชื่อเป็น OpenJot แล้ว เป็นแอปเดิมจาก Trajectonomics | MooJot is now OpenJot, the same app by Trajectonomics. | "Install over it" was the APK path. Whether a Play install can replace an APK install depends on Play App Signing, so **the owner should add the upgrade sentence** once that is known. |
| `faqQuestions[1]` / `faqAnswers[1]` | ติดตั้งนอก Play Store ปลอดภัยไหม? / … | **delete** | | The APK and GitHub path. |
| `faqQuestions[2]` | ใช้กับ iPhone ได้ไหม? | ใช้กับ iPhone ได้ไหม | | |
| `faqAnswers[2]` | ยังไม่ได้ ตอนนี้มีเฉพาะ Android 7.0 ขึ้นไปที่เป็นมือถือ 64 บิต (…2017…) | ยังไม่ได้ ตอนนี้มีแค่ Android | Not yet. OpenJot is Android-only for now. | The owner's cut (Android 7.0+). Google Play shows compatibility itself. |
| `faqQuestions[3]` | ต้องต่ออินเทอร์เน็ตไหม? | ต้องต่ออินเทอร์เน็ตไหม | | |
| `faqAnswers[3]` | ไม่ต้อง การอ่านสลิป OCR และการแยกหมวดทำในเครื่องทั้งหมด เมื่อต่อเน็ตอยู่ ML Kit ของ Google… | ไม่ต้อง การอ่านสลิปและการแยกหมวดทำในเครื่องทั้งหมด ถ้าต่อเน็ตอยู่ ML Kit ของ Google (ตัวช่วยอ่านภาษาอังกฤษบนสลิป) จะส่งสถิติการใช้งาน เช่น รุ่นมือถือและเวอร์ชันแอป ให้ Google โดยไม่ส่งรูปหรือข้อความบนสลิป และถ้าคุณเปิดส่งสถิติแบบไม่ระบุตัวตน (ไม่มีรายการหรือยอดเงิน) แอปจะส่งตอนต่อเน็ตเช่นกัน | | Drops "OCR". Same claims. |
| `faqQuestions[4]` | เสียเงินไหม? | เสียเงินไหม | | |
| `faqAnswers[4]` | ไม่เสียเลย ไม่มีโฆษณา ไม่มีแพ็กเกจรายเดือน และเป็นโอเพนซอร์สภายใต้สัญญาอนุญาต AGPL-3.0 | ไม่เสียเลย ไม่มีโฆษณา ไม่มีค่ารายเดือน และเป็นโอเพนซอร์สภายใต้สัญญาอนุญาต AGPL-3.0 | | Glossary. |
| `faqQuestions[5]` / `faqAnswers[5]` | อัปเดตแอปยังไง? / โหลดไฟล์ใหม่จากหน้านี้… | **delete** | | The APK path. Google Play updates the app itself. |
| `faqAlternativeLink` | ใช้เหมียวจดอยู่? ดู OpenJot ทางเลือกแทนเหมียวจด | ใช้เหมียวจดอยู่ใช่ไหม ดู OpenJot ทางเลือกแทนเหมียวจด | | Pinned in a test. |
| `faqComparisonLink` | อ่านบทความเทียบ OpenJot vs เหมียวจด | อ่านบทความเทียบ OpenJot กับเหมียวจด | | "vs" → "กับ". Pinned in a test. |
| `closingHeading` | ให้ OpenJot ช่วยจดตั้งแต่วันนี้ | keep | | The closing action becomes `testerHeroLink` once the download goes. |
| `closingLede` | ฟรี โอเพนซอร์ส และทุกรายการอยู่ในมือถือคุณ | keep | | |
| `ossLink` | โอเพนซอร์ส · ดูโค้ดบน GitHub | ดูโค้ดบน GitHub | View the code on GitHub | The lede right above already says "โอเพนซอร์ส". |

---

## 4. Thai glossary: one term per concept, on every page

| Concept | Use | Never | Note |
|---|---|---|---|
| app (desktop or phone) | แอป | ซอฟต์แวร์, โปรแกรม, เครื่องมือ | Both products are แอป. "เครื่องมือ" is the English "tools". |
| desktop | คอมพิวเตอร์ (แอปบนคอมพิวเตอร์) | เดสก์ท็อป | Name the operating systems once the download ships. |
| phone | มือถือ | โทรศัพท์, อุปกรณ์ | |
| download / coming soon | ดาวน์โหลด / ดาวน์โหลดได้เร็วๆ นี้ | ลิงก์ดาวน์โหลด…จะมา, โหลด | `เร็วๆ` with no space before ๆ, and U+00A0 before นี้ in buttons. |
| free | ฟรี | ใช้ได้ฟรีโดยไม่เสียค่าใช้จ่าย | Say it once per screen. |
| open source | โอเพนซอร์ส | โอเพ่นซอร์ส, open source | Royal Institute spelling. Gloss it once as "โค้ดเปิดให้ดูบน GitHub". |
| licence | สัญญาอนุญาต AGPL-3.0 | ไลเซนส์ | FAQ and footer only. |
| no sign-up / no account | ไม่ต้องสมัคร | ไม่ต้องสร้างบัญชี, ไม่ต้องสมัครสมาชิก | A named account stays named: บัญชี Google, บัญชี Trajectonomics. |
| subscription (recurring fee) | ค่ารายเดือน | สมัครสมาชิก, แพ็กเกจรายเดือน | สมัครสมาชิก means sign-up in Thai. |
| ledger / your records | ข้อมูล (OpenRetire), รายการ (OpenJot) | บัญชี | บัญชี keeps a single meaning: bank account. |
| bank account | บัญชี / บัญชีธนาคาร | | |
| slip | สลิป | สลิปธนาคารไทย, e-Slip | |
| expense / income | รายจ่าย / รายรับ (together: รายรับรายจ่าย) | ค่าใช้จ่าย | Matches the app (`i18n.ts`). |
| record | รายการ | บันทึก | Matches the app's "เพิ่มรายการ". |
| category | หมวด | แท็ก (in marketing) | The app's label is หมวดหมู่, the same word in full form. Leave tags out of the site. |
| budget | งบ | | The app's label งบประมาณ is the same word in full. |
| retirement planning (the category) | วางแผนเกษียณ / แอปวางแผนเกษียณ | จำลองการเงิน, การจำลอง | |
| the app's answer (FI date) | หยุดทำงานได้ (เมื่อไหร่) | อิสรภาพทางการเงิน, ผล FI, FI | เกษียณ is the category; หยุดทำงานได้ is the date the app gives. |
| enough to retire | เงินพอเกษียณ(ไหม) | | The hero and the home card. |
| net worth | ความมั่งคั่งสุทธิ | มูลค่าสุทธิ | |
| tax | ภาษีเงินได้บุคคลธรรมดา (first mention), then ภาษี | | |
| tax on request | คำนวณภาษีเมื่อคุณเปิดใช้ | ภาษีเมื่อคุณขอ, ระบบคำนวณภาษี | |
| calculate | คำนวณ | คิดเลข (except "ไม่ได้ให้ AI คิด"), รัน | |
| same input, same answer | ตัวเลขเดิม คำตอบเดิม | ให้ผลแน่นอน, deterministic | ให้ผลแน่นอน reads as "guaranteed returns". |
| not AI | คำนวณด้วยสูตร ไม่ได้ให้ AI เดา | ไม่เรียกโมเดล | |
| as-of date | วันที่ของข้อมูล | วันที่ตั้งต้น | |
| version | เวอร์ชัน | รุ่น | รุ่น = phone model ("รุ่นมือถือ"). |
| demo | ลองใช้แอป (the action), ข้อมูลตัวอย่าง (what it runs on) | พรีวิว, เดโม, ตัวอย่างแอป, ทดลองใช้ | "ทดลองใช้ฟรี" means a free trial, which implies a price later. |
| full screen | เต็มจอ | เต็มหน้า, เต็มหน้าจอ | |
| features | ฟีเจอร์ | คุณสมบัติ | |
| FAQ | คำถามที่พบบ่อย (heading), คำถาม (eyebrow) | คำถามที่หลายคนสงสัย | |
| docs | เอกสาร | เอกสารประกอบ | The docs are English developer docs. The footer's twin is "เอกสารทั้งหมด". |
| store | Google Play | Play Store | |
| tester | ผู้ทดสอบ / กลุ่มผู้ทดสอบ | | Google Play's own button should read "เป็นผู้ทดสอบ" (check the live page). |
| statement (credit card) | ใบแจ้งยอด | บิล, e-Statement (alone) | |
| bug / report | บั๊ก / แจ้ง | issue, เปิด issue | |
| AI agent, CLI, skill, engine, JSON, OCR | — | on product pages | Engine words. They belong in the docs. |

**House style**
- **No pronoun when Thai drops it.** Write "ในเครื่องคุณ" only where "yours, not ours" is the point; never "…ของคุณ" for "your".
- **No sentence subject such as "ระบบ…"** (the system). Name the app or leave the subject out.
- **Questions end on a Thai question word** (ไหม, อะไร, ยังไง, เมื่อไหร่), with no "?". Use the spoken forms ยังไง and เมื่อไหร่. The Royal Institute forms อย่างไร and เมื่อไร are correct, but formal for this audience.
- **Digits for counts:** 6 เดือน, 2 ขั้นตอน (not หกเดือน).
- **No em dash in Thai body text.** Use a space, which is the Thai phrase break. A dash is fine only as the brand separator in `<title>`.
- **Register: friendly and polite, no ครับ or ค่ะ.** The site has no gender.
- **Line breaks.** Chrome breaks Thai inside words using a dictionary, and `word-break: keep-all` does not stop it (tested: `render/keep-360.png`). Copy is the only lever: put a space between phrases, keep each phrase under about 20 letters, and keep transliterations (พรีวิว, เอเจนต์) out of body text, because the dictionary splits them badly.

---

## 5. Problems the copy alone cannot fix

1. **The OpenJot page ends with OpenRetire's footer.** `Layout` defaults to `footer="product"`. So `/openjot/` prints the desktop-app, baht and CLI facts, the tax disclaimer that says "trust the figures traj returns", and links to the traj CLI and skills on GitHub (see the full OpenJot phone shot). Pass `footer="organisation"` on OpenJot. Do the same on OpenRetire once its CLI links go, keeping only the disclaimer there.
2. **The footer disclaimer's raw URL overflows a 360px screen** (horizontal scroll). The rewrite above drops the URL.
3. **The release line still says "traj CLI + traj-onboarding"** (`releaseLine`, generated from the release snapshot) on the OpenRetire footer. Show the desktop app's version or drop it.
4. **The desktop app's screens are English.** The Thai page sells an app a Thai visitor will see in English. I propose stating it in the footer facts (owner to confirm).
5. **The Language menu's accessible name.** `Header.astro` passes `languageSwitchLabel` ("ไทย") as `summaryLabel`, so the control is announced as "ไทย", not "ภาษา". The blog already has a `languageMenuLabel: "ภาษา"`. Give the Site the same key.
6. **Tests that pin strings this changes:** `dictionary.test.ts` (hero headline in both languages, `documentTitle`, `description`, the copy and CLI strings that go) and `dictionary-strings.test.ts` (both sublines, `featureTitles[3]` and `featureCopies[3]`, `footerDisclaimer`, `shareCaption`, `featureCopies[0]`, six features, three facts with "100 MB"). Also `org-dictionary.test.ts` (home headline, unchanged) and `openjot-dictionary.test.ts` (both MeowJot links). The owner approved several of these, so the PR should name each one.
7. **Out of scope, same disease:** `apps/blog/src/lib/dictionary-th.ts` has `footerTagline: "ซอฟต์แวร์จำลองการเงินโอเพนซอร์สฟรีสำหรับ AI agent"`. `th-platform.ts` and `th-sync.ts` were not reviewed. Apply the glossary to them next.
8. **OpenJot privacy wording is bound to ADR 0032** ("kept verbatim from the app's own landing page"). The rewrites keep every claim. If `apps/openjot/site/public/index.html` is still served, change it in the same PR.
