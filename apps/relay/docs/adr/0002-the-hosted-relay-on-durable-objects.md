# ADR 0002: The hosted relay on Durable Objects

## Status

Accepted, 2026-12-08 (#956). It builds root [ADR 0002](../../../../docs/adr/0002-sync-moves-encrypted-records-through-spaces.md)
decisions 7, 8, 10 and 11 and its Consequences, and [ADR 0008](../../../../docs/adr/0008-sync-is-tested-before-it-takes-money.md)
decision 7, on the core of [relay ADR 0001](0001-a-pure-protocol-core-over-a-storage-port.md). Each
choice marked **(reversible)** was made by the building thread under the owner's "do it all, do not
ask me to confirm" of 2026-12-08, and the owner can change it.

## Context

Root ADR 0002 puts the hosted relay on Cloudflare: a Worker, one Durable Object per space with SQLite
storage, one per account for the key bundle and the space list, WebSocket hibernation, no R2 until
attachments exist. The core is synchronous and returns effects instead of crossing objects, so this
adapter decides how those effects cross, how a restore keeps the generation rule, and how billing and
a lapse reach the plan port.

## Decision

1. **Objects.**

   | Object | Name | Holds |
   |---|---|---|
   | Worker `relay` | `sync.trajectonomics.com` | Auth, the stage gate, request limits, body parsing, routing |
   | `SpaceObject` (SQLite) | the space id | The space's tables (the shared `src/sql/` stores), its membership outbox, its live sockets, its maintenance alarm, its lapse pause clock |
   | `AccountObject` (SQLite) | the account id (JWT `sub`) | The account's generation, key bundle, `keys_held`, and the derived space list with each entry's stamp |
   | `GuardObject` (SQLite) | `space:<id>` or `account:<id>` | Only a pending-restore marker and the object's restore count: the flag kept outside the restored data |
   | D1 `traj-relay` | | Billing only (decision 9), because the daily reconcile enumerates it and Durable Objects can't be enumerated |

2. **Storage.** Both objects run the shared stores (`src/sql/`) over `ctx.storage.sql`, with the schema
   version in `relay_schema`. A `SpaceObject`'s `Storage` answers only for its own space (another id is
   an absent store whose writes throw), and an `AccountObject`'s only for its own account. An object
   for a space that was never created writes nothing: a call other than a create is answered by the
   core over an empty store, so a stranger probing ids creates no storage.

3. **The request path.** The Worker answers `GET /healthz`; then checks the platform JWT (EdDSA, issuer
   `RELAY_ISSUER`, audience `RELAY_AUDIENCE` = `https://sync.trajectonomics.com`, `/jwks` cached per
   isolate, the shared `src/web/` code the Bun relay uses); then the stage gate; then the request limit;
   then the body (6 MiB, `400 bad-json`); then the core's `routeOf`:
   - `me` and `keys` go to the caller's `AccountObject`; `create` to the `SpaceObject` named by the
     body's `entry.space_id` when that is a string (otherwise the core over an empty store answers);
     a space call to its `SpaceObject`; `live` to the `SpaceObject`'s `fetch` with an `x-relay-caller`
     header the Worker sets after deleting any the client sent. Only the Worker holds the bindings, so
     no client can reach an object or name a caller.
   - An object call that throws answers `503 {error: "unavailable"}`, logged.

4. **The stage gate (ADR 0008 decision 7).** `RELAY_STAGE=allow-list` admits only the accounts in the
   secret `RELAY_ALLOWED_ACCOUNTS` (comma-separated `sub`s), others `403 {error: "closed-beta"}`;
   `open` admits everyone. The Worker deploys as `allow-list` with an empty list, so nobody reaches it
   until #1386's stage 1 starts **(reversible)**.

5. **Limits.** The core's per-author limit (10,000 changes an hour) and the plan's size cap stay. The
   Worker adds a per-account request limit through the Workers rate-limit binding (600 requests a
   minute, and 10 space creations a minute), answering `429 {error: "rate-limited", retry_after: 60}`;
   the binding counts per location, so it is a guard against abuse, not an exact quota. Free stages cap
   a space at `RELAY_MAX_SPACE_BYTES` (256 MiB) and an account at `RELAY_MAX_SPACES` owned spaces (20),
   checked against the account's space list before a create (`403 {error: "too-many-spaces"}`); the list
   trails the spaces by an outbox delivery, so the count is a soft cap **(reversible)**.

6. **Membership across objects.** The core's `membership` effects become rows in the space's outbox,
   written in the same transaction as the call:
   - `outbox(account_id PRIMARY KEY, role, clock, attempts, next_at)`: only the newest role per account
     matters, because a role is a value, not a delta. Each effect raises the space's `membership_clock`.
   - Each delivery carries the stamp `(epoch, clock)`. `epoch` is the space's restore count, kept in its
     `GuardObject`, so it only grows; `clock` restarts with the restored data. An `AccountObject` applies
     a stamp only when it is newer than the one it holds, compared as a pair, so a delayed or repeated
     delivery never undoes a newer role, and a pre-restore delivery never undoes a post-restore one.
   - The alarm delivers due rows (`AccountObject.setMembership(spaceId, role, epoch, clock)`). An ack
     deletes the row only if its clock is unchanged; a failure retries after `min(2^attempts s, 1 h)`.
     A row is never dropped unacknowledged.
   - **Healing.** On a member's first successful call in an object's lifetime, the space queues its
     current role at the current clock, which restores an account list that a restore of the account
     lost. When a call on an existing space answers `404` (never a member, as a restored log may now
     say), the space queues `null` for the caller; an account that doesn't list the space stores
     nothing. Together these are root ADR 0002's "`GET /v1/me` can rebuild the list from the space
     objects", without a list of every space.

7. **Live sockets** use the hibernation API: the socket is tagged with its account; `{"seq": n}` and
   `{"n": n}` go to every socket after the commit; `closed` closes every socket and a role going to
   `null` closes that account's sockets, both with 4410. Client messages are ignored.

8. **Maintenance and the lapse pause.** The space's alarm also runs maintenance hourly. Root ADR 0002
   decision 10 doesn't count lapsed days toward history's 30 days, so the space keeps a pause clock,
   `lapsed_since` and `paused_ms`, updated from every plan status it reads for its owner: uncovered sets
   `lapsed_since` (the status's `lapsedAt`, else now); covered again adds the gap to `paused_ms`. History is
   pruned against `historyNow = (lapsed_since ?? now) − paused_ms`; rate buckets and the deleted-log year
   against `now` (the core's `maintain` takes `historyNow`). A row replaced after a lapse is therefore
   kept longer by that lapse's length, which errs toward keeping. When the plan status can't be read,
   the run skips history.

9. **Billing (stage 3).** The plan port reads D1 `traj-relay`:
   - `entitled(a)`: a Polar subscription in `active`, `trialing` or `past_due`, held by `a` or carrying
     `a` as a seat within its size (Sync 2, Family 5, Founding Member 2, the holder included). Seats are
     the relay's own (`PUT`/`DELETE /v1/plan/seats/{account}` by the holder, `GET /v1/plan`), not Polar's
     per-seat billing, because the price is flat **(reversible)**. After a downgrade the latest-added seats
     fall outside the size first **(reversible)**.
   - `covered(a) = entitled(a) || before RELAY_PAID_FROM || (known(a) && no lapse)`, where `known` means
     entitled at some reconcile or webhook. Before `RELAY_PAID_FROM` (unset in stages 1 and 2) everyone
     is covered.
   - Webhooks (Standard Webhooks signatures, both of Polar's secret forms) only upsert subscriptions:
     they can make an account entitled and clear its lapse, never write one. Only the daily reconcile,
     having read every page of Polar's subscription list, writes a lapse for a known account it finds
     unentitled, and records the day. A `SpaceObject` whose owner is uncovered after `RELAY_PAID_FROM`
     with no lapse row writes one dated `RELAY_PAID_FROM` (the beta accounts that never paid).
   - Checkout: `POST /v1/plan/checkout {plan, interval}` makes a Polar checkout with
     `external_customer_id` = the caller and `customer_ip_address` (owner, 2026-11-28).
   - **Deletion of a lapsed space** runs in the space's maintenance only when: the owner's lapse is 30
     days old or more; today's reconcile succeeded and still finds no plan; the day-0 and day-23 emails
     are recorded, the second at least 7 days before; and no emergency request is pending or recent
     (none can be until #1358). It drops the records, history, log and envelopes in one transaction,
     keeps a `lapsed` tombstone, queues `null` for every member and closes the sockets. The relay holds
     no email addresses, so the platform sends the emails (follow-up issue); until it does, no email is
     recorded and no lapse deletes anything.

10. **Restore (root ADR 0002 decision 11).** Backups are Durable Objects' point-in-time recovery.
    `POST /admin/restore {kind, id, at}`, authorized by the secret `ADMIN_TOKEN` (the route answers 404
    while the secret is unset; set it for a drill and delete it after):
    - the object writes a marker with a new generation into its `GuardObject` and raises the guard's
      restore count, then `onNextSessionRestoreBookmark(getBookmarkForTime(at))` and `ctx.abort()`;
    - every construction of a `SpaceObject` or `AccountObject` asks its guard first, inside
      `blockConcurrencyWhile`, so no request runs before it. With a marker, a space sets the new
      generation and `epoch`, queues the current role of every member and `null` for every former member
      in its log, and closes every live socket with 1012 so devices reconnect and see the generation; an
      account sets the new generation and `keys_held` when it has a bundle. Then the marker is cleared.
    - A guard that can't be read throws, and the object refuses to serve rather than risk the old
      generation. Point-in-time recovery doesn't run in local development, so the marker path is tested
      locally and the bookmark itself in the restore drill (#1384).

## Consequences

- Each object construction, hibernation wakes included, costs one extra call to its guard.
- A space restore can leave an account that was added after the restore point listing the space until
  its next call answers `404`; a device re-appending the log's `add` puts it back.
- Billing stays dormant until `RELAY_PAID_FROM` is set, so stages 1 and 2 run the same code with no
  payment check, and a lapse can't delete data until the platform sends the emails.
