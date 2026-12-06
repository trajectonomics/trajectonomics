# ADR 0007: LINE sign-in, the More list and OpenJot's OAuth client

## Status

Accepted, 2026-12-03. ADR 0002's client and resource mechanics still hold; this ADR adds one
provider, one client and one page rule.

**2026-12-06, owner:** the LINE channel is not set up yet, so production has neither
`LINE_TH_CLIENT_ID` nor `LINE_TH_CLIENT_SECRET`. Until both exist, a visitor in Thailand or an
unknown country sees LINE as a disabled button with a "Coming soon" badge, after the main column
and before "More ways to sign in"; everywhere else LINE stays hidden. When both secrets are set,
the page offers the order described in decision 4.

The platform moved to its own host (issue #1214, ADR 0006), so pages and endpoints answer on
`https://platform.trajectonomics.com` and the LINE callback below answers there. `ACCOUNT_AUDIENCE`
is the name `https://platform.trajectonomics.com/account`: an RFC 8707 resource indicator is an
identifier, not a page, so it need not resolve, and it kept its name across the move so no client
changed.

## Context

OpenJot, the Android app, gets an optional sign-in so a person can keep an account there. It only
needs a name and a picture, never an email, so it is a public native OAuth client on the account's
own audience rather than the data audience the collector and the data site use (ADR 0002).

LINE is how most people in Thailand sign in, and Thai is the Default Language (ADR 0004). Google and
GitHub alone leave the page's first column foreign to a Thai visitor. LINE Login issues a separate
channel per country, so the platform starts with one Thai channel and leaves room for another country
later.

GitHub and a passkey are not what a person opens OpenJot to find, so on OpenJot's sign-in page they
move under "More ways to sign in" instead of filling the first column.

## Decisions

### 1. The account audience and the OpenJot client

`src/core/resources.ts` gains `ACCOUNT_AUDIENCE = "https://platform.trajectonomics.com/account"`, a
third `OAUTH_RESOURCES` entry named "Trajectonomics account" with the access-token lifetime and the
scopes `openid`, `profile` and `offline_access`. Email is deliberately absent: the app needs a name
and a picture, and an account token must not carry more.

`src/core/clients.ts` gains the manifest entry:

| Client | Type | Grants | Scopes | Resource |
|---|---|---|---|---|
| `openjot` | public native, PKCE | authorization code, `refresh_token` | `openid`, `profile`, `offline_access` | account |

Its redirect is `com.trajectonomics.openjot:/oauth/callback`: an RFC 8252 private-use URI scheme whose
reverse domain the organisation owns. Better Auth 1.7.28 accepts it and rejects any other redirect
URI; `src/oauth/openjot-authorize.test.ts` drives the real instance for both answers.

### 2. A later client is a new migration, and the generator takes lists

`0003_oauth_clients.sql` was generated from the whole manifest, so adding a client would have made
its test fail. `apps/auth/scripts/clients-sql.ts` now takes explicit `clients`, `resources` and one
`createdAt`:

- `CLIENTS_0003` and `RESOURCES_0003` are the frozen rows of `0003`: `traj-data-collector`,
  `traj-data-web`, the data audience and the relay audience, with
  `createdAt = 2026-11-27T00:00:00.000Z`. `bun run clients:sql` still writes only `0003`, the
  generator still refuses to overwrite a file, and the existing test still compares it byte for byte.
- `CLIENTS_0007` and `RESOURCES_0007` are `openjot` and the account audience, with
  `createdAt = 2026-12-03T00:00:00.000Z`. `bun run clients:openjot` writes
  `migrations/0007_openjot_client.sql` with the same `insert or ignore` statements and column lists
  as `0003`, including the client's one `oauthClientResource` link.
- `src/core/clients-migration.test.ts` also proves every manifest entry (client and resource) is
  covered by exactly one of the two migrations, and `src/migrations.test.ts` still applies `0001` to
  `0007` in order.

### 3. LINE through the generic OAuth plugin

`src/auth-providers.ts` gains `buildLineProvider`, which returns the Thai channel only when
`LINE_TH_CLIENT_ID` and `LINE_TH_CLIENT_SECRET` both exist and are not blank. `src/auth-plugins.ts`
adds `genericOAuth({ config: [line({ providerId: "line-th", … })] })` only for that value, so a
deployment without the secrets never offers a provider that cannot finish.

Better Auth 1.7.28 ships both pieces: `line` in
`better-auth/plugins/generic-oauth/providers/line.mjs` and `genericOAuth` from
`better-auth/plugins/generic-oauth`. In 1.7.28 the plugin registers LINE as a social provider and
uses the shared endpoints: `POST /api/auth/sign-in/social` with `provider: "line-th"`, and the core
callback route `/callback/:id` (its source is `getOAuthCallbackPath` in `dist/oauth2/utils.mjs`).
There is no `genericOAuthClient` plugin or `signIn.oauth2` action in 1.7.28; the client's
`signIn.social({ provider: "line-th" })` is the equivalent, and the existing `oauthProviderClient`
already adds the signed `oauth_query` to that POST, so the flow resumes after LINE as it does after
Google.

The LINE Login channel's callback URL is therefore
`https://platform.trajectonomics.com/api/auth/callback/line-th` (not a path under `/oauth2/`).

The OAuth before-hook gates only its own endpoints (`/device/code`, `/oauth2/authorize`,
`/oauth2/consent`, `/oauth2/continue`, `/oauth2/token`, `/device/approve`), so LINE's sign-in and
callback pass it untouched; `src/oauth/line-hooks.test.ts` pins that, with a control proving the
same hook still rejects a POST to `/oauth2/authorize`.

A LINE account that shares no email cannot sign in: `user.email` is `not null` in
`migrations/0001_init.sql`, and the callback redirects with `error=email_not_found` (the
`OAUTH_CALLBACK_ERROR_CODES.EMAIL_NOT_FOUND` constant in `dist/oauth2/errors.mjs`). The sign-in page
shows its own words for that one code instead of the generic cancellation, in both languages.

### 4. Which methods show, and in what order

`src/core/sign-in-options.ts` is the one pure rule:

- LINE is local when the visitor's country is `TH` or unknown (`null`), because Thai is the Default
  Language's country. A known country uses its own channel later (`line-jp` and so on), added to
  that map.
- With no client, or any client but OpenJot, `main` is local LINE, then Google, GitHub and passkey;
  `more` holds only a configured but non-local LINE.
- For `client_id=openjot`, `main` is local LINE then Google; `more` is a non-local LINE, then GitHub,
  then passkey.
- A LINE that is not configured is never an actionable button: in its local country it is in
  `soon`, which the page renders disabled with "Coming soon" once it has read the `<html>`
  attributes (never in the prerendered markup), and elsewhere it does not appear at all.

`src/core/sign-in-page.ts` turns Cloudflare's country into the `<html>` attributes: `data-country`
only for `/^[A-Z]{2}$/` other than `XX` and `T1`, and `data-sign-in-line="on|off"`. The Worker
rewrites only `/sign-in/` and `/th/sign-in/` asset answers with status 200 and an HTML content type,
keeps every security header the asset response carried, and sets `Cache-Control: no-store` because
the answer now depends on the visitor. The Language redirect still runs first.

`SignIn.svelte` reads those attributes and `client_id`, renders `signInOptions(...)`, paints only the
first `main` method as `button-primary` (one primary action per page), reveals `more` behind a
`button-secondary` with `aria-expanded`, and draws each `soon` method as a disabled
`button-secondary` that carries the "Coming soon" badge in its accessible name.

## Consequences

- The owner creates one Thai LINE Login channel, adds
  `https://platform.trajectonomics.com/api/auth/callback/line-th` as its callback URL, and gets the
  email permission approved. Until then LINE shows without an email and that sign-in ends on the
  page's `email_not_found` message.
- Another country gets its own channel and provider id (`line-jp`, and so on), added to the
  local-country map in `src/core/sign-in-options.ts` and to its own Worker secrets. The page's order
  rule does not change.
- Account linking between LINE and an existing Google account with the same email follows Better
  Auth 1.7.28's default: `account.accountLinking.enabled` is `true` and `disableImplicitLinking` is
  `false`, but implicit linking still needs the provider to be trusted or its email verified, and the
  local user's email verified (`requireLocalEmailVerified` defaults to `true`). The LINE helper
  returns `emailVerified: false`, so a same-email LINE sign-in does not silently attach to an
  existing account under the default configuration.
- OpenJot reads the person's name and picture from `/userinfo` with an account-audience token; an
  email is not available to it.
- `bun run clients:sql` stays the only writer of `0003`, and a future client is another numbered
  migration with explicit lists, never a rewrite.
