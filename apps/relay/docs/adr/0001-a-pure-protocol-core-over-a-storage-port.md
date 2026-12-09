# ADR 0001: A pure protocol core over a storage port

## Status

Accepted, 2026-12-08 (#954). It builds root [ADR 0002](../../../../docs/adr/0002-sync-moves-encrypted-records-through-spaces.md)
decisions 2–6, 10 and 11, and root [ADR 0004](../../../../docs/adr/0004-spaces-are-shared-through-a-signed-membership-log.md)
decisions 2, 3 and 10. Those ADRs decide what the relay does; this one decides how the code is
split and the choices they leave open. Each choice marked **(reversible)** was made by the
building thread under the owner's "do not ask me to confirm" of 2026-12-08, and the owner can
change it.

## Context

The relay runs in two places: a Bun server on SQLite that anyone can self-host (#954), and a
Cloudflare Worker with one Durable Object per space (#956). ADR 0008 decision 2 also needs the
simulator (#1380) and the hostile-relay scenarios (#1381) to drive the same code with an in-memory
store. So the protocol must be one piece of code that knows nothing about HTTP servers, SQLite,
Durable Objects, clocks or randomness.

## Decision

1. **Three layers.**

   | Layer | Path | Holds | May |
   |---|---|---|---|
   | Core | `src/core/` | Routing, every check, every status code, the rate limit, history, deletion, the plan port | Import `@trajectonomics/sync-core` only. No I/O, no clock, no `crypto.getRandomValues`, no `Bun`, no `process` |
   | Memory store | `src/memory/` | The storage port in plain maps, with `snapshot()` and `restoreSnapshot()` for tests | Import the core's types |
   | Adapters | `src/bun/` (#954), the Cloudflare Worker (#956) | HTTP, auth, JSON parsing, transactions, WebSockets, the clock, randomness, maintenance timers | Everything |

   The package exports `./core` and `./memory` as TypeScript source, so `packages/sync-sim` and
   the scenario runners import them without a build.

2. **The core is synchronous and deterministic.** Its entry point is
   `handle(request, deps): Outcome`:
   - `request` is `{ method, path, query, body }`, with `body` already parsed from JSON (or
     `undefined`). The adapter answers `400 {error: "bad-json"}` itself when a body doesn't parse,
     and `413 {error: "too-large"}` above 6 MiB, before the core runs.
   - `deps` is `{ caller, now, random, plan, config, storage }`. `caller` is the account id the
     adapter authenticated, `now` is milliseconds since the epoch, and `random` is sync-core's
     `Random`.
   - `Outcome` is `{ response: { status, body?, headers? }, effects }`. Effects are what the core
     can't do itself, because in the hosted relay they cross objects:
     - `{kind: "membership", account_id, space_id, role}` with `role: null` for a member who is
       gone: the adapter updates that account's space list;
     - `{kind: "moved", space_id, seq}` after a push, and `{kind: "log", space_id, n}` after a log
       append: the adapter tells the space's live sockets;
     - `{kind: "closed", space_id}` after a deletion: the adapter closes the space's live sockets;
     - `{kind: "subscribe", space_id}` from the `live` route: the adapter upgrades the socket.

   The same inputs always give the same outcome. Both storage backends (SQLite and Durable Object
   SQL) are synchronous, so the port is too, and the Bun adapter runs each `handle` call inside one
   SQLite transaction and applies its membership effects in that same transaction.

3. **The storage port** (`src/core/ports.ts`) is two interfaces and a root:
   - `Storage`: `space(spaceId)`, `account(accountId)`, `spaceIds()`, `accountIds()`.
   - `SpaceStore`: the space's meta (`generation`, the last `seq`, its byte size, and the
     `LogState` that replaying its log left, stored so a pull never replays the log); its
     tombstone; its log entries and their hashes; its envelopes by recipient; the current change of
     each `blind_id`; its history; its per-author rate buckets; its invites, each with the join request
     on it (root ADR 0010, decision 4).
   - `AccountStore`: the account's generation, signed key bundle, `keys_held` flag and space list.

   The core replays the whole log only when an entry is appended (rare) and when a push carries a
   `cause`. Every other call reads the stored `LogState`. One contract test suite
   (`src/core/storage-contract.ts`) runs against every backend, so the memory store and the SQLite
   store can't drift apart.

4. **Routes, and who may call them.** A space id in a path is the 32-character lowercase hex form
   used in log entries **(reversible)**. Anything else, and any space a caller has never been a
   member of, answers `404 {error: "not-found"}`, so a stranger can't learn that a space exists.

   | Call | Allowed |
   |---|---|
   | `GET /v1/me`, `PUT /v1/me/keys` | Any authenticated caller, for their own account |
   | `POST /v1/spaces` | Any caller whose plan covers them, for a genesis they author |
   | `GET /v1/spaces/{id}/log?after=n` | A member at the head, or anyone who was ever a member (the author of an entry, or the `account_id` in one), so a removed device can learn it was removed **(reversible)** |
   | `POST /v1/spaces/{id}/log` | A member at the head. The entry's own signature and the log rules decide the rest, so a member may append an entry another member signed, as the re-append after a restore needs (root ADR 0002, decision 11) |
   | `POST /v1/spaces/{id}/pull`, `GET /v1/spaces/{id}/live` | `owner`, `admin`, `writer`, `reader`. Not `emergency` until ADR 0005's release flow exists (#1358) |
   | `POST /v1/spaces/{id}/push` | `owner`, `admin`, `writer` |
   | `POST /v1/spaces/{id}/history` | `owner`, `admin` |
   | `DELETE /v1/spaces/{id}` | The owner at the head, with a notice that passes `checkDeletionNotice` |
   | `…/invites`, `…/invites/{invite_id}` and `…/invites/{invite_id}/join` (`POST`, `GET`, `DELETE`) | The owner or an admin for the invite calls; `join-request` and `join-status` for any caller, on a live invite only. Each call, its refusals and its `invite_id` form: root ADR 0010, decision 4 |
   | `/v1/emergency/…` | Not built yet: `404` (#1358) |

   A member without the role for a call gets `403 {error: "forbidden"}`. A former member who calls
   anything but `GET …/log` gets `403` too. The join calls on an invite (root ADR 0010, decision 4) are
   the one exception to both rules: any signed-in caller may make them, a stranger or a former member
   alike, and they answer `404` unless the space is live and the invite unexpired. Such an answer
   carries no `Sync-Generation`.

5. **Status codes.** Every error body is `{error, …detail}`.

   | Status | `error` | When |
   |---|---|---|
   | 400 | `bad-request`, with sync-core's `code` and `field` | A body or query fails its wire validator |
   | 400 | `duplicate-record`, with `blind_id` | One push names a `blind_id` twice |
   | 402 | `lapsed` | The space owner's plan doesn't cover the action (ADR 0002, decision 10) |
   | 403 | `forbidden` | Role, authorship or ownership is wrong |
   | 404 | `not-found` | No such route, no such space, or never a member; a join call on an unknown or expired invite, or at a deleted or lapsed space |
   | 405 | `method-not-allowed` | Known path, wrong method |
   | 409 | — | A stale push answers exactly sync-core's `PushStale`, `{stale: [blind ids]}`, every stale id in base64url |
   | 409 | `not-head`, with `n` and `head` | A log entry whose `n` or `prev_hash` isn't the next one |
   | 409 | `space-exists` | `POST /v1/spaces` with an id in use, or deleted |
   | 409 | `invite-exists` | `POST …/invites` with an invite id the space already stores (root ADR 0010, decision 4) |
   | 409 | `too-many-invites` | `POST …/invites` while the space holds 20 open invites |
   | 409 | `already-member` | `POST …/invites/{invite_id}/join` by a member at the head |
   | 409 | `invite-used` | `POST …/invites/{invite_id}/join` while another request is stored, unless it is the same caller's same body |
   | 409 | `stale-version`, with `version` | A key bundle that isn't newer (root ADR 0002, decision 11) |
   | 410 | `gone` | A deleted space adds `reason: "deleted"` and its `notice`, without the notice once its log is dropped after a year; a lapsed space adds `reason: "lapsed"` |
   | 413 | `space-full` | A push that adds bytes past its plan's size cap |
   | 413 | `too-large` | A key bundle whose canonical JSON is over 65,536 bytes |
   | 422 | `rejected`, with `problem` (and `index` for a push) | The relay's checks refuse it: a replay problem from sync-core, `bad-signature`, `wrong-epoch`, `unknown-head`, `cause-refused`, `bad-bundle`, or a `DeletionProblem` |
   | 429 | `rate-limited`, with `retry_after` in seconds | The author passed the hourly limit |

   Every response about a space that exists and isn't deleted carries `Sync-Generation`, once the
   caller is a member or a former member. A `404` never carries it, so a stranger learns nothing.
   `DELETE` answers `200 {deleted: true}`.

6. **A push** is checked in this order, and the first failure refuses the whole batch with nothing
   written: the role; sync-core's `validatePush`; no `blind_id` twice; for each change, its
   `epoch` is the current epoch, its `log_head` is the hash of an entry in this space's log, and
   its signature verifies under the caller's current key with the caller as author (`verifyChange`);
   then every `base_seq` against the current table (`409` lists every stale one); then each
   `cause` through sync-core's `checkCause`, with the previous change's author and the `n` of the
   heads both changes name (a numeric cause on a new record is refused); then the plan; then the
   size cap; then the rate limit. Accepted changes get consecutive `seq`s, and each change they
   replace moves to history with `replaced_at = now`.

   - **Exempt changes** are those whose `cause` passed. They skip the rate limit. Those with a log
     entry number (re-signs) also skip the size cap, even in a space already over it, and are the
     only pushes a lapsed plan accepts. `checkCause` replays the log, so a batch checks each
     distinct claim once.
   - **The rate limit** counts each author's non-exempt changes in one-minute buckets and sums the
     last 60, so it is a sliding hour **(reversible)**. `retry_after` is the time until enough
     buckets fall out of the window.
   - **The size** of a space is the bytes of its current ciphertexts plus its history's.

7. **A log append** checks that the caller is a member, `validateLogAppend`, that its `n` and `prev_hash` are the next ones (`409 not-head` otherwise, so two admins acting at
   once see a conflict rather than a rejection), the plan (decision 10's list of the entries a
   lapsed plan still takes, and a `transfer` only to an account a plan covers), and then
   `replayLog` over the stored entries plus the new one. It stores the entry, its envelopes and
   the new `LogState` together, and emits a `membership` effect for each account whose role
   changed. An `add` also drops the invites whose join request names the added account, with their
   requests (root ADR 0010, decision 4). It answers `{n, head}`.

8. **Reading the log** returns `{entries, envelopes, more}`: at most 1,000 entries after `after`
   (all of them when `after` is absent), and the caller's own envelopes among those entries, each
   as `{n, recipient, epoch, sealed}` with `sealed` in base64url. A deleted space whose log is still
   kept adds its `notice`, with no envelopes.
   - **An `emergency` member gets no envelopes**: the relay holds them until release (root ADR
     0005, decision 1), which #1358 builds. A former member gets none either.
   - **When an entry takes a member off the list** (`remove`, `leave`), the relay deletes every
     envelope addressed to them, as ADR 0005 asks for a removed contact. Someone added again later
     gets only the envelopes of their new `add` and of the entries after it.

9. **History** takes `{since, cursor}` and returns `{changes, cursor, more}`: the replaced changes
   whose `replaced_at` is after `since`, in the order they were replaced, 1,000 at most, each with
   `received_at` and `replaced_at` so a device can pick the version that was current at a time.
   History is kept for `historyDays` (30 by default, set by the self-hoster). The core's
   `maintain(storage, now, config)` drops older history, rate buckets older than an hour, and the
   log and notice of a space deleted more than 365 days ago, and every invite that has expired, with
   its request (root ADR 0010, decision 4). The adapter calls it on a timer.
   `maintain` knows nothing of plans. Root ADR 0002 decision 10 doesn't count a lapsed space's days
   toward its history, so the hosted adapter (#956) must not prune a lapsed space's history by the
   calendar alone.

10. **Deletion** checks the owner and `checkDeletionNotice` (sync-core), then drops the space's
    changes, history, envelopes, rate buckets and invites, keeps its log and the notice, and emits a
    `membership` effect with `role: null` for every member and a `closed` effect. The space's id is
    never used again.

11. **The plan port** is `statusOf(accountId, now) → {covered, sizeCap}`. The core asks it about
    the space's owner, or about the caller for a new space. The self-hosted adapter's plan always
    answers `{covered: true, sizeCap}`, with an optional cap the self-hoster sets. Payment checks,
    the reconcile and the lapse emails belong to the hosted adapter (#956), which also writes the
    `lapsed` tombstone. The core only reads it.

12. **The key bundle.** `PUT /v1/me/keys` takes a signed bundle with exactly its fields
    (`version`, `suite`, `accountId`, `publicKeys` with exactly `x25519` and `ed25519`,
    `encryptedIdentity`, `wraps`, `signature`), whose canonical JSON is at most 65,536 bytes;
    anything else is `422 bad-bundle`. The relay checks that it is for the caller and that it
    verifies under its own Ed25519 key (`verifyKeyBundle`), then applies root ADR 0002 decision
    11's version rule. It stores only those fields. It can't check more:
    devices check a bundle under the key they already trust. The account and its generation are
    created on the first `PUT`; before that `GET /v1/me` answers `generation: null`.

13. **A restore** (root ADR 0002, decision 11) is `markRestored(storage, random)` in the core: a
    new generation for every space and account, and `keys_held` on every account that has a
    bundle. The adapter calls it in the same transaction that brings the old data back.

14. **The live socket** sends `{"seq": n}` after a push and `{"n": n}` after a log append
    **(reversible)**. Root ADR 0002 names only the first; the second lets a device learn of a
    removal or a new member without polling the log. A device pulls or reads the log when it hears
    either.

15. **Auth belongs to the adapter.** `none` mode has one implicit account (`local` unless
    configured). It binds to `127.0.0.1` by default and needs one static bearer token, compared in
    constant time, before it binds anywhere else. `platform` mode accepts EdDSA JWTs from
    `RELAY_ISSUER` (default `https://platform.trajectonomics.com`) for `RELAY_AUDIENCE` (default
    `https://sync.trajectonomics.com`, as root ADR 0002 decision 7 says), against a cached
    `/jwks`, as `apps/data` does. The account id is the token's `sub`.
    - **A relay with no token answers only its own machine.** It refuses a request whose `Host`
      is not a loopback name, or that carries an `Origin` header (`403`). The apps' sync engines
      send no `Origin`, and a web page can't then read or replace the key bundle through DNS
      rebinding or a cross-site request.
    - **One server per data directory**, held by a kernel lock for the process's lifetime: an
      exclusive SQLite lock on `relay.lock`. The kernel releases it when the process dies, so a
      container restarted after a hard kill starts again, and `restore` can't run beside a live
      server on the same volume.
    - **A restore never harms the database it replaces.** `relay restore` first proves the backup:
      it opens it read-only and checks its schema version, its tables and SQLite's
      `quick_check`. It then builds the restored database beside the live one, with its new
      generations, and only then swaps it in, keeping the old database as
      `relay.sqlite.before-restore`. An older `before-restore` moves to the first free
      `relay.sqlite.before-restore.<n>` and is never deleted, because after an interrupted
      restore it can hold the only copy of the data. A backup that fails a check leaves the data
      as it was, and a `RESTORING` marker an interrupted restore left stays until a restore
      finishes. A request whose `Host` header Bun cannot parse is answered
      `400 {"error":"bad-host"}`.

## Consequences

- The simulator (#1380), the scenarios (#1381) and the hosted relay (#956) reuse the core as it
  is, and the contract suite holds every store to one behaviour.
- The hosted adapter adds what only it needs: routing each request to the space's or the
  account's object, retrying membership effects until acknowledged, the closed-for-restore flag,
  payments and lapse, and hibernating WebSockets.
- The auth platform's relay resource is `https://sync.trajectonomics.com`
  (`apps/auth/src/core/resources.ts`), as root ADR 0002 names it; #1407 aligned the platform.
  The self-hosted relay takes any audience as configuration.
