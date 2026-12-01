# ADR 0005: The blog follows the shared Language choice and ships the dark Theme

## Status

Accepted, 2026-11-28. Amends [ADR 0004](0004-the-blog-is-served-under-the-sites-host.md), whose
"no `run_worker_first`" bullet no longer holds, and follows the Site's
[ADR 0020](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0020-the-site-has-one-address.md)
(one address, one stored Language choice) and
[ADR 0016](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0016-the-site-ships-the-dark-theme.md)
(production ships the dark Theme).

The Theme half of this record is superseded by [ADR 0008](0008-the-blog-ships-the-dark-theme-only.md)
on 2026-12-01: every build ships the dark Theme only. The Language decisions still hold.

## Context

The Site has one address and resolves the Language from a first-party cookie, `traj_lang`, written
only when a visitor picks a Language in the menu. Its ADR 0020 states the contract: `Path=/`, so
"if the user already set it, it is in every app". The blog did not keep it. Its Language menu linked
straight to the other Tree, so picking Thai on the blog wrote nothing, and `/blog/` always answered
in English even when the cookie said Thai. The Site's header also linked `/blog/` from its Thai
page, so a Thai reader landed in the English tree.

The blog also followed the device's `prefers-color-scheme` in every build, while the Site and the
Docs Portal ship only the dark Theme in production. On a light device the blog was light beside a
dark Site.

## Decision

- **The Language menu stores the shared choice.** Each entry links to the same page in its Tree with
  `?lang=<code>`. A native `<details>` disclosure keeps working with JavaScript off, and a link is
  a plain GET, so nothing else is needed.
- **The Worker answers the choice.** A GET or HEAD under `/blog` carrying `lang` answers 302 to the
  same path without the parameter, keeps every other parameter, and adds `Cache-Control: no-store`.
  A code the blog speaks (`en` or `th`) also sets `traj_lang=<code>; Path=/; Secure;
  SameSite=Lax; Max-Age=31536000`, the exact cookie the Site writes. An unknown code sets nothing
  and still answers the clean path. The rule is a pure function in `src/lib/language-choice.ts`,
  unit-tested beside the Worker.
- **The English front page follows a stored choice, and nothing else does.** `/blog/` and `/blog`
  with `traj_lang` naming another Language answer 302 to that Tree's front page with
  `Cache-Control: no-store` and `Vary: Cookie`. With no cookie or an English one they serve as
  before. A deep English page is a shared link and never redirects: `/blog/guides/...` stays the
  English page, and `/blog/th/` stays reachable whatever the cookie says.
- **The old host still answers first.** `oldHostRedirect` runs before the Language rule, so the
  301s of ADR 0004 keep their shape and carry the query string, including `lang`, to the new host.
- **The Worker runs first under `/blog`, then falls through unchanged.** A query string cannot be
  matched by a static asset rule, so `assets.run_worker_first` lists `/blog` and `/blog/*`: the two
  paths that need the cookie read. Every request that is not a Language choice or the English front
  page goes to `env.ASSETS.fetch` untouched, and a miss still gets the Not-found Page.
- **A production build ships only the dark Theme.** `bun run build` writes `data-theme="dark"` on
  every page, carries no Theme script, and states one `theme-color` of the dark Theme's background
  with no `media`, exactly as the Site's ADR 0016 records. A preview build (`bun run build:preview`)
  keeps both Themes and the device script, so the light Theme stays renderable, capturable and
  tested; `bun run screenshots` captures from that preview build.

## Consequences

- Every page under `/blog` runs the Worker before its asset. The fall-through is one `env.ASSETS.fetch`
  call, and the old host no longer depends on running before the assets: an old-host path that
  already carries `/blog/` now answers the 301 too, where ADR 0004 let the assets serve it.
- A visitor who picks Thai on the blog now lands in the Site's Thai page when they follow the logo,
  and a Thai visitor who opens `/blog/` reaches the Thai Tree. The Site's header links `/blog/th/`
  from its Thai page.
- An English deep link never moves, so a shared Post keeps its address even for a reader whose cookie
  says Thai.
- Production looks the same on a light device as the Site does. The light Theme is still built by a
  preview build, so the committed screenshots keep both device schemes.
