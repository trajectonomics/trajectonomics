# OpenJot's short links

OpenJot's landing page is part of the Trajectonomics Site at
**<https://trajectonomics.com/openjot/>**. This Worker, `moojot-site`, keeps the rest of what the
old site still needs under the same host:

- the download short links (`/openjot/download`, `/openjot/download/checksums`, and a source link
  for each place OpenJot is posted);
- the release API (`/openjot/api/release`);
- the Google Play closed-test sign-up endpoint (`/openjot/api/testers`), which stores the email in D1;
- the investment price feed (`/openjot/prices/v1/crypto.json`), built from Bitkub's public THB
  ticker for the app's holdings (ADR 0014);
- the first-party PostHog proxy (`/openjot/ingest/*`), which the app uses;
- the retired MeowJot alternative address, **<https://trajectonomics.com/openjot/meowjot-alternative/>**,
  which answers 301 to the Thai OpenJot vs MeowJot comparison post on the blog (`apps/site` ADR 0047).

Every other `/openjot/...` path belongs to the Site. The old hosts
`openjot.trajectonomics.com` and `moojot.trajectonomics.com` stay attached only to redirect here
and to keep relaying analytics from installed apps.

This Worker has no static assets: every other `/openjot` path it reaches answers 404.

| Path | What it is |
|---|---|
| `worker.js` | Worker entry. It owns the `/openjot` paths in `routes` and `run_worker_first`. |
| `release.js` | Request router, the old-host redirects, and the newest `openjot-v*` release lookup. It reads the monorepo's releases (API first, github.com when Cloudflare's shared IPs are rate limited), falls back to the archived `trajectonomics/moojot` release until the first `openjot-v*` exists, then caches the answer for 5 minutes. |
| `testers.js` | The `/openjot/api/testers` POST: validation, the honeypot, the capped insert into D1 and the redirect back to the page's `:target` message. No logging, no analytics and no IP address or user agent. |
| `prices.js` | The investment price feed: `/openjot/prices/v1/crypto.json` built from Bitkub's public THB ticker, cached at the edge for 15 minutes with a last-good copy for 7 days (ADR 0014). Every other class is a 404. |
| `tracking.js` | Source links (`/openjot/go/…`, `/openjot/download/…`), cookieless counting of clicks and downloads, and the `/openjot/ingest` proxy to PostHog |
| `migrations/0001_testers.sql` | The D1 `testers` table (email, language, created_at), applied by the deploy workflow. |
| `release.test.js`, `testers.test.js`, `tracking.test.js`, `prices.test.js` | Tests |
| `wrangler.jsonc` | Worker `moojot-site`: zone routes for `trajectonomics.com/openjot/*` and the custom domains `openjot.trajectonomics.com` and `moojot.trajectonomics.com`. No `assets` block. |

## Links that matter

- `https://trajectonomics.com/openjot/download` redirects (302) to the `.apk` in the newest
  `openjot-v*` GitHub release. Use this short link in reels and bios. Before the first one it uses
  the archived `trajectonomics/moojot` release; only when neither exists does it land on the
  Site's OpenJot page.
- `https://trajectonomics.com/openjot/download/checksums` redirects to that release's `SHA256SUMS`
  through the same lookup.
- `https://trajectonomics.com/openjot/api/release` returns
  `{ "release": null | { version, apk: { name, size, url }, checksumsUrl, … } }`.
- `https://trajectonomics.com/openjot/api/testers` accepts a POST from the landing page's sign-up
  form and redirects (303) to `/openjot/#tester-thanks` or `/openjot/#tester-error`.
- `https://trajectonomics.com/openjot/meowjot-alternative/` (and anything under it) answers 301 to
  `https://trajectonomics.com/th/blog/compare/openjot-vs-meowjot/`, keeping the query. Other methods
  answer 405. The page itself retired on 2026-12-07.

## Source links

Use a different link for every place you post, so PostHog can tell which one brings people in.
Each click and each download is counted by the Worker, without cookies, even when the visitor
declines the cookie banner.

- `/openjot/go/<source>` opens the landing page tagged with `utm_source` / `utm_medium` (best for
  bios: the page explains how to install).
- `/openjot/download/<source>` downloads the APK straight away (best when the post already
  explains the install).
- Add a campaign as a second part, for example `/openjot/go/ig/reel-12` or
  `/openjot/download/tiktok/launch`. Use lowercase letters, digits, `-` and `_`, up to 40
  characters.
- A `?lang=` on a `/go` link is not forwarded: the Site's `?lang=` stores a choice and redirects,
  which would drop the `utm_*` tags, so the landing page resolves the Language as it does for any
  visitor.

| Where | Landing page | Direct download |
|---|---|---|
| Instagram | `trajectonomics.com/openjot/go/ig` | `trajectonomics.com/openjot/download/ig` |
| Facebook | `trajectonomics.com/openjot/go/fb` | `trajectonomics.com/openjot/download/fb` |
| X | `trajectonomics.com/openjot/go/x` | `trajectonomics.com/openjot/download/x` |
| Threads | `trajectonomics.com/openjot/go/threads` | `trajectonomics.com/openjot/download/threads` |
| TikTok | `trajectonomics.com/openjot/go/tiktok` | `trajectonomics.com/openjot/download/tiktok` |
| YouTube | `trajectonomics.com/openjot/go/yt` | `trajectonomics.com/openjot/download/yt` |
| LINE | `trajectonomics.com/openjot/go/line` | `trajectonomics.com/openjot/download/line` |
| GitHub | `trajectonomics.com/openjot/go/gh` | `trajectonomics.com/openjot/download/gh` |
| QR code / print | `trajectonomics.com/openjot/go/qr` | `trajectonomics.com/openjot/download/qr` |

Any other slug works too and becomes its own source (`/openjot/go/pantip` →
`utm_source=pantip`). The known slugs and their mediums are `SOURCES` in `tracking.js`.

In PostHog, the events are:

- `link_clicked`: a `/openjot/go/…` link. Properties `source`, `medium`, `campaign`, `link`,
  `country`, `platform`, `in_app_browser`.
- `apk_download`: any `/openjot/download…` hit, with the same properties plus `via` (`link` for
  `/openjot/download/<source>`, `page` for a button on the Site's OpenJot pages, `direct`
  otherwise), `outcome` (`apk`, `coming_soon`, `releases_page`) and `apk_version`.
- Visitors who allow cookies also get PostHog's normal web analytics (`$pageview`, autocapture),
  with the `utm_*` tags as the referrer source. Download buttons carry
  `data-ph-capture-attribute-cta`.

Bots and link-preview fetchers (Facebook, WhatsApp, Telegram, Slack, Discord, …) are not counted.

## Tester sign-ups

The OpenJot page's form posts to `/openjot/api/testers`. Each accepted post stores the email, the
page language (`en` or `th`) and an ISO-8601 UTC time in D1 database `openjot-testers`, binding
`TESTERS_DB`. Nothing else is stored: no IP address, no user agent, and no analytics event. A
repeat email is a success and does not add a row; the table is capped at 500 rows, and a full
table refuses new sign-ups. The email is never logged.

From `apps/openjot/site`, read the list:

```bash
bunx wrangler d1 execute openjot-testers --remote --command "SELECT email, language, created_at FROM testers ORDER BY created_at"
```

Delete one person with:

```bash
bunx wrangler d1 execute openjot-testers --remote --command "DELETE FROM testers WHERE email = 'person@example.com'"
```

The list is private. Never commit it to the repository. Delete the rows when the closed test ends,
or sooner if someone asks at privacy@trajectonomics.com. The page's privacy policy says the same.

## The domain moves

On 2026-11-26 the landing page moved from `openjot.trajectonomics.com` to the Site's
`https://trajectonomics.com/openjot/`. On 2026-11-27 the rest of the site moved under the same
host: the short links, the release API and the comparison page. Both old hosts stay attached to
the same Worker (`moojot-site`, see `wrangler.jsonc`):

- Every `GET` and `HEAD` on `openjot.trajectonomics.com` or `moojot.trajectonomics.com` answers
  `301` to the same path under `https://trajectonomics.com/openjot`, keeping the query. `/` goes
  to `https://trajectonomics.com/openjot/`, and `/meowjot-alternative` goes straight to the Thai
  comparison post, `https://trajectonomics.com/th/blog/compare/openjot-vs-meowjot/`, in one hop. The
  comparison page's old files (`/img/*`, `/styles.css`, `/sitemap.xml`, and so on) go to the same path
  under `/openjot/`, where the Site answers 404. `/robots.txt` and `/llms.txt` go to the Site's. Old
  short links such as `/download/ig` and `/go/ig` keep working, and are counted once, at the new
  address.
- Other methods on the old hosts answer `405` with `Allow: GET, HEAD`.
- The one exception is `/ingest` and `/ingest/*`: it is proxied to PostHog exactly as before.
  App versions up to 1.4.0 send their analytics to `moojot.trajectonomics.com/ingest`, and 1.5.0
  through 1.6.0 send them to `openjot.trajectonomics.com/ingest`; a redirect would drop those
  requests. Versions later than 1.6.0 send them to `https://trajectonomics.com/openjot/ingest`.
- The Worker keeps its name `moojot-site`: renaming it would create a second Worker, which cannot
  take over the custom domain. The name is infrastructure, not the product's.
- `tracking.js` counts a download whose referrer is a page under
  `https://trajectonomics.com/openjot/` as `via: "page"`.
- The apex zone routes send only these paths to this Worker. Every other `/openjot/...` path is
  the Site's, and the Site's Worker keeps it.

## Commands

```bash
node --test                                # unit tests from this folder (Node 22+)
cd site && npx wrangler@4 dev --port 8799   # local preview at http://127.0.0.1:8799
cd site && npx wrangler@4 deploy            # deploy by hand (needs a Cloudflare login for the Trajectonomics account)
```

`wrangler` is run with `npx` on purpose, so the repo's `package.json` doesn't gain a dependency. The
retired address answers 301 under `wrangler dev` too: `curl -I http://127.0.0.1:8799/openjot/meowjot-alternative/`.

## Deploys

The site deploys from this monorepo's CI, `.github/workflows/deploy.yml`, the same way the other
Workers do. A push to `main` that changes a file under `apps/openjot/site` deploys the Worker; a
push that changes only the rest of `apps/openjot`, or the shared workspace inputs, does not,
because the site has no build and imports nothing from the workspace. `packages/language` is not an
input for the same reason: `boot.js` and `app.js` cannot import TypeScript, so
`tooling/guards/openjot-language.test.ts` compares them with the package, and a change there has to
edit the site before it passes. To deploy by hand, open Actions → **Deploy** → **Run workflow** and
pick `openjot`. The `DEPLOYS_ENABLED` switch and the Cloudflare secrets are described in
`docs/runbooks/deploy.md`.

The fallback when CI is broken is a deploy with wrangler from this folder: `cd site && npx
wrangler@4 deploy` (see Commands; it needs a Cloudflare login for the Trajectonomics account).

App releases are separate and stay manual: an `openjot-v*` tag pushed by the owner. See
`docs/release/android.md`.

The PostHog project key and region are `vars` in `wrangler.jsonc`. The same key is in
`src/lib/analytics.ts`, and `tracking.test.js` checks that they match. It is a public project key
that can only send events, so it is not a secret.

## Content rules

- Only claim what the app actually does. Check `docs/prd/PRD.md` and `docs/privacy-policy.md`.
- The Worker's cookieless counts send only the labels listed in `tracking.js`: never an IP address, a
  user agent, or a persistent ID. The Worker sets no cookie.
- If what is collected changes, update `docs/privacy-policy.md` (sections "Anonymous usage
  statistics" and "Website") in the same PR.
