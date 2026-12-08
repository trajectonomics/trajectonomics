---
status: accepted
---

> Amended on 2026-12-03: the root is now the organisation's home, and the OpenRetire page has its own address; see [ADR 0045](./0045-the-home-states-the-goal-and-openretire-gets-its-own-page.md).

> On wide screens the hero is two columns again; see [ADR 0041](./0041-the-openjot-hero-is-two-columns-again-on-wide-screens.md).

# The OpenJot page is live, and the home's hero moves to it

On 2026-11-28 the owner asked for the OpenJot page to match the home page and for the interactive
thing to be the app in the hero, not the tabbed tour [ADR 0038](./0038-the-openjot-page-shows-the-app-through-one-tabbed-phone.md)
put below it. The tour was a picture of the app that a visitor could swap; the owner wants the real
app, as the home's hero is the real Dashboard ([ADR 0035](./0035-the-hero-is-the-live-demo.md)). This
record reverses that tour and the chips, restores the screens row and the features grid, and puts the
OpenJot Demo in the hero behind a click-to-load phone frame. It supersedes ADR 0038 in part.

## Decision

- **The hero is the home's stage.** `HeroStage.astro` owns the `.hero-stage` section, the pixel-blast
  field, its drift layer, the click ripple and the ripple script, and both landing pages render it.
  The home's markup and look stay what they were; the OpenJot page gains the same ground, the same
  centred column, a `Badge` pill with `heroEyebrow`, the existing headline and lede, the two existing
  buttons, and the requirement and releases-link lines. The old side-by-side hero disappears.
- **The live app is the OpenJot Demo in a phone frame.** `OpenJotWindow.astro`, modelled on
  `LiveWindow.astro`, draws a portrait frame of about 390 × 844, at most 24 rem wide, with the mascot
  peeking over its top edge. The screenshot poster `/openjot/home.webp` (`fetchpriority="high"`, its
  real alt) is the facade, and the whole facade is a link to `/openjot/demo/?lang=<language>` with a
  visible "Try the app" label. The app starts on a click or on the visitor's first interaction on the
  page, exactly as the home's window does; a modified click still follows the link. The frame is
  revealed after its load event, focus moves to it when the facade had it, and `<noscript>` shows the
  poster alone. Under the phone, one line says it is live with sample data and what to try, and an
  "Open full screen" link goes to the same address. There are no zoom controls: the app is already
  drawn for a phone.
- **Why click-to-load.** The OpenJot build on the Site ships SvelteKit, Tailwind and the app's whole
  component tree, far beyond the Site's 10,000-byte program JavaScript budget. Loading it with the
  page would put the app's own JavaScript in the page's budget and in Lighthouse's first load. A
  facade starts it on the visitor's first interaction, as ADR 0035's Dashboard window does, so the
  page itself stays inside its budget and a visitor who never interacts downloads none of it.
- **The screens row and features grid come back.** `OpenJotScreens.astro` and its CSS return: four
  screenshots side by side with their captions before ADR 0038, and no tabs. `OpenJotFeatures.astro`
  returns after it with the current six titles and copies, all visible, in the home's bordered
  `.features` grid with a three-column wide-screen variant and the home's small-card mascot poses on
  four cards; the supported-apps line sits under the grid. The tour component, its CSS, `tourTabTitles`
  and `chipsLabel` are deleted.
- **The sections alternate like the home's.** The hero is on the background surface, the screens on
  the muted one, the features on the background, privacy on the muted, install on the background,
  the FAQ on the muted and the closing on the background. Only those surface classes change in the
  privacy, install, FAQ and closing sections; their content is untouched.
- **The in-app browser note is a real in-app-only banner.** The note is an `<aside>` at the very top
  of the page, above the header, through a named slot in `Layout.astro`. It is `hidden` in the
  markup, and a tiny inline script right after it removes `hidden` only when the user agent matches
  Instagram, Facebook's in-app browsers or LINE. No CSS rule sets a display that could override
  `[hidden]`, so a visitor with no JavaScript never sees it. This replaces the note that showed to
  everyone under the download button (#992): it kept the note open so that a visitor whose download
  fails inside one of those apps would not have to find it, and the banner does that for exactly
  those visitors.
- **The Site serves the app's Demo build.** The Site depends on `@trajectonomics/openjot` and its
  turbo `build`/`check` depend on `@trajectonomics/openjot#build:demo`. The build copies
  `apps/openjot/build-demo/` to `dist/openjot/demo/`, and `_headers` gives `/openjot/demo/*` the same
  scoped policy as `/demo/*`. The build checks judge files under `openjot/demo/` by the Demos' rules
  (home present, links stay under their own base, policy present) and not by the Site's page rules;
  `/openjot/index.html` stays a Site page. The OpenJot app's own record of the Demo build is
  [its ADR 0007](../../../openjot/docs/adr/0007-the-demo-build-runs-the-app-on-synthetic-data.md).

## Consequences

- The OpenJot page now has the home's hero, its live window's click-to-load cost, and a page weight
  close to the home's, while the app itself is a second build the Site copies.
- The `openjot/demo/` prefix is a Demo prefix in the Site's build rules, so no Site page rule applies
  to the app's own HTML; the two Demo patterns are the only paths a `_headers` policy may name.
- An app change now re-checks and redeploys the Site: `browser.yml` and `deploy.yml` watch the app's
  Demo inputs.

> Amended by ADR 0046 (2026-12-06): the badge, the APK and requirement line, the releases link and the screenshots row are gone; the hero keeps the live phone, the download and the tester sign-up, and the whole hero fits the first screen.

> Amended 2026-12-08 ([ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md)): the features grid is gone; four short items in one strip under the hero replace it.

> Amended by ADR 0051 (2026-12-08): the hero is `PageHero`, with no ground or mascot peek, and the closing block is gone.
