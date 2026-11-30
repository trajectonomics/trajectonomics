# ADR 0004: The auth pages follow the shared Language rule

## Status

Accepted, 2026-11-30. Amends [ADR 0003](0003-pages-consent-and-deletion.md): the Worker no longer
runs first only for the API, and the consequence that "a Thai person who arrives through an OAuth
flow sees the English page first" no longer holds.

## Context

ADR 0003 served every person page as a static asset and resolved the Language only from the address
in the menu. A Thai browser that opened `/sign-in/` saw English until it switched, and a person who
never switched kept English. On 2026-11-30 the owner made Thai the Language a visitor gets when no
signal chooses, and moved the rule into `@trajectonomics/language`
([Site ADR 0042](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0042-thai-is-the-default-language.md)).
The Site now answers Thai to a visitor with no signal; auth still answered English.

The cookie had the same gap. The Site wrote a host-only `traj_lang` on the apex, which a request to
`auth.trajectonomics.com` never carries, so a Language picked on the Site or the blog never reached
the auth pages, and a pick on auth never reached them.

The auth paths are the addresses other software emits: the OAuth server's `loginPage` and
`consentPage`, the CLI device flow's `verification_uri`, and Better Auth's own error redirect. Their
query is signed, or carries a `user_code`, so a redirect that reorders or re-encodes it breaks the
flow it is trying to keep.

## Decision

- **The Worker runs first for the person pages too.** `assets.run_worker_first` gains `/`, the
  eight English page paths and `/th/*`, and the assets binding is named so the Worker can hand every
  other request back to it. `/api/*`, `/jwks` and `/.well-known/*` still go to Better Auth exactly as
  before; every path that is not an endpoint or a known page is served as the asset it was.
- **A `?lang=` choice on a known page is a 302 to the same page.** A GET or HEAD on a page path in
  either tree carrying `lang` answers 302 to the same path with that parameter removed and every
  other parameter kept byte for byte, `Cache-Control: no-store`, and the shared cookie when the code
  names a Language the rule speaks. The writer is `languageChoiceCookies`: on
  `auth.trajectonomics.com` it expires the old host-only cookie first, then writes
  `traj_lang=<code>; Domain=trajectonomics.com; ...` for one year, so the Site and the blog read the
  same choice. A code the rule does not speak stores nothing and still answers the clean path.
- **An English page follows the chosen Language.** A GET or HEAD on `/`, `/sign-in/`, `/welcome/`,
  `/device/`, `/consent/` or `/account/` whose `chooseLanguage` answer is Thai answers 302 to the
  same page under `/th/`, keeping the raw query byte for byte, with `Cache-Control: no-store` and
  `Vary: Cookie, Accept-Language, CF-IPCountry`. These are the addresses the OAuth server, the CLI
  device flow and the error redirect emit, so they decide. `/privacy/`, `/terms/` and every `/th/`
  page never redirect by rule: a legal page is a destination of its own, and a page already in the
  Thai tree is where the rule would send it.
- **Only exact known paths are redirected.** The path set is closed in `src/core/language-page.ts`;
  a path that merely begins with a page's, a deeper path, or a path in another host's form is handed
  to the assets, so no request can turn the rule into an open redirect.
- **The rule is pure.** `languagePageRedirect` takes the method, path, raw query, host, cookie and
  the two signals, and returns the location, the cookies and the `Vary`; `src/worker.ts` builds the
  response and hardens it with the same security headers as every other Worker answer. A served page
  keeps every header from `dist-site/_headers`, because the Worker returns the assets response
  unchanged and the e2e header check proves it.
- **The menu stores the choice.** Each entry links to the same page with `?lang=<code>`. The
  header's inline script completes that link with the current raw query and hash, joining with `&`
  and never a second `?`, so a signed OAuth query or a device `user_code` survives a switch. Without
  JavaScript the link still stores the choice and changes the Language; the flow is restarted from
  the app, never half-kept.
- **`DEFAULT_LANGUAGE` becomes `ROOT_LANGUAGE`.** English is the Language built at the root tree,
  not the Language a request gets when nothing chooses: that answer is the package's
  `DEFAULT_LANGUAGE`, Thai. The auth pages use the package's `Language` type.

## Considered Options

- **Keep the pages static and resolve the Language only in the menu.** Rejected: the owner made Thai
  the default, and a Thai person arriving from an app would still see English first.
- **Redirect every English page, including the legal pages.** Rejected: a legal page's address is a
  destination a person or an app may name, and the Thai legal page already says the English text is
  official.
- **Keep the host-only cookie and copy it in the page script.** Rejected: the cookie must be readable
  before a page runs, and the menu must work with JavaScript off.
- **Let the Site expire the host-only cookie and auth write only the Domain cookie.** Rejected: auth
  cannot clear a cookie it never receives, and a stale host-only value on the apex would keep winning
  for the Site until the Site was visited.

## Consequences

- A Thai browser that follows an OAuth or device link lands on the Thai page, with its signed query
  intact, without touching the menu.
- A Language picked on any of the three surfaces is one cookie for all of them.
- Every page request now reaches the Worker, which costs one `env.ASSETS.fetch` for a request that
  changes nothing. The assets binding still applies `_headers`, and the e2e check runs it.
- The front page of the auth origin is no longer one cacheable answer for everyone: its `Vary` names
  the three signals, and the redirect is never stored.
