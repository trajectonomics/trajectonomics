---
status: accepted
---

# The OpenJot tester form posts to the Worker, with no script

On 2026-11-29 the owner asked for 12–30 Google Play closed-test testers. The landing page gets a
short sign-up form in English and Thai; the OpenJot Worker stores each address in D1
([ADR 0032](./0032-the-site-serves-openjot-at-openjot.md) already puts the Worker behind
`/openjot/api/*`). This record fixes the shape of that form.

## Decision

- **Plain HTML, no client script.** The form in `OpenJotTesters.astro` posts urlencoded `email`,
  `lang` and an `oj_hp_7` honeypot to `OPENJOT_TESTERS_URL` (`/openjot/api/testers`) on the Worker.
  It sits directly after the hero, uses the page's three-step picture and section classes, and has a
  visible email label and a link to the privacy policy in the page's Language.
- **The Worker owns the write.** `testers.js` validates the address, accepts only a same-origin
  form POST of at most 2048 bytes, caps the table at 500 rows in the insert statement itself, and
  writes only the email, the page language and the time to D1 `openjot-testers` (binding
  `TESTERS_DB`). A repeat address looks like a first sign-up. Nothing is logged, sent to PostHog,
  or stored with an IP address or user agent. The deploy workflow applies the migration before the
  Worker goes out.
- **The result is a redirect, the message is CSS.** The Worker answers 303 to
  `/openjot/#tester-thanks` or `/openjot/#tester-error`. Two `role="status"` elements are hidden by
  CSS and shown with `:target`; they sit before the form so `#tester-thanks:target ~ form` hides it
  without JavaScript. `scroll-margin-top` keeps the fixed header off the message after the redirect.
- **Rejected alternatives.** A Polar waitlist would put the list in a third party's account and need
  a different export; a third-party form service would send the email somewhere the privacy policy
  does not describe; posting to PostHog would mix a person's address into the anonymous events and
  send a persistent identifier where the page promises none. A script-driven fetch would add
  JavaScript to a page that is static HTML and would leave the form broken without script.

## Consequences

- The owner exports the list from D1 and deletes the rows when the closed test ends, or on request.
  The list is private and never enters the repository.
- The privacy policy gains one described purpose (inviting and contacting test sign-ups) in both
  languages, with consent as its PDPA basis.
- The OpenJot page's visual baselines move, so CI refreshes the PNGs; the e2e checks only the form's
  markup and the two `:target` states, never a POST.

## Amendment, 2026-12-03

The thank-you state no longer promises an email. It shows the tester Google Group
(<https://groups.google.com/g/open-jot-close-test>) and the Play testing opt-in
(<https://play.google.com/apps/testing/com.trajectonomics.openjot>) as two links, in that order,
with one line asking for the same Google account on both, and the page's primary and secondary
button styles. A tester finishes the sign-up themselves; no email is sent.

Two facts force this. Google's Play Developer API manages testers only as a Google Group, so the
list the API reads is one a tester joins, and sending mail to arbitrary addresses needs a paid
plan, which this project does not have. The Worker, its D1 write and the `:target` messages stay as
decided above. The typed email is now used only to contact the testers, never to add them to a Play
Console list; the privacy policy says the same in both languages.

## Amendment, 2026-12-07

The page no longer links the APK download. Its hero and closing actions both go to `#testers`, the
sign-up form, because the page now offers only the closed test until Google Play lists the app. The
two thank-you links open in a new tab (`target="_blank" rel="noopener"`), so the thanks state stays
open on the page for the second step. Each link carries a screen-reader hint that says it opens in a
new tab. The `/openjot/download` Worker route stays live for links that already exist.

## Amendment, 2026-12-07: the sign-up is in the hero

The three steps were cut on 2026-12-08 (ADR 0046's amendment of that day); the rest of this amendment stands.

The form and the goal counter are in the OpenJot hero's copy column, and the three steps run under both columns, not in a separate
section after it (owner, 2026-12-07; [ADR 0046](./0046-the-product-pages-speak-to-users-and-the-hero-fits-one-screen.md),
amended the same day). `OpenJotTesters.astro` is now `OpenJotSignup.astro`, which the hero renders, and
the hero renders the steps. The form's markup, the Worker, the ids (`#testers`, `#tester-thanks`,
`#tester-error`) and the `:target` rules are unchanged, so the form still posts to the Worker and hides
itself on the thank-you state with no script. The thank-you links now stack at every width, because in
the copy column two labels side by side would wrap.

> Amended 2026-12-08 ([ADR 0049](./0049-the-openjot-page-is-one-hero-and-one-strip.md)): the closing block is gone; the hero holds the sign-up, and `#install` sits on its copy column.
