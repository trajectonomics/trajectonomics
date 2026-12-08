---
status: accepted
---

# The Landing Page takes the Site's format

On 2026-12-08 the owner asked for every page to take the organisation home's format
([site ADR 0051](../../../site/docs/adr/0051-every-page-takes-the-home-s-format.md)): the copy on the left,
the live picture on the right, a quiet strip of trust facts under both, and sections that each open with
one eyebrow, one heading and one short lede. This record applies that format to the Docs Portal's Landing
Page. The Portal is React (Fumadocs), so the components are ported, not the Site's Astro files.

## Decision

- **One hero, `PageHero`.** It has the eyebrow "Docs", the headline with its accent line (the words the
  Landing Page already had), one sentence of lede, one filled primary link to the first Tab, a text link
  with an arrow to the second Tab, and on the right the prompt card (`AgentPrompt`) as it was. The hero is
  flat on the page's surface, with no ground and no release pill.
- **Trust facts.** `TrustStrip` sits under the hero with three facts the Portal already states
  (`src/lib/trust-facts.ts`), and adds no claim.
- **Sections.** `AudienceEntries` and `AgentRoutes` each open with the home's head: an eyebrow, one `h2`
  and an optional lede. They alternate the page surface and the muted surface. Their cards are the home's
  small cards, an icon, a title and one line. Each Agent route keeps its copy control, because the copy
  is what the route is for.
- **The closing block is gone.** `LandingEnding` (Site Home, Source, License and the wave Mascot) is
  removed, as [site ADR 0051](../../../site/docs/adr/0051-every-page-takes-the-home-s-format.md) removed
  closings. The Site Home is still one click away in the header's brand tile.
- **The release line leaves the page.** The hero no longer states the newest `traj` release. The Markdown
  twin keeps it, because an Agent reads which release the Portal documents.
- **The stylesheets are ported inside the seam's rules.** `page-hero.css`, `trust.css` and `sections.css`
  keep the Site's layout and colour rules. Font faces and sizes are Tailwind utilities, because the seam
  owns the faces and the scale (`theme-seam.test.ts`). The Site's bevelled primary corner is not ported,
  because the seam declares no corner of its own (`theme-seam-shape.test.ts`), so the primary keeps the
  shell's radius.

## Considered Options

- **Keep the picture of the question's path** (you, your Agent, `traj`) in the hero's left column.
  Rejected: the format puts one picture on the right, and [`DESIGN_PRINCIPLES.md`](../../../../DESIGN_PRINCIPLES.md)
  asks for one focal point per screen.
- **Copy the Site's Astro components.** Rejected: the Portal renders React through Fumadocs, and the Site
  ships no UI framework.

## Consequences

- The built Landing Page check reads the audiences section, the one place the body links each Tab once. The
  hero's two start links also lead into the Tabs, so the check no longer counts the whole body.
- The browser spec holds the hero's headline, lede and primary action inside the first screen at 360 × 780
  and 1280 × 800, and holds the Landing Page to no sideways scroll at 320 px.
- [ADR 0009](./0009-shell-spans-the-page-one-header-row-and-twentys-sidebar.md) and
  [ADR 0018](./0018-the-portal-carries-the-mascot.md) still hold for the header and the Mascot's place on
  the prompt card. The Mascot's wave pose is no longer drawn on the Landing Page.

## Amendment (2026-12-09, review)

- The hero is flat: the prompt card loses its drifting glow and its peeking Mascot, as the Site's hero has
  neither. The glow also scrolled the page sideways at 360 to 1024 px.
- The third trust fact is "Thai income tax". `traj` computes Thai tax only; the US rules live in the engine
  package and no command reaches them.
- The visible "Agents start at llms.txt / index.md" row leaves the landing. The page's `<link rel="alternate">`,
  `index.md` and `llms.txt` still carry what an Agent needs.
