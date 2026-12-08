---
status: partially superseded by [ADR 0020](./0020-the-portal-ships-the-light-theme.md)
---

# The Docs Portal shell spans the page, its header is one row, and its sidebar is Twenty's

The owner named Twenty's docs (`docs.twenty.com`) as the reference and decided the shape in
[docs#91](https://github.com/trajectonomics/docs/issues/91): the whole layout, one header layer, the
Tabs centred with the search in the sidebar, the Site Home at the top of the sidebar, and one Theme
only. This supersedes the width bullet and the `tabMode: "navbar"` half of the Tabs bullet in
[ADR 0004](./0004-docs-portal-shell.md), and it constrains the light/dark selection of its **look
comes from design-system** bullet to a single Theme, the decision
[ADR 0004's brief](../design/portal-shell.md) records (docs#89). The owner chose the light Theme
first and reversed the decision to dark in the docs#89 Run thread on 17 November 2026; the bullet
below records the reversal.

- **The shell spans the page.** The notebook layout's two side gutters are zero: the sidebar sits
  flush at the left page edge, the table of contents at the right, and the reading column keeps
  Fumadocs' 900px measure, centred in the flexible page track. The home layout (Landing Page, 404
  page) keeps the 1400px cap. The column template is the component's, passed through Fumadocs'
  `containerProps`; the reading column's cap and centring are the shell geometry stylesheet's.
- **The header is one row**, 56px: the wordmark at the left, the header Tabs centred, and no other
  control. The Tabs stay in the header as links while the layout runs in the sidebar Tab mode
  (`tabMode: "sidebar"`), which draws no second row and sets the one-row height; the sidebar's Tab
  dropdown, which that mode renders at every width, is hidden from `lg` up, so the Tabs appear once
  per breakpoint. The current Tab keeps `aria-current="page"` and the built-page check that reads
  the header still passes.
- **The search and the Site Home live at the top of the sidebar.** A bordered Site Home button,
  labelled `trajectonomics.com ↗` (relative `/`, full document load, no prefetch), sits above the
  search trigger, a hairline closes the block, and the tree follows at Twenty's rhythm. The sidebar
  is not collapsible, because the search lives in it and a collapsed sidebar would strand the
  search. Below `lg` the drawer carries the same block above the Tab dropdown.
- **The portal was dark only (superseded by [ADR 0020](./0020-the-portal-ships-the-light-theme.md)).** The theme provider forced `dark`, the theme switch is off in both
  layouts, and the seam declares `color-scheme: dark`, so a reader without JavaScript gets dark
  too. The light Theme CSS and its seam stay loaded and mapped: light's return is that one value
  plus the switch. The owner chose the light Theme first and reversed it to dark on 17 November
  2026, in the docs#89 Run thread.

## Considered Options

- **Cap the header at the layout width (the earlier reading of the issue).** Rejected: the owner's
  reference has no capped island, and a full-width header over a capped body leaves the header's
  items detached from the sidebar.
- **Keep the two-row header.** Rejected: the owner asked for one layer, as the reference has.
- **Centre the Tabs and keep the search in the header.** Rejected: the centred Tabs collide with
  the search between 1024 and 1280px, and the search cannot move into a collapsible sidebar without
  being stranded.
- **A custom header component.** Rejected for now: keeping Fumadocs' header keeps the sticky
  offsets, the mobile trigger and the header-height variable the library's, and the shell
  stylesheet can centre the Tabs.

## Amendment (2026-11-18, docs#75): the mark at the left of the row

The header bullet's "the wordmark at the left" is the Site's glyph tile (docs#75): the assets
package's `logo/mark.svg` on a tile painted from the Theme's primary roles, 32 px, linking to
`/docs/` under the accessible name "Trajectonomics Docs" on every page of the Portal. The row keeps
its 56px height and the Tabs their centring; only the mark changes, and the shared layout options
carry it so no page can pick another.

## Amendment (2026-11-18, docs#77): the agent line in the top block

The Portal publishes an Agent-readable form of every page, and each page says so ([ADR 0010](./0010-the-portal-serves-markdown-by-request.md)). One muted line, "For AI agents: this page as Markdown · the Docs index", joins the page's top utility area: at the top of the docs pages' sidebar block, above the Site Home button, and in the Landing Page's header link row beside Site Home — never in the Landing Page's body, which this ADR's home layout keeps to the Landing Page's own parts. The line is text with two links named "Markdown" and "Docs index"; it adds no control, no banner and no colour role, and the Site Home button stays above the search inside the block.

## Amendment (2026-11-21): the agent line leaves the shell

The docs#77 amendment above put a visible agent line in the sidebar's top block and in the Landing Page's header link row. A reader has no use for a sentence addressed to an Agent, so it is withdrawn from both. The top block is again the Site Home button above the search, the Landing Page's header link row again carries the Site Home link alone, and the sidebar block no longer takes the page's path. The pointer for an Agent moves to the top of the page's body, where no reader meets it ([ADR 0010](./0010-the-portal-serves-markdown-by-request.md)).

## Amendment (2026-11-22): the header brand is the blog's, and it is the way back

The owner asked for the Portal's logo and its way back to the Site Home to work as the blog's do. The header's brand is now the blog's: the Site's glyph on a tile, 32 px and 40 px from `sm` up, links to the Site Home (`https://trajectonomics.com/`, full document load, no prefetch) under the name "Trajectonomics home", and a `Docs` marker in the brand's display face (Aleo, light) beside it links to the Landing Page under the accessible name "Trajectonomics Docs", which the built-page check still reads. This supersedes the docs#75 amendment's single tile linking to the Landing Page.

The tile is the way back, so the sidebar's bordered `trajectonomics.com ↗` button and the home layout's header link go: the sidebar's top block is the search above the hairline, and the home layout carries no header link items. Its phone menu would then open an empty panel, so the menu's trigger is not drawn. A phone reaches the Site Home from the header at every width, as on the blog.

## Amendment (2026-11-27): the header row is 64px on the shared frame

The header row grows from 56px to 64px so the bar does not move when a visitor travels between the
Site, the blog, the data site and the Portal. The brand is the shared 40px tile and `Docs` the
shared display-face marker from `@trajectonomics/brand/header.css`; inside the full-width header the
bar is capped at 94.5rem and centred, with the shared 1rem and 2.5rem inset, while the header's
hairline and background still span the page. The Tabs stay centred on the page and no sidebar offset
changes: the one row still sets the sidebar's top.

## Amendment (2026-11-27): left brand, centre Tabs, right search on every page

The header's layout is now the same on all four static sites: where you are at the left (the glyph
tile and the `Docs` marker), this site's sections in the centre, and only tools at the right. The
Tabs take the centre of every Portal page at `lg` and up, the Landing Page's header included; below
`lg` the notebook's sidebar Tab dropdown and the Landing Page's body links carry them, and the
Landing Page's header draws none. Neither Tab is current on the Landing Page, which belongs to no
Tab; a Tab page still marks its own with `aria-current="page"`.

The search leaves the sidebar's top block for the header's right slot, so it sits in the same place
on every page: the full field from `lg` up and the icon-only trigger below it, which keeps the
library's "Open Search" accessible name. The trigger is a full-round pill (a circle when
icon-only), the shape ADR 0004's flat shell allows beside its 4px and 6px corners, with a 1px hairline, the muted text role, and the shared frame's 2px focus ring at a 4px
offset. The sidebar's top block keeps only the Tab dropdown and, in the drawer, the close button;
a phone reaches search in the header, never behind the drawer.
