# ADR 0012: Emergency access on the wire: trusted contacts, waiting periods, printed kits and forced rotation

## Status

Accepted, 2026-12-10, by the #1358 thread under the owner's instruction of 2026-12-08 ("do it all,
do not ask me to confirm, finish this work"). It builds
[ADR 0005](0005-emergency-access-a-trusted-contact-and-a-printed-kit.md) on top of
[ADR 0003](0003-sync-keys-root-identity-and-space-keys.md),
[ADR 0004](0004-spaces-are-shared-through-a-signed-membership-log.md) and
[ADR 0010](0010-sharing-on-the-wire-invites-the-ledger-space-and-summary-records.md), and fixes
what ADR 0005 leaves to the implementation: the relay routes for trusted contacts and kits, kit
challenge bytes, kit sessions, forced ARK and identity-key rotation, platform transactional emails,
and the records emergency access adds. Choices marked **(reversible)** were made without the owner
and are listed on #1358 so the owner can undo them.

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
   | `POST /v1/spaces/{id}/emergency/request` | Current `emergency` member | Starts or returns a release request. If already released (`status = "released"` or `status = "pending"` with `now >= release_at`), answers `{status: "released", ...}`. If already `pending` and `now < release_at`, answers the existing request idempotently without re-emailing. Otherwise creates `pending` with `requested_at = now`, `release_at = now + wait_days * 86_400_000`, emits the `"emergency-request"` email effect for the space owner, and answers `200 {status: "pending", requested_at, release_at, wait_days}` |
   | `POST /v1/spaces/{id}/emergency/{contact_id}/decide` `{decision: "deny" \| "allow"}` | Space owner | Acts on a `pending` request (`404` when none is pending; `409 already-released` if `now >= release_at` when denying). `"deny"` sets `status = "denied"`, `decided_at = now` and releases nothing (the contact may ask again later). `"allow"` sets `status = "released"`, `decided_at = now` and releases at once |

   - **Release rule:** an `emergency` member is released at time `now` if and only if their space
     request has `status === "released"` or (`status === "pending"` and `now >= release_at`).
   - **Envelope holding and read access:**
     - Before release: `GET /v1/spaces/{id}/log` returns `envelopes: []` for the `emergency` member,
       and `pull` / `live` return `403 forbidden`.
     - After release: `GET /v1/spaces/{id}/log` serves the `emergency` member's held envelopes, and
       `pull` / `live` allow reading like a `reader`. `push` remains `403 forbidden`.
     - When `remove`, `leave`, or `set-role` away from `emergency` is appended for that account, the
       relay drops their held envelopes and deletes their emergency config and request in that space.
   - **Contact rotating identity keys:** when an account holds `role: "emergency"` in any space,
     both clients warn before identity-key rotation that the owner's devices must approve the new
     key before emergency access covers it again (ADR 0005, decision 1).

3. **Printed emergency kit: key, sign-in key, QR payload and registration.**
   - A kit has a 32-byte random **kit key** (encoded as 56 Crockford base32 characters in 14 groups
     of 4 with a 24-bit SHA-256 check, reusing `encodeRecoveryKey` / `decodeRecoveryKey`), a
     16-byte random `kit_id` (32 lowercase hex characters), and a **name** (1–64 Unicode code
     points, following ADR 0010's name rule; default `"Emergency kit"`).
   - The **kit sign-in key** is an Ed25519 key pair whose 32-byte seed is
     `HKDF-SHA256(ikm = kit_key, salt = empty, info = utf8("trajectonomics sync v1 kit auth"), length = 32)`
     (ADR 0003, decision 3; ADR 0005, decision 3).
   - The owner's device adds an `EmergencyWrap` (`{kind: "emergency", kitId, sealed}`) to the
     account's `SignedKeyBundle` (`PUT /v1/me/keys`), keeping `KeyBundle`'s signed fields unchanged
     so frozen vectors remain byte-identical, and registers the kit sign-in public key on the relay:

   | Call | Who | Does |
   |---|---|---|
   | `PUT /v1/me/kits/{kit_id}` `{public_key, name}` | Account owner | Registers or updates a kit's 32-byte hex Ed25519 sign-in public key and display name. Refused with `409 kit-blocked` while `kit_used` is active, `409 too-many-kits` past 10 kits, or `400` if `kit_id` is not present in the stored bundle's `emergency` wraps. Answers `200 {kit_id, name, created_at}` |
   | `GET /v1/me/kits` | Account owner | Lists registered kits: `{kits: [{kit_id, name, public_key, created_at}]}` |
   | `DELETE /v1/me/kits/{kit_id}` | Account owner | Deletes the registered sign-in key (`{deleted: true}`, `404` when missing) |

   - **Automatic pruning:** whenever `PUT /v1/me/keys` stores a bundle, the relay deletes any
     registered kit whose `kit_id` does not appear in the new bundle's `emergency` wraps. Cancelling
     a kit therefore removes its wrap from the bundle and drops its sign-in key atomically.
   - **Printable sheet & QR payload (reversible):** the QR code encodes
     `https://trajectonomics.com/kit#a=<owner>&i=<kit_id>&k=<kit_key_b64url>` (and `&r=<relay>`
     when the relay is not `https://sync.trajectonomics.com`), using the same fragment rules as
     ADR 0010's `/join` link so the secret never reaches a server. The printed sheet also shows the
     kit's name, the 56-character Crockford kit key in 14 groups of 4, the owner account id, kit id
     (for manual entry without a camera), and plain-words instructions.

4. **Using a printed kit: challenge, redemption and kit session.**
   - Challenges and kit sessions live on the owner's account store (`AccountObject` in the hosted
     relay), routed by `owner` in the request body so no global index is needed **(reversible)**:

   | Call | Who | Does |
   |---|---|---|
   | `POST /v1/emergency/kit/challenge` `{owner, kit_id, public_key}` | Any signed-in caller (holder) | If `owner` has `kit_used` active, returns `409 kit-blocked`. If `(owner, kit_id)` exists with matching `public_key`, generates a 32-byte random `nonce` and 16-byte `challenge_id` (TTL 5 minutes, bound to `holder = caller`), and returns `200 {challenge_id, nonce}` (both hex). Otherwise `404 not-found` |
   | `POST /v1/emergency/kit/redeem` `{owner, kit_id, challenge_id, signature}` | Same signed-in holder | Verifies strict Ed25519 `signature` under the kit's `public_key` over `utf8("trajectonomics sync v1 kit auth") ‖ u16be(owner) ‖ u16be(kit_id) ‖ u16be(holder) ‖ u16be(challenge_id) ‖ nonce(32)`. Consumes the challenge, sets `kit_used = {kit_id, kit_name, holder, used_at: now}` on `owner` (blocking every other kit until rotation), creates a 15-minute kit session `{session_id, owner, holder, expires_at}`, emits the `"kit-used"` email effect for `owner`, and returns `200 {bundle, spaces, kit_session, expires_at}` where `spaces` lists the `space_id`s where `owner` holds role `"owner"` and `kit_session` is `"<owner>:<session_id>"` |

   - **Kit session scope on space routes:** when a request carries header `X-Kit-Session: <owner>:<session_id>`
     and `AccountStore(owner)` verifies that `session_id` belongs to `holder = caller` and has not
     expired:
     - `GET /v1/spaces/{id}/log` is permitted on spaces owned by `owner` and serves envelopes
       addressed to `owner` (so the holder's device can unwrap the epoch keys using the owner's
       identity key from the bundle).
     - `POST /v1/spaces/{id}/log` is permitted on spaces owned by `owner` **only** for an `add`
       entry whose `author === owner`, `body.account_id === caller`, and `body.role === "reader"`,
       with envelopes sealed to `caller` (ADR 0005, decision 4.3). Any other entry kind, target or
       role is `403 forbidden`.
   - From then on, the holder drops the owner's keys from memory and syncs those spaces as an
     ordinary `reader`.

5. **Forced ARK and identity-key rotation (`key-change` authoring).**
   - `GET /v1/me` includes `kit_used: {kit_id, kit_name, holder, used_at} | null`.
   - When `kit_used !== null`, the owner's devices block normal sync and require rotating the ARK
     and identity keys on the next unlock (ADR 0003, decision 9; ADR 0005, decision 4.4).
   - **Enabling `key-change` in `authorEntry`:** `packages/sync-core` and OpenJot's Rust core enable
     `kind: "key-change"` in `authorEntry`. `sealAll` seals every epoch the author holds (in
     ascending epoch order, requiring at least the current epoch) to the target's new X25519 key.
     For the owner's own key change, the entry is signed by the **old** Ed25519 key (ADR 0004,
     decision 9).
   - **Rotation sequence on the owner's device:**
     1. Draw a fresh 32-byte ARK and fresh `(newX25519, newEd25519)` identity keys.
     2. Encrypt the new identity private keys under the new ARK; wrap the new ARK for the sync
        password (re-entered) and a new 32-byte recovery key (shown once); include **no**
        `emergency` wraps; sign the bundle (`version = oldVersion + 1`) with `newEd25519`.
     3. For every space the owner owns:
        - Append `key-change` (signed with `oldEd25519`) setting the owner's new public keys and
          re-sealing all held epochs to `newX25519`.
        - Append `rotate` (signed with `newEd25519`) starting a new epoch sealed to all current
          members.
        - Re-sign the latest change of every record the owner authored in that space under the new
          epoch and `newEd25519` (with `cause = rotate entry n`).
     4. Upload the new bundle via `PUT /v1/me/keys`. When `PUT /v1/me/keys` receives a higher
        `version` whose `publicKeys.ed25519` differs from the stored bundle's `ed25519`, the relay
        clears `kit_used = null`, drops all kit registrations and invalidates all active kit
        sessions. Uploading a bundle with the same `ed25519` key does **not** clear `kit_used`.

6. **Two transactional emails from `apps/auth` via service binding.**
   - `apps/relay/wrangler.jsonc` adds a service binding `AUTH` (`service: "auth"`), optional in
     `Env` so self-hosted Bun and offline tests work without it.
   - `apps/auth` exposes an internal service-binding route `POST /internal/emergency-email` (reached
     only via the `AUTH` service binding — refused on public hostnames, following `data-worker.ts`'s
     `https://auth.internal/internal/…` pattern **(reversible)**).
   - Request body:
     - `{kind: "emergency-request", owner_id, requester_id, wait_days, release_at}`
     - `{kind: "kit-used", owner_id, holder_id, kit_name, used_at}`
   - `apps/auth` looks up `owner_id`'s email (and `requester_id`/`holder_id`'s display name if
     present, falling back to their account id) in D1 `user`, checks `marketingConsent.language` if
     a row exists (default `"en"`), and sends via `env.EMAIL.send(...)` in EN or TH. Marketing
     opt-in is **never** checked (ADR 0005). Email addresses are **never** logged.
   - On a self-hosted Bun relay without a platform email service, the effect is a no-op (or captured
     by a test hook in local E2E tests), and the notice appears in the person's apps (ADR 0005).

7. **Records emergency access adds** (encrypted in the owner's personal space):

   | Type | Id | Space | Fields |
   |---|---|---|---|
   | `sync.emergency` | Contact's `account_id` | Owner's personal space | `account_id`, `name` (contact's card name), `wait_days` (integer `1..30`), `all_spaces` (boolean), `space_ids` (array of 32-char hex space ids, empty when `all_spaces` is `true`) |
   | `sync.kit` | `kit_id` | Owner's personal space | `kit_id`, `name`, `created_at` (integer ms) |

8. **Plain-words copy and Sync page FAQ.**
   - Both OpenJot (EN & TH) and `openretire` carry ADR 0005 decision 5's plain-words explanations on
     setup screens.
   - `apps/site`'s Sync page FAQ answer on a lost password (`en-sync.ts` and `th-sync.ts`) updates
     to ADR 0005's exact wording: *"Use your recovery key. If you lose both and set up no emergency
     access, we can't recover your data, because we can't read it."* (and its Thai twin).

## Consequences

- `packages/sync-core` and OpenJot's Rust core gain `kitAuth` derivation/challenge signing,
  `key-change` authoring, `"emergency"` in `INVITE_ROLES`, emergency record validators, and shared
  vectors without altering any frozen vector in `released-vectors.json`.
- `apps/relay` gains `space_emergency`, `account_kits`, `kit_challenges`, `kit_sessions`, and
  `kit_used` columns/tables in SQLite and Durable Objects, plus the optional `AUTH` service binding.
- `apps/auth` gains `/internal/emergency-email` using its existing `EMAIL` binding and D1 `user`
  table.
- Both clients support the full end-to-end trusted contact and printed kit lifecycles, including
  forced ARK + identity-key rotation after kit use.
