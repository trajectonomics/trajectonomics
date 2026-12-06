# ADR 0006: The platform lives at platform.trajectonomics.com

## Status

Accepted, 2026-12-03. Supersedes the host named in ADRs 0001–0005; their decisions stand.

## Context

The account platform's pages and endpoints were served from `auth.trajectonomics.com` by the Worker
`auth` (ADR 0001). The owner renamed the host on 2026-12-03 so people come to "the platform" to see
their data, and `platform.trajectonomics.com` is the address the product names.

The old host cannot simply move. Shipped clients already call its endpoints: the collector refreshes
its device grant there, and the data site's sign-in exchanges its code there. A redirect would turn
those POSTs into GETs, so the old host has to keep answering them (root AGENTS.md rule 11).

## Decision

- **`platform.trajectonomics.com` is the canonical origin.** `apps/auth/wrangler.jsonc` carries it as
  a Custom Domain beside the old one, and `BETTER_AUTH_URL` is its origin, so sessions, OAuth
  callbacks and the token issuer all name the platform.
- **`auth.trajectonomics.com` stays attached as the legacy host.** A request there keeps answering
  `/api/` and below, `/jwks` and `/.well-known/` and below, for every method. Every other path is a
  permanent move to the same pathname and the raw query on the canonical origin: 301 for GET and
  HEAD, 308 for any other method. The query is kept byte for byte, so a signed OAuth query or a
  device `user_code` survives.
- **The rule is pure and runs first.** `apps/auth/src/core/host.ts` takes the URL, the method and
  `{ legacyHosts, canonicalOrigin }`. `src/worker.ts` calls it before Better Auth and before the
  assets binding, with `legacyHosts: ["auth.trajectonomics.com"]` and the origin of
  `BETTER_AUTH_URL`. Host comparison is case-insensitive and ignores a port. A loopback development
  origin never matches, because its host is not a legacy host.
- **Astro's `site` is the canonical origin**, so a built page that names itself names the platform.
- **Passkeys move with the RP ID.** `passkeyRpID` already defaults to the hostname of
  `BETTER_AUTH_URL`, so it is now `platform.trajectonomics.com`. WebAuthn binds a passkey to the RP ID
  it was created under: a passkey registered on `auth.trajectonomics.com` cannot be used on the new
  host, and the person adds a new one. Only internal-testing accounts exist, so nobody loses a
  production sign-in.
- **The data Worker accepts both issuers for the switch.** `AUTH_ISSUER` is the platform origin and
  `AUTH_LEGACY_ISSUERS` lists the old one. A token's `iss` may name either; JWKS is still fetched
  from `AUTH_ISSUER`, because both hosts are the same Worker with the same keys. Token exchange and
  the browser sign-in redirect keep using `AUTH_ISSUER`.
- **The account API accepts both issuers too.** `AUTH_LEGACY_ISSUERS` has the same comma-separated
  shape on the auth Worker. `GET /api/auth/account/sign-ins` verifies a token whose `iss` is the
  current origin or any listed issuer, always against its own `jwks`; the audience and `azp` checks
  are unchanged. A phone's account token minted before the deploy therefore keeps working for its
  fifteen minutes instead of being refused. `src/core/issuers.ts` holds the pure list parse.
- **A saved collector grant keeps its own issuer.** `DEFAULT_AUTH_ISSUER` is the platform origin, but
  the refresh path posts to the issuer saved with the grant, and the old host still answers
  `/api/auth/oauth2/token`. An installed collector therefore keeps refreshing without being told to
  sign in again; only a new `login` uses the new default.

## Consequences

- At deploy time the owner switches the GitHub OAuth app's single callback URL to
  `https://platform.trajectonomics.com/api/auth/callback/github`, and adds
  `https://platform.trajectonomics.com/api/auth/callback/google` to the Google client. GitHub holds
  one callback URL per app, so signing in on the old host stops when it switches; Google accepts
  both while the old URI is removed.
- Session cookies are host-scoped, so everyone signs in once more on the new host.
- Tokens minted after the deploy carry `iss: https://platform.trajectonomics.com`.
  `AUTH_LEGACY_ISSUERS` can be emptied once no token with the old `iss` can be alive: the access JWT
  lives 15 minutes. The legacy route itself stays forever, because shipped clients may still call
  the endpoints.
- The legal pages and the runbook name the platform host. The Thai legal page still says the English
  text is official.
