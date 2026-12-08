---
status: accepted
---

# The OpenJot hero is two columns again on wide screens

On 2026-11-29 the owner asked for the phone demo beside the title and buttons on wide screens. ADR 0039 gave the OpenJot page the home's centred column, but OpenJot is a phone app: in a centred column the first screen reads thin and most of the app sits below the fold. This record keeps that centred, stacked hero below 64 rem and puts its copy and phone side by side from 64 rem up. It supersedes ADR 0039's centred column on wide screens only.

## Decision

- **One grid, no reordering.** `OpenJotHero.astro` gives `HeroStage` the `openjot-hero` class and wraps the existing `.hero-rise` copy and `.hero-app` phone in `.openjot-hero-grid`. From 64 rem that wrapper is a 72 rem grid aligned with the page's `.section-inner` edges: the copy in a flexible left column, the phone in the right, vertically centred against it. The pill, headline, lede, buttons and meta lines keep their document order before the phone, so keyboard and screen-reader order do not change, and the `.hero-rise` entrance animation still runs.
- **The phone keeps its real size.** Its width is `clamp(20rem, calc((100svh - 11rem) * 390 / 844), 23rem)`; the screen keeps the app's 390 × 844 ratio and the iframe is never zoomed or transformed. The buttons may wrap onto two rows, with the primary first.
- **The ground clears the copy.** Only under `.openjot-hero`, the blast field, rim and ripple masks gather the squares behind and to the right of the phone, leaving the left column clean. The mascot peeks over the frame's top edge at 5.5 rem, seated 1 px into it, with only enough room under the fixed header for the peek.
- **Below 64 rem nothing changes.** The centred, stacked hero, the mascot sizes and the ground keep the ADR 0039 layout.

## Consequences

- At 1280 × 800 the copy and the phone's "Try the app" label share the first screen; at 1440 × 900 the whole frame fits. The OpenJot visual baselines move; every other page's do not.
- The new `openjot-hero.css` is scoped to the OpenJot hero, so the home page's hero stays exactly as it was.

> Amended by ADR 0046 (2026-12-06): the phone shrinks with the viewport instead of keeping its 20-23 rem size, and the whole phone now fits the first screen at every width, not just the "Try the app" label.

> Amended by ADR 0051 (2026-12-08): the two columns come from `PageHero`, and the phone sits in the hero's picture column.
