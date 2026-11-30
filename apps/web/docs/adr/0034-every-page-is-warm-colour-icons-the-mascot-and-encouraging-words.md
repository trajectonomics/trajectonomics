---
status: accepted
---

# Every page is warm: colour, icons, the mascot and encouraging words

The owner decided on 2026-11-28 that the Dashboard and its Demo had come to feel "too sad": its figures drew on the neutral palette and one orange, so a good month, a warning and a failed check looked alike, and nothing marked a moment as one to look at. [Brand ADR 0006](../../../../packages/brand/docs/adr/0006-status-soft-and-chart-colours-and-the-mascot-join-the-brand.md) added the colour roles and the Mascot Poses. This ADR wires the shared pieces into `apps/web`; each page's own redesign is a later change.

## Decision

> Colour carries meaning, a small icon marks every page and card, the mascot appears at named moments, and words encourage. The structure does not change: one focus point, the same control in the same place, and every cheerful word only where the figures say so (design principle 10).

### The mascot

The brand's cut-out poses are copied from `@trajectonomics/brand/current/mascot/` into `public/mascot/` before every build by `scripts/mascot-poses.ts`, the way the Favicon Set is. The folder is gitignored; the committed `hello.webp` is gone.

`Mascot` draws one pose at a display height: `sm` 40px, `md` 80px, `lg` 160px, with the width its file's aspect ratio gives it (`mascotBox`). A pose may be drawn only at a size its file supports with at least 1.5 times the height, so a large pose stays sharp on a high-density screen. The mascot is decoration (`alt=""`, `aria-hidden="true"`), takes no pointer or focus, and never prints.

- **At most one per screen.** A page with a focus point may show only `sm` in its header; `md` and `lg` belong to screens without figures: the error page (`lost`, `lg`), the first run (`wave`, `lg`) and an empty state (`open`, `md`).
- **Never where it would interrupt the answer.** No mascot inside a chart, an SVG, a table, a form, a drawer, an alert, a link or a button.
- **Never beside bad news.** A run-out, a refusal and a warning keep their words and their state icon, not a cheerful robot.
- **Hidden in print**, with the page icon tile and every other decoration.
- `browser/focus-point.ts` fails more than one mascot per screen, or one inside those elements, and `browser/print.e2e.ts` fails a printed mascot.

### The page icon and the card icon

`pageIcon(path)` reads the navigation's own icon for the page (a child page takes its parent's). `PageFrame` draws it in a soft accent tile before the `h1` when the page has no `leading` snippet. Home's greeting mascot is the `leading` snippet, and it renders only when the Snapshot is ready, so Home's hello and the first run's wave never show together.

`Card` takes an optional `icon`; with none and an `href`, it draws the linked page's icon before the title. The icon is `size-4 text-accent`, inside the heading, and no tint or background goes on an `a` or a `button`: a link or button with its own fill counts as a primary action in the focus-point check.

### The state icons

`StateIcon` is the one shape for a status: ok `circle-check` in success, done `party-popper` in accent, warning `triangle-alert` in warning, behind `clock` in info, info `info` in info, error `circle-alert` in destructive. Each is a Slab Cut icon from the brand's set, drawn through `Icon.svelte` in its one state colour and never opted into the accent ([ADR 0048](0048-the-dashboard-draws-the-brands-own-icons.md)). With a `label` the icon is `role="img"` with that accessible name; without one it is `aria-hidden` and must sit beside a word (design principle 9). `Badge` gains the `success`, `warning`, `info` and `done` tones, each drawing its state icon on its soft tint; its existing tones are unchanged.

### On paper

The print reset turns the new soft tints white and keeps the status and chart colours of the light Theme, so a printed page is black on white with its statuses still readable, whichever Theme the screen showed. `src/styles/print-css.test.ts` reads the light Theme's CSS through the package's exports and fails a reset value that drifts from it.

## Considered alternatives

- **A mascot beside every figure.** Rejected: it would compete with the answer, and a chart with a robot in it is a chart a person reads more slowly.
- **A status colour without an icon.** Rejected: colour alone fails a person who cannot see it, and the state icons are the shape that carries the same meaning.
- **Redrawing the status icons to match the mascot.** Rejected: Lucide is the set the navigation already draws, and a hand-drawn icon set drifts.
  - Superseded in part by [ADR 0048](0048-the-dashboard-draws-the-brands-own-icons.md): the Dashboard now draws the brand's own Slab Cut set, in one colour for a state.
- **A light-theme print stylesheet with the tints.** Rejected: a tinted card on paper spends ink on decoration, so the soft roles print white and the ink keeps the semantic colour.

## Consequences

- The Dashboard and its Demo can say ok, done, warning, behind, info and error in one shape and one colour, on a page and on a card, without a colour literal outside the brand.
- The mascot is a build asset from the brand, so a pose change is a brand change and this app copies it; nothing else in `apps/web` holds a copy.
- A new page gets its icon tile for free from the navigation; a page outside the navigation gets none.
- Later pull requests may add a mascot to a named moment or a card icon, within the rules above, without changing the shared pieces.
