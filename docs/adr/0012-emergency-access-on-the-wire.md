# ADR 0012: Emergency access on the wire: trusted contacts, waiting periods, printed kits and forced rotation

## Status

Accepted, 2026-12-10, by the #1358 thread under the owner's instruction of 2026-12-08 ("do it all,
do not ask me to confirm, finish this work"). It builds
[ADR 0005](0005-emergency-access-a-trusted-contact-and-a-printed-kit.md) on top of
[ADR 0002](0002-sync-moves-encrypted-records-through-spaces.md),
[ADR 0003](0003-sync-keys-root-identity-and-space-keys.md),
[ADR 0004](0004-spaces-are-shared-through-a-signed-membership-log.md) and
[ADR 0010](0010-sharing-on-the-wire-invites-the-ledger-space-and-summary-records.md), and fixes
what ADR 0005 leaves to the implementation: the relay routes for trusted contacts and kits, kit
challenge bytes, kit sessions, `key-change` authoring and crash-safe forced rotation, non-owned
space key-change requests, lapsed-plan handling, platform transactional emails, and the records
emergency access adds. Choices marked **(reversible)** were made without the owner and are listed
on #1358 so the owner can undo them.

## Context

ADR 0005 decides the two emergency routes — a trusted contact with role `emergency` behind a 1–30
day waiting period, and a printed emergency kit with a 56-character key, QR code, kit sign-in key
and forced rotation after use — plus two platform transactional emails and the Sync page FAQ update.
`packages/sync-core` and OpenJot's Rust core already implement `EmergencyWrap`, the `ark emergency`
and `kit auth` labels, 56-character Crockford base32 encoding with a 24-bit checksum, and log
replay for `emergency` and `key-change`. Before the relay, platform and both clients can ship
release 3's emergency access, they must agree on wire formats, routes, state transitions and record
fields.

## Decision

1. **Trusted contact invite (`role: "emergency"`).**
   - `INVITE_ROLES` gains `"emergency"` alongside `"admin"`, `"writer"` and `"reader"`.
   - `POST /v1/spaces/{id}/invites` accepts `role: "emergency"` from the space's `owner` only (`403`
     for `admin`).
   - Inviting and admitting a trusted contact uses ADR 0010's invite flow unchanged. As with
     `admin`, the approval screen requires confirming the contact's safety code in person or on a
     call (ADR 0005, decision 1).
   - When the owner chooses "every space I own, including later ones" (the default), their device
     adds the contact to each space they currently own (with `history: "all"` when all epochs are
     held, else `"from-now"`) and, whenever they create a new space later, appends an `add` entry
     with `role: "emergency"` using the contact's public keys from the owner's personal space log
     and seals epoch 1 to them.
   - **Personal space with other members:** clients (`setup.rs` in OpenJot, `join-checks.ts` in
     CLI) accept a personal space whose membership log includes other members only when:
     1. `state.owner === accountId` and the owner's key check passes (decision 5);
     2. every other member in the log has role `"emergency"` or `"reader"` (never `"admin"` or
        `"writer"`); and
     3. after decrypting, the space contains **no** `sync.space` record (household and summary
        spaces always hold `sync.space`, per ADR 0010 decision 6), checked before writing any
        ledger data.

2. **Emergency contact policy and waiting period on the relay.**
   - Emergency request state and waiting periods live **under each space** (`/v1/spaces/{id}/emergency/…`)
     so the hosted relay routes them to the space's Durable Object alongside the space's log and
     envelopes **(reversible)**.
   - The default waiting period is **7 days** (integer `wait_days` from `1` to `30`, ADR 0005,
     decision 1).

   | Call | Who | Does |
   |---|---|---|
   | `PUT /v1/spaces/{id}/emergency/{contact_id}` `{wait_days}` | Space owner | Sets `wait_days` (integer `1..30`) for a current `emergency` member (`400` out of range, `404` if not an `emergency` member). Answers `{contact_id, wait_days}` |
   | `GET /v1/spaces/{id}/emergency` | Space owner or current `emergency` member | For owner: `{contacts: [{contact_id, wait_days, status, requested_at, release_at, decided_at}]}`. For an `emergency` member: `{contact_id, wait_days, status, requested_at, release_at, decided_at}` for themselves only |
   | `POST /v1/spaces/{id}/emergency/request` | Current `emergency` member | Starts or returns a release request. If already released (`status = "released"` or `status = "pending"` with `now >= release_at`), answers `{status: "released", ...}`. If already `pending` and `now < release_at`, answers the existing request idempotently without re-emailing. Otherwise (`none` or `denied`) creates `pending` with `requested_at = now`, `release_at = now + wait_days * 86_400_000`, queues the `"emergency-request"` email effect for the space owner (every new `pending` request notifies the owner, so a denied contact can never re-request silently), and answers `200 {status: "pending", requested_at, release_at, wait_days}` |
   | `POST /v1/spaces/{id}/emergency/{contact_id}/decide` `{decision: "deny" \| "allow"}` | Space owner | Acts on a `pending` request (`404` when none is pending; `409 already-released` if `now >= release_at` when denying). `"deny"` sets `status = "denied"`, `decided_at = now` and releases nothing (the contact may ask again later). `"allow"` sets `status = "released"`, `decided_at = now` and releases at once |

   - **Release rule:** an `emergency` member is released at time `now` if and only if their space
     request has `status === "released"` or (`status === "pending"` and `now >= release_at`).
   - **Envelope holding and read access:**
     - Before release: `GET /v1/spaces/{id}/log` returns `envelopes: []` for the `emergency` member,
       and `pull` / `live` return `403 forbidden`.
     - After release: `GET /v1/spaces/{id}/log` serves the `emergency` member's held envelopes, and
       `pull` / `live` allow reading like a `reader`. `push` remains `403 forbidden`.
     - On `remove` or `leave` for that account: the relay drops their held envelopes and deletes
       their emergency config and request in that space.
     - On `set-role` away from `emergency` (e.g. promoting to `reader`/`writer`/`admin`): the relay
       clears only their emergency config and request, and **keeps** their held envelopes so they
       retain history access across earlier epochs.
   - **Contact reading released spaces (`sync.joined`):** `sync.joined`'s `kind` gains `"emergency"`
     alongside `"household"` and `"summary"`. When a contact's device sees a space in `GET /v1/me`
     with `role === "emergency"` (once released) or `role === "reader"` (after kit redemption) that
     is not yet in `sync.joined`, the device offers it for confirmation and, once confirmed, writes
     `sync.joined` with `kind: "emergency"`, `genesis`, and `inviter` (the space's owner at the
     `add` entry). Emergency spaces are read-only and never move the contact's ledger.
   - **Contact rotating identity keys:** when an account holds `role: "emergency"` in any space,
     both clients warn before identity-key rotation that the owner's devices must approve the new
     key before emergency access covers it again (ADR 0005, decision 1).

3. **Printed emergency kit: key, sign-in key, QR payload and registration.**
   - A kit has a 32-byte random **kit key** (encoded as 56 Crockford base32 characters in 14 groups
     of 4 with a 24-bit SHA-256 check, reusing `encodeRecoveryKey` / `decodeRecoveryKey`), a
     16-byte random `kit_id` (32 lowercase hex characters), and a **name** (1–64 Unicode code
     points, following ADR 0010's name rule; default `"Emergency kit"`). The kit name is stored in
     plaintext on the relay so the relay can include it in the kit-used email; this is recorded in
     [ADR 0007](0007-sync-threat-model.md).
   - The **kit sign-in key** is an Ed25519 key pair whose 32-byte seed is
     `HKDF-SHA256(ikm = kit_key, salt = empty, info = utf8("trajectonomics sync v1 kit auth"), length = 32)`
     (ADR 0003, decision 3; ADR 0005, decision 3).
   - The owner's device adds an `EmergencyWrap` (`{kind: "emergency", kitId, sealed}`) to the
     account's `SignedKeyBundle` (`PUT /v1/me/keys`), keeping `KeyBundle`'s signed fields unchanged
     so existing bundle/wrap vectors remain byte-identical, and registers the kit sign-in public
     key on the relay:

   | Call | Who | Does |
   |---|---|---|
   | `PUT /v1/me/kits/{kit_id}` `{public_key, name}` | Account owner | Registers or updates a kit's 32-byte hex Ed25519 sign-in public key and display name. Refused with `409 kit-blocked` while `kit_used` is active, `409 too-many-kits` past 10 kits, or `400` if `kit_id` is not present in the stored bundle's `emergency` wraps. Answers `200 {kit_id, name, created_at}` |
   | `GET /v1/me/kits` | Account owner | Lists registered kits: `{kits: [{kit_id, name, public_key, created_at}]}` |
   | `DELETE /v1/me/kits/{kit_id}` | Account owner | Deletes the registered sign-in key (`{deleted: true}`, `404` when missing) |

   - **Automatic pruning:** whenever `PUT /v1/me/keys` stores a bundle, the relay deletes any
     registered kit whose `kit_id` does not appear in the new bundle's `emergency` wraps. Cancelling
     a kit therefore removes its wrap from the bundle and drops its sign-in key atomically.
   - **Printable sheet & QR payload (reversible):** the QR code encodes
     `trajectonomics-kit:v1?a=<owner>&i=<kit_id>&k=<kit_key_b64url>` (and `&r=<relay>` when the
     relay is not `https://sync.trajectonomics.com`). Using a custom scheme instead of `https://`
     avoids putting a never-expiring kit key into synced browser history if scanned by a phone's
     default camera. As in ADR 0010, a device refuses a kit whose `r` does not match its own relay
     and never sends its sign-in token to a relay named by a kit. The printed sheet shows the kit's
     name, the 56-character Crockford kit key in 14 groups of 4, the owner account id, the kit id
     (for manual entry without a camera), and plain-words instructions.

4. **Using a printed kit: challenge, redemption and kit session.**
   - Challenges and kit sessions live on the owner's account store (`AccountObject` in the hosted
     relay), routed by `owner` in the request body so no global index is needed **(reversible)**.
   - Signed challenge bytes (all variable-length strings u16be length-prefixed per ADR 0003
     decision 3):
     `utf8("trajectonomics sync v1 kit auth") ‖ u16be(owner) ‖ u16be(kit_id) ‖ u16be(holder) ‖ u16be(challenge_id) ‖ nonce(32)`
     where `challenge_id` is 32 lowercase hex characters (16 random bytes) and `nonce` is 32 random
     bytes.

   | Call | Who | Does |
   |---|---|---|
   | `POST /v1/emergency/kit/challenge` `{owner, kit_id, public_key}` | Any signed-in caller (holder) | First checks that `(owner, kit_id)` exists with matching `public_key` (`404 not-found` otherwise, so callers without a valid kit key cannot probe account state). Next refuses with `409 keys-held` while `owner.keys_held` is true (a restore may have revived a cancelled kit). Next checks `owner.kit_used`: if active for a *different* `kit_id` or *different* `holder`, returns `409 kit-blocked`; if active for the **same** `(kit_id, holder)`, allows a fresh challenge so a lost response, timeout or partial `add` never locks out the legitimate holder. Generates a 32-byte random `nonce` and 16-byte `challenge_id` (TTL 5 minutes, bound to `holder = caller`), and returns `200 {challenge_id, nonce}` (both lowercase hex) |
   | `POST /v1/emergency/kit/redeem` `{owner, kit_id, challenge_id, signature}` | Same signed-in holder | Atomically re-checks `keys_held` (`409 keys-held`), `kit_used` (`409 kit-blocked` if active for another kit or holder), challenge existence/ownership/expiry, and strict Ed25519 `signature` under the kit's `public_key` over the signed challenge bytes. Consumes the challenge. If `kit_used` was `null`, sets `kit_used = {kit_id, kit_name, holder, used_at: now}` (blocking every other kit and holder until rotation) and queues the `"kit-used"` email effect for `owner`; if `kit_used` already matched `(kit_id, holder)`, keeps the original `kit_used` without re-emailing. Creates a 15-minute kit session (`session_id` = 16 random bytes, 32 lowercase hex chars) and returns `200 {bundle, spaces, kit_session, expires_at}` where `spaces` lists the `space_id`s where `owner` holds role `"owner"` and `kit_session` is `"<owner>:<session_id>"` |

   - **Kit session routing & scope on space routes:**
     - In the hosted Worker (`dispatch.ts`) and Bun server, when a request carries header
       `X-Kit-Session: <owner>:<session_id>`, the router validates `(session_id, holder = caller, now)`
       against `AccountObject(owner)` / `AccountStore(owner)` and passes the verified `kitOwner` into
       `CoreRequest` / `SpaceObject` (which never calls `AccountObject` directly).
     - When `kitOwner` is set and `meta.state.members.get(kitOwner)?.role === "owner"`:
       - `GET /v1/spaces/{id}/log` is permitted and serves envelopes addressed to `kitOwner` (so
         the holder can unwrap all epoch keys with the owner's X25519 key).
       - `POST /v1/spaces/{id}/log` is permitted **only** for an entry signed by `kitOwner` that
         grants `caller` role `"reader"`:
         - `kind === "add"`, `body.account_id === caller`, `body.role === "reader"`, `body.history === "all"` (or `"from-now"` if an epoch key is missing), when `caller` is not yet a member; OR
         - `kind === "set-role"`, `body.account_id === caller`, `body.role === "reader"`, when `caller` is already an `emergency` member of that space.
       - Any other entry kind, target or role in a kit session returns `403 forbidden`. (Per ADR
         0005 decision 4.3, this is an honest-client guard, not a cryptographic boundary: a holder
         who holds the owner's identity keys can act as the owner on a custom client.)
     - If `caller` is already a `reader`, `writer`, `admin` or `owner` in a space, the holder's app
       skips that space.
   - From then on, the holder drops the owner's keys from memory and syncs those spaces as an
     ordinary `reader`.

5. **Forced ARK and identity-key rotation, `key-change` authoring, and non-owned spaces.**
   - `GET /v1/me` adds `kit_used: {kit_id, kit_name, holder, used_at} | null`.
   - When `kit_used !== null`, the owner's devices block normal sync and require rotating the ARK
     and identity keys on the next unlock (ADR 0003, decision 9; ADR 0005, decision 4.4). Before
     the `rotate`, the rotation flow prompts the owner to review members and optionally remove the
     kit holder (ADR 0005, decision 4).
   - **Member epoch entitlement (`fromEpoch`) and `key-change` in `authorEntry`:**
     - `Member` in `LogState` tracks `fromEpoch: number` (`1` for `genesis` and `add` with
       `history: "all"`; `entry.epoch` for `add` with `history: "from-now"`).
     - `packages/sync-core` and OpenJot's Rust core enable `kind: "key-change"` in `authorEntry`.
       `sealAll` seals epochs `target.fromEpoch .. state.epoch` (intersected with epochs the author
       holds, requiring `state.epoch` to be present, in ascending epoch order) to the target's new
       X25519 key. A `from-now` member never receives earlier epochs on `key-change`.
     - For the owner's own `key-change`, the entry is signed by the **old** Ed25519 key (ADR 0004,
       decision 9).
   - **Crash-safe and device-loss-safe rotation sequence on the owner's device:**
     - `KeyBundle` gains an optional field `previousEncryptedIdentity?: string` (the old
       `X25519 private ‖ Ed25519 seed` encrypted under the **new** ARK with `LABELS.identity`,
       covered by the bundle signature when present and omitted otherwise so existing bundle
       vectors stay byte-identical).
     1. Draw a fresh 32-byte ARK, fresh `(newX25519, newEd25519)` identity keys, and a fresh
        32-byte `newRecoveryKey`; build `stagingBundle` (`version = oldVersion + 1`, password wrap,
        new recovery key wrap, **no** `emergency` wraps, `previousEncryptedIdentity` holding
        `oldKeys` encrypted under `newArk`, signed with `newEd25519`).
     2. Show `newRecoveryKey` to the owner and confirm they saved it, and **durably stage**
        `pending_rotation` on disk (`oldKeys`, `newKeys`, `newRecoveryKey`, `stagingBundle`, list
        of owned `space_ids` with the personal space first) before any remote write.
     3. **Upload `stagingBundle` to the relay first (`PUT /v1/me/keys`)** so **both** `newKeys` and
        `oldKeys` are durably recoverable on the relay before any space log is mutated (if this
        device is lost mid-flight, any other or newly-joined device unlocking `stagingBundle`
        recovers both key pairs and finishes the rotation). When `PUT /v1/me/keys` receives a
        bundle with `previousEncryptedIdentity` present, the relay drops all kit registrations and
        active kit sessions, and **keeps `kit_used` active** (while keeping `last_kit_used_at` for
        decision 6's 30-day lapse window) until the final bundle arrives without
        `previousEncryptedIdentity`.
     4. For each owned space, **personal space first** (resuming idempotently from `pending_rotation`
        or from `stagingBundle.previousEncryptedIdentity` on any device, and aborting if the
        personal space's current log key is neither `oldEd25519` nor `newEd25519`, which prevents
        two devices rotating to different keys at once):
        - Optionally `remove` the kit holder if the owner chose to.
        - If the owner's current log key is still `oldEd25519`, append `key-change` (signed with
          `oldEd25519`) setting `newPublicKeys` and re-sealing epochs `1..state.epoch` to
          `newX25519`. Record the `key-change` entry number `kcN`.
        - Append `rotate` (signed with `newEd25519`) starting a new epoch sealed to all remaining
          members. (This also gives new devices a post-rotation entry signed by `newEd25519`.)
        - Re-sign the latest change of every record the owner authored in that space under the new
          epoch and `newEd25519` with **`cause = kcN`** (the `key-change` entry's `n`, which
          `cause.ts` accepts for the author's own records).
     5. For each non-owned space where the person is `admin`, `writer`, `reader`, or `emergency`,
        post `POST /v1/spaces/{id}/key-change-request` (below) so that space's owner/admin can
        approve the new key. Retain `oldX25519` locally until all non-owned spaces approve the new
        key so existing envelopes there remain readable in the meantime.
     6. Upload `finalBundle` (`version = stagingBundle.version + 1`, identical to `stagingBundle`
        except `previousEncryptedIdentity` is omitted, signed with `newEd25519`) via
        `PUT /v1/me/keys`. When `PUT /v1/me/keys` receives a higher `version` without
        `previousEncryptedIdentity` whose `publicKeys.ed25519` differs from the pre-rotation key
        (or clears an in-progress rotation whose `stagingBundle` already rotated `ed25519`), the
        relay clears `kit_used = null`. Uploading a bundle with the same `ed25519` key as before
        kit use does **not** clear `kit_used`.
     7. Commit `newKeys` as active locally and delete `pending_rotation`.
   - **New devices joining & other devices updating pinned signing key after rotation:**
     - **Envelope deduplication after `key-change`:** `GET /v1/spaces/{id}/log` serves only the
       newest envelope (highest `n`) per `(recipient, epoch)`, so old envelopes sealed to a rotated
       X25519 key are not served once replaced. As defence in depth, clients (`setup.rs` and CLI
       `envelopeStep`) also skip an envelope that fails decryption when a newer envelope for the
       same `(recipient, epoch)` succeeds.
     - **New device (`join-checks.ts` / `setup.rs`):** verifies that `replayedState.owner === accountId`,
       `replayedState.members.get(accountId).public_keys.ed25519 === currentEd25519`, AND at least
       one entry in the log (`genesis` itself, or a later entry such as `rotate`) was signed by
       `currentEd25519`. A forged `genesis + key-change` without an entry signed by `currentEd25519`
       is rejected. **In-progress rotation exception:** when the unlocked bundle carries
       `previousEncryptedIdentity`, the device decrypts `(oldX25519, oldEd25519)` under the new ARK
       and accepts a log whose current owner key is either `oldEd25519` (with an entry signed by
       `oldEd25519`) or `newEd25519` (with an entry signed by `newEd25519`), then resumes at step 4.
     - **Existing devices of the owner:** when an existing device with pinned `oldEd25519` pulls
       its personal space log and replays a valid `key-change` for `owner` signed by `oldEd25519`
       chaining from its remembered `log_head`, it advances its `trustedSigningKey` to
       `newPublicKeys.ed25519`, verifies the newer bundle from `GET /v1/me` under that key, and
       prompts the owner to unlock with the new sync password or recovery key. If the newer bundle
       carries `previousEncryptedIdentity` (rotation paused before `key-change`), unlocking it
       decrypts `oldEd25519`, checks that it matches the device's pinned `trustedSigningKey`, and
       resumes at step 4.
   - **Non-owned space key-change requests (ADR 0004, decision 9):**
     - Uses a dedicated label `"trajectonomics sync v1 key change request"` (no bundle wraps or
       encrypted identity are ever sent to other members). Signed bytes:
       `utf8("trajectonomics sync v1 key change request") ‖ space_id(16) ‖ u16be(account_id) ‖ x25519(32) ‖ ed25519(32)`,
       signed with the member's **new** Ed25519 key.

   | Call | Who | Does |
   |---|---|---|
   | `POST /v1/spaces/{id}/key-change-request` `{public_keys: {x25519, ed25519}, signature}` | Any current member (`admin`, `writer`, `reader`, `emergency`) | Verifies strict Ed25519 `signature` under `public_keys.ed25519` over the signed bytes above, checks that `public_keys.ed25519` differs from the member's current log key, and stores `{account_id: caller, public_keys, signature, requested_at: now}`. Answers `200 {status: "pending"}` |
   | `GET /v1/spaces/{id}/key-change-requests` | Space owner or admin | Lists pending requests: `{requests: [{account_id, public_keys, signature, requested_at}]}` |
   | `DELETE /v1/spaces/{id}/key-change-requests/{account_id}` | Space owner or admin | Dismisses a pending request (`{deleted: true}`) |

   - An owner/admin's device verifies the request signature, displays `"<name>'s safety code changed"`
     with the new safety code for confirmation, and on approval writes `key-change` (which also
     clears the pending request on the relay). The member's own device then sees the `key-change`
     and re-signs their authored records with `cause = key-change entry n`.

6. **Lapsed-plan rules (ADR 0002, decision 10).**
   - During a plan lapse, `lapse.ts` allows:
     - `GET /v1/spaces/{id}/emergency`, `POST /v1/spaces/{id}/emergency/request`,
       `POST /v1/spaces/{id}/emergency/{contact_id}/decide`;
     - `POST /v1/emergency/kit/challenge` and `POST /v1/emergency/kit/redeem`;
     - kit-session `POST /v1/spaces/{id}/log` (`add` or `set-role` to `reader` for the kit holder).
   - `SpaceObject`'s lapse deletion gate matches ADR 0002 decision 10 and delays deletion while:
     - any `emergency` request is `pending` with `now < release_at`; OR
     - any `emergency` request was released or denied within the last 30 days
       (`now - event_at < 30 * 86_400_000`), where a timer-released request (`status = "pending"`
       with `now >= release_at`) has `event_at = release_at`, and an explicitly `"released"` or
       `"denied"` request has `event_at = decided_at`; OR
     - a kit was used for the space's owner within the last 30 days
       (`now - last_kit_used_at < 30 * 86_400_000`).
   - When `AccountObject` records a kit redemption, it persists `last_kit_used_at = now` (retained
     across rotation) and fans it out via its outbox to each owned `SpaceObject`, which stores
     `last_kit_used_at` on `space_state` so `SpaceObject` never calls `AccountObject` directly.

7. **Two transactional emails from `apps/auth` via service binding.**
   - `apps/relay/wrangler.jsonc` adds an optional service binding `AUTH` (`service: "auth"`).
   - In the hosted relay, email effects are queued in the Durable Object outbox and retried on
     failure (matching the existing outbox pattern in `SpaceObject` / `AccountObject`).
   - `apps/auth` exposes `POST /internal/emergency-email` (refused on public hostnames, reachable
     only via the `AUTH` service binding at `https://auth.internal/internal/emergency-email`
     **(reversible)**):
     - `{kind: "emergency-request", owner_id, requester_id, wait_days, release_at}`
     - `{kind: "kit-used", owner_id, holder_id, kit_name, used_at}`
   - `apps/auth` looks up `owner_id`'s email (and `requester_id`/`holder_id`'s display name if
     present, always including their account id alongside any user-controlled display name) in D1
     `user`, checks `marketingConsent.language` if present (default `"en"`), and sends via
     `env.EMAIL.send(...)` in EN or TH. Marketing opt-in is **never** checked (ADR 0005). Email
     addresses are **never** logged.
   - On a self-hosted Bun relay without a platform email service, the effect is a no-op (or
     captured by a test hook in local E2E tests), and the notice appears in the person's apps.

8. **Records emergency access adds** (encrypted in the owner's personal space):

   | Type | Id | Space | Fields |
   |---|---|---|---|
   | `sync.emergency` | Contact's `account_id` | Owner's personal space | `account_id`, `name` (contact's card name), `wait_days` (integer `1..30`), `all_spaces` (boolean), `space_ids` (array of 32-char hex space ids, empty when `all_spaces` is `true`) |
   | `sync.kit` | `kit_id` | Owner's personal space | `kit_id`, `name`, `created_at` (integer ms) |

9. **Plain-words copy and Sync page FAQ.**
   - Both OpenJot (EN & TH) and `openretire` carry ADR 0005 decision 5's plain-words explanations on
     setup screens.
   - `apps/site`'s Sync page FAQ answer on a lost password (`en-sync.ts` and `th-sync.ts`) updates
     to ADR 0005's exact wording: *"Use your recovery key. If you lose both and set up no emergency
     access, we can't recover your data, because we can't read it."* (and its Thai twin).

## Consequences

- `packages/sync-core` and OpenJot's Rust core gain `kitAuth` derivation/challenge signing,
  `fromEpoch` tracking and `key-change` authoring, `"emergency"` in `INVITE_ROLES` and
  `sync.joined`, emergency record validators, and updated shared vectors (updating the two
  pre-release refusal vectors `"emergency is not yet"` and `"key-change is refused"`).
- `apps/relay` gains `space_emergency`, `space_key_change_requests`, `account_kits`,
  `kit_challenges`, `kit_sessions`, and `kit_used` columns/tables in SQLite and Durable Objects,
  lapse exceptions for emergency access, outbox email delivery, and the optional `AUTH` binding.
- `apps/auth` gains `/internal/emergency-email` using its existing `EMAIL` binding and D1 `user`
  table.
- Both clients update their strict `/v1/me` parsers for `kit_used`, relax personal-space member
  checks for `emergency`/`reader` members, and implement the full trusted contact, printed kit,
  and crash-safe forced rotation flows.
