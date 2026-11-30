---
status: accepted
---

# The remaining Fumadocs glyphs

The Docs Portal draws the brand's own Slab Cut set (`packages/brand` ADR 0007) everywhere a supported component option reaches. One React component, `src/components/Icon.tsx`, renders the brand's parsed parts in `currentColor`, so no Lucide stroke is copied into this app.

The icons below stay as Fumadocs draws them. Each lives deep inside a Fumadocs component that has no override for just its glyph; replacing one would mean vendoring the component or patching `node_modules`, which this app does not do. They are listed here so the gap is visible and bounded, not hidden.

| Where it renders | File / export | Glyph |
| --- | --- | --- |
| Search result rows | `fumadocs-ui/components/dialog/search.js` — `SearchDialogListItem` | chevron, hash |
| Sidebar language/tab dropdown | `fumadocs-ui/components/sidebar/tabs/dropdown.js` — `SidebarTabsDropdown` | check, chevrons-up-down |
| Page actions | `fumadocs-ui/layouts/shared/page-actions.js` | check, chevron-down, copy, external link, text |
| Mobile drawer close and the sidebar's own collapse control | `fumadocs-ui/layouts/notebook/slots/sidebar.js`, `fumadocs-ui/components/sidebar/base.js` | x, chevron-down, external link |
| Table of contents collapse and its three style buttons | `fumadocs-ui/layouts/notebook/page/slots/toc.js` | chevron-down, text-align-start (aliased as text / align-left) |

The theme switch is **not rendered**: `src/lib/layout.shared.tsx` sets `themeSwitch: { enabled: false }`. If it is ever turned on, the nearest brand glyphs are `palette` for the control and `circle` for the selected swatch; the set has no sun or moon.

What does reach a supported slot is already brand-drawn: the header's full and compact search triggers, the notebook sidebar's trigger/collapse trigger, the page-tree `Folder` chevrons, the search dialog's magnifier and ESC close, code-block copy/check, every MDX heading anchor, the previous/next page chevrons, the landing page's copy/check and the three small contribution-step glyphs. The data site draws `arrow-down`, `arrow-right` and `x` from the same set, and OpenJot's notification draws `pen-line` as an Android vector drawable.
