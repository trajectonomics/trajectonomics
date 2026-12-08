---
status: accepted
---

# The top bar groups the apps and the learning pages, and lists Sync and Platform

On 2026-12-08 the owner asked to group the top bar and to add the Sync and Platform pages to it. The
bar then held five flat links (OpenRetire, OpenJot, Data, Blog and Docs), so a visitor reached the
Sync page and the Platform page only from the home or the footer.

## Decision

The bar's centre holds three entries, in this order:

- **Apps**, a disclosure of OpenRetire, OpenJot and Sync. Each item is its name and a muted line under it
  that says what the page is: "Retirement planner", "Expense tracker" and "Every device" (Thai: วางแผนเกษียณ,
  จดรายจ่าย and ทุกอุปกรณ์).
- **Platform**, a plain link to the Platform page.
- **Learn**, a disclosure of Docs, Blog and Data, with no lines under the names.

The labels are "Apps", "Platform" and "Learn" in English, and "แอป", "แพลตฟอร์ม" and "เรียนรู้" in Thai.
Sync keeps its name in Latin in both Languages, as the Sync page does. The Docs Portal, the blog and
the data site keep their own headers and their own Workers, so the grouping is the Site's alone.

The two disclosures are the Language menu's pattern (`NavMenu.astro` beside `LanguageMenu.astro` in
`@trajectonomics/site-header`), so they add no script: one open at a time, Escape, focus out, outside
tap and the fine-pointer hover all work as the Language menu's do ([ADR 0005](./0005-page-weight-and-web-font-budget.md)).
A group that holds the current page underlines its summary, and its current item carries
`aria-current="page"`. Below 48 rem a group is a full-width row of the menu sheet, and its pages open in
the sheet as full-width rows of their own.

## Consequences

- Every page's header changes, so the visual baselines in `e2e/visual-snapshots/` are deleted and CI
  writes them ([apps/site AGENTS.md](../../AGENTS.md), rule 6).
- The Sync page is linked from every Site page, so the comment on `SYNC_PATH` no longer says nothing
  links it.
- The one menu script binds every disclosure in the document when it runs, and it runs where the Language
  menu sits. So a group must come before the Language menu in the markup, which the centre column already
  does. A group placed after the Language menu would need a script of its own.
- A browser without the Popover API (older than Chrome 114, Safari 17 or Firefox 125) shows the phone
  menu as a scrolling row, where an open group's panel is clipped. The flat links worked there; the
  groups do not. This is accepted: every browser the Site supports has had popover since 2024.
