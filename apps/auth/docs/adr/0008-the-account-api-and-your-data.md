# ADR 0008: The account API and Your data v1

## Status

Accepted, 2026-12-03, from the owner's decisions on issue #1194. It builds on ADR 0002 (grants and
token families), ADR 0003 (the account page, consent and deletion) and ADR 0007 (the account
audience and the `openjot` client).

## Context

Several phones may sign in to one account through OpenJot. Until Sync exists, each phone keeps its
own records, so a person signed in on two phones can expect to see the same records on both and
not find them. The owner decided that a phone signed in alongside others says so: "Signed in on N
phones. Records stay on each phone until Sync arrives", with a link to Sync. The phone needs a
number it cannot work out alone, so the platform answers it.

The owner also decided what the account page becomes. "Your data v1" extends the account page,
`/account/` on the platform's host, in this order. The decision named
`platform.trajectonomics.com/account/`, but the platform stays on `auth.trajectonomics.com` until
the host move in #1214 (owner, 2026-12-04), and the page moves with it unchanged:

1. Profile and sign-in methods
2. Connected apps, with revoke
3. Consent history
4. Slip donations, with delete
5. Feedback sent
6. AI-usage contributions, linking to `/data/me`
7. A **Sync: coming soon** card, which later becomes the sync status panel
8. Download everything (JSON)
9. Delete account

Sections 4 and 5 read rows that the intake Worker (#1195) will hold. It does not exist yet, so this
ADR covers the other seven and leaves a place for those two.

Analytics stays unlinked from accounts (owner, 2026-12-03). Nothing here joins an account to the
anonymous usage events, and the account API sends nothing about the ledger.

## Decisions

### 1. A Live Sign-in is one refresh-token family that can still refresh

Better Auth 1.7.28 copies a refresh row's `authorizationCodeId` to the row that replaces it
(`createUserTokens` on a `refresh_token` grant), so every row one authorization code starts shares
that id. One phone's sign-in is that chain: the refresh-token family in RFC 9700's sense. ADR 0002's
"grant family" is all of a user's chains for one client together, which is what the library
deletes on a replay and what a revoke deletes.

A chain is live when all of these hold:

- one of its rows has `revoked` null (rotation and `/oauth2/revoke` both stamp `revoked`, so a chain
  has at most one such row, its head);
- that row's `expiresAt` is after now (thirty days from its last rotation);
- the user's consent for the client exists and is inside the grant's absolute lifetime of ninety
  days (`grantLifetimeRejection` in `src/core/resource-request.ts`), because the refresh hook refuses
  every chain of an expired or missing consent.

The number of Live Sign-ins for a user and a client is the number of distinct
`authorizationCodeId` values over the live heads. A head with a null `authorizationCodeId` counts as
its own chain (keyed by its row `id`), so a row the library writes without one is never merged into
another.

The rule is pure: `src/core/live-sign-ins.ts` takes the head rows, the consent's `createdAt`, now
and the lifetime, and returns the count. The read is one paged adapter query on
`oauthRefreshToken` with `userId`, `clientId` and `revoked eq null`, so the rotated rows (about
2,160 in ninety days of hourly refreshes) are never read.

`openjot` holds `offline_access`, so its refresh rows outlive the browser session that created them
(`isSessionBoundRefreshToken` in the provider); a sign-out on the web does not end a phone's chain.

### 2. The account API: `GET /api/auth/account/sign-ins`

A Better Auth plugin endpoint, `accountApi` in `src/account-api.ts`, registered in `buildPlugins`.
It is the only endpoint on the account audience, and it answers a bearer token, never a cookie.

**Request.**

```http
GET /api/auth/account/sign-ins
Authorization: Bearer <access JWT>
```

**The token.** Verified with `verifyJWT` from `better-auth/plugins/jwt`, with the jwt plugin's own
key options (`EdDSA`, `Ed25519`) and `jwt: { issuer: <baseURL>, audience: ACCOUNT_AUDIENCE }`:

- signed by a key in the platform's own `jwks` table, found by the header's `kid`, with `alg`
  `EdDSA`;
- `iss` is the origin of `BETTER_AUTH_URL`: `https://auth.trajectonomics.com` today, and whatever
  host #1214 moves the platform to later. Until a move also teaches this verifier the old issuer,
  a token minted before the move is refused for at most its fifteen minutes, and OpenJot keeps its
  last count meanwhile. The audience below is an identifier and does not move with it;
- `aud` is or contains `https://platform.trajectonomics.com/account`;
- `exp` is in the future, and `sub` is present;
- `azp` is a client in `src/core/clients.ts` whose `resource` is the account audience (today only
  `openjot`).

An id token (whose `aud` is the client id) or a data-audience access token fails the audience
check.

**Answers.**

| Case | Status | Body | Headers |
|---|---|---|---|
| Verified | 200 | `{ "clientId": "openjot", "liveSignIns": 2 }` | `Cache-Control: no-store` |
| No `Authorization` header, or not `Bearer <token>` | 401 | `{ "error": "invalid_request" }` | `WWW-Authenticate: Bearer`, `Cache-Control: no-store` |
| A token that fails any check above | 401 | `{ "error": "invalid_token" }` | `WWW-Authenticate: Bearer error="invalid_token"`, `Cache-Control: no-store` |

`clientId` is the token's `azp`, and `liveSignIns` counts that client's Live Sign-ins for the
token's `sub`, including the caller's own chain. A deleted account has no rows left, so it answers
`0`. The API sends no CORS headers: its only caller is OpenJot's Kotlin code, which is not a
browser. Better Auth's rate limit (100 a minute per address and path) applies as it does to every
endpoint.

**What OpenJot does with it.** It asks after a sign-in and after its daily profile refresh, with
the access token it already holds, so the count costs no extra rotation. It shows the banner only
while it is signed in and the last count it read is 2 or more. A failed or refused call changes
nothing on the phone and shows nothing: a network error, a non-2xx answer and a malformed body all
keep the last count, and a phone that never read one shows no banner.

### 3. Your data v1 on the account page

The page keeps one `h1` (the person's name), no intro sentence and no primary action; every
button on it is secondary or, for deletion, danger. The sections, in the owner's order:

| # | Section | Source | Shape |
|---|---|---|---|
| 1 | Profile and sign-in methods | `get-session`; Better Auth's `GET /list-accounts`; passkeys | The identity header; the sign-in methods by provider name with the date each was added; the existing passkeys list with add and remove |
| 2 | Connected apps | `GET /oauth2/grants` | The existing grants list with revoke, headed "Connected apps" |
| 3 | Consent history | `GET /marketing-consent`; `GET /marketing-consent/history` | The existing email-updates switch and the sentence agreed to, then every answer newest first: a filled dot for yes and a hollow one for no, the date, where it was given, and "Withdrawn" with its date on a withdrawn yes |
| 4 | Slip donations | #1195 | Not built |
| 5 | Feedback sent | #1195 | Not built |
| 6 | AI-usage contributions | none | One link to `https://trajectonomics.com/data/me` |
| 7 | Sync | none | `id="sync"`, a "Coming soon" badge and one sentence: "Records stay on each phone until Sync arrives." |
| 8 | Download everything | `GET /account/export` | One secondary button that saves the JSON |
| 9 | Delete account | the existing flow | Unchanged, and still last; sign out sits just above it |

The Sync card's `id="sync"` is the address OpenJot's banner opens (`/account/#sync`, or
`/th/account/#sync` in Thai). A fragment is never sent to the server, so it survives the Language
redirect and a sign-in round trip that keeps the URL.

`GET /api/auth/marketing-consent/history` is a session endpoint on the existing `marketingConsent`
plugin. It reads every row for the user with `findAllPages` (so no row past the adapter's
hundred-row page is lost), sorts by `givenAt` newest first, and answers
`{ "history": ConsentView[] }`, each row in the same shape `GET /marketing-consent` already returns.

### 4. Download everything: `GET /api/auth/account/export`

A session endpoint on `accountApi`. It answers the export document with
`Content-Type: application/json`,
`Content-Disposition: attachment; filename="trajectonomics-account-<YYYY-MM-DD>.json"` and
`Cache-Control: no-store`. The page's island fetches it through `src/client/auth.ts`'s `request`
helper and saves it as a file, so a failure stays on the page as a message instead of a broken
download.

The document is built by a pure function, `buildAccountExport` in `src/core/account-export.ts`,
from rows the endpoint reads. It copies an **allowlist** of fields, never a whole row, so a column
added to a table later never leaks into the file:

```json
{
  "format": "trajectonomics-account-export",
  "version": 1,
  "exportedAt": "2026-12-03T10:00:00.000Z",
  "account": { "id": "…", "name": "…", "email": "…", "emailVerified": true, "image": null, "createdAt": "…", "updatedAt": "…" },
  "signInMethods": [{ "providerId": "google", "accountId": "…", "createdAt": "…" }],
  "passkeys": [{ "id": "…", "name": "…", "deviceType": "…", "backedUp": true, "createdAt": "…" }],
  "sessions": [{ "createdAt": "…", "updatedAt": "…", "expiresAt": "…", "ipAddress": "…", "userAgent": "…" }],
  "connectedApps": [{ "clientId": "openjot", "clientName": "OpenJot", "approvedAt": "…", "scopes": ["openid"], "resources": ["…"], "liveSignIns": 2 }],
  "consentHistory": [{ "optedIn": true, "wordingVersion": "2026-11-27", "wording": "…", "source": "account", "language": "en", "givenAt": "…", "withdrawnAt": null }],
  "elsewhere": { "aiUsageContributions": "https://trajectonomics.com/data/me" }
}
```

Never in the file: any token or token hash (`session.token`, the OAuth token tables), the
`account` row's `accessToken`, `refreshToken`, `idToken` and `password`, a passkey's `publicKey`,
`credentialID`, `counter` and `transports`, and any other user's row. `wording` is the sentence the
row's `wordingVersion` stands for, in the language the person answered in; the table of sentences
moves from `src/lib/consent-wording.ts` to `src/core/consent-wordings.ts` so the Worker can read it,
and the page module keeps its functions on top of it. The AI-usage rows live in `traj-data`, not
here (rule 1), so the file points at them instead of copying them. Dates are ISO 8601 strings in
UTC, and `exportedAt` is the request's time.

## Consequences

- OpenJot can show the other-phone banner without the platform knowing anything about the ledger.
  Before the platform deploys, nobody can sign in, so the banner stays hidden and the API is never
  called.
- A phone that is wiped or reinstalled without signing out leaves its chain live until its refresh
  token expires, at most thirty days after it last refreshed, so the count can be one too high for
  that long. Signing out on the phone revokes its head and drops it at once, and "Connected apps"
  revokes every chain of the client.
- An access JWT stays valid until it expires, at most fifteen minutes, even after its phone's
  refresh token is revoked, so a phone that just signed out can still read the count for that long.
  It cannot refresh, so it then stops. A token carrying `cnf` (a sender-constrained token) is
  refused, because this endpoint takes plain bearer tokens and checks no proof of possession.
- A replay outside the reuse window makes the library delete every chain of the client for that
  user (ADR 0002), so one phone's replay signs every phone of that person out of OpenJot. That is
  the library's protection and stays.
- Sections 4 and 5 arrive with the intake Worker (#1195): each adds its section in its place in
  the order above, and its rows to the export under a new key, with `version` unchanged as long as
  no existing key changes meaning.
- When Sync arrives, the Sync card becomes its status panel at the same `#sync` address, so the
  banner's link keeps working.
