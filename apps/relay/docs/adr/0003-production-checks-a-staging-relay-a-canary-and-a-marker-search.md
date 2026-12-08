# ADR 0003: Production checks: a staging relay, a canary and a plain-text marker search

## Status

Accepted, 2026-12-08 (#1384). It builds layer 7 of root [ADR 0008](../../../../docs/adr/0008-sync-is-tested-before-it-takes-money.md)
on the hosted relay of [relay ADR 0002](0002-the-hosted-relay-on-durable-objects.md). #1384's body
holds the owner's design; this ADR decides what that design left open. Each choice marked
**(reversible)** was made by the building thread under the owner's "do it all, do not ask me to
confirm" of 2026-12-08, and the owner can change it.

## Context

#1384 asks for a canary on staging and on production, a daily search for a marker string, and a
restore drill on staging. #956 left one Worker, `relay`, at `sync.trajectonomics.com`, no staging,
no way for a program to get a relay token without a person signing in, and no admin surface but
the drill's `POST /admin/restore`.

## Decision

1. **A staging relay (reversible).** `wrangler.jsonc` gains `env.staging`: the Worker
   `relay-staging` on the Custom Domain `sync-staging.trajectonomics.com`, with its own Durable
   Object namespaces, its own D1 `traj-relay-staging`, its own rate-limit namespaces, and no cron
   (no Polar reconcile). It keeps production's issuer and audience, so one platform token works on
   both and each relay's allow-list decides who gets in. Its `RELAY_ALLOWED_ACCOUNTS` lists only
   the canary (and later #1383's test accounts). The relay deploy job runs staging's migrations,
   deploys staging and checks its `/healthz` and an anonymous `/v1/me` (`401` only once its settings
   parse) before production's migrations and deploy, so a bad D1 migration, build, boot or setting
   stops before production. A Durable Object's own schema step runs only when an object is first
   called, which the canary does on staging within five minutes. Staging never sets `RELAY_PAID_FROM`: it has no
   reconcile cron, so its billing stays off.
   - Why not the canary on production alone: the planted "relay down" failure and the quarterly
     restore drills then run where no person's data is, production's `ADMIN_TOKEN` stays unset,
     and #1383 gets a hosted target.
   - A Custom Domain, not `workers.dev`: a Worker can `fetch()` another Worker's Custom Domain,
     but not its `workers.dev` address.

2. **The canary's identity (reversible; auth ADR 0010, in #1466).** A first-party confidential OAuth client
   `traj-sync-canary` with only the `client_credentials` grant, authenticated by `private_key_jwt`
   (Ed25519; the public key is in the auth migration, the private key is the canary's secret
   `CANARY_CLIENT_KEY`), and one scope, `sync:canary`, allowed only on the relay resource. The
   token's `sub` is the client id, so the canary's account on both relays is `traj-sync-canary`.
   No person signs in, no grant expires after 90 days, and the platform stores no secret. The
   relay needs no change: the token has the platform's issuer, the relay's audience and a `sub`.
   - #1355 and #955 still need their own clients linked to the relay resource for people's
     tokens; this client is not for them.
   - **Billing:** once production sets `RELAY_PAID_FROM` (#1386 stage 3), an account with no plan
     is refused pushes (`402`), and the canary would alert every five minutes. Before that date the
     billing work (#1447) must cover the canary, for example with a list of complimentary accounts
     that `covered()` honours, holding `traj-sync-canary`.

3. **The canary Worker** `relay-canary` (`src/canary/`, `wrangler.canary.jsonc`), with no route
   and no `workers.dev` address, writes its results to D1 `traj-canary`.
   - **Every 5 minutes**, for each target (staging, then production), one probe:
     1. a token, one per run, from the platform's token endpoint;
     2. device A reads `GET /v1/me` and puts its key bundle when the account has none or holds
        its keys (`keys_held`, the restore rule);
     3. device A reads the space's log; a `404` creates the space; a `Sync-Generation` other than
        the one last stored is a restore, and device A follows root ADR 0002 decision 11: it
        pulls from `seq` 0, appends again any log entry it holds that the relay lacks, and
        pushes its record again;
     4. device A pushes one record, `ping`, whose plaintext carries the day's marker and the run's
        id, with `base_seq` from a pull (one retry on `409`);
     5. device B, which shares only the account root key with A, opens the account identity from
        `GET /v1/me`, verifies the bundle, opens the space keys from the log's envelope, pulls from
        `seq` 0, decrypts `ping` and checks the run id;
     6. the run's row records the target, ok or the step that failed and its status, the
        round-trip time from A's push to B's decrypt, both generations, and whether it recovered.
   - **What it re-appends after a restore:** the canary writes no log entry after its genesis, and
     its genesis and envelope are derived from the seed byte for byte, so it keeps no log of its
     own: it re-derives the one entry a restore can take away.
   - **Keys** come from the secret `CANARY_SEED` by HKDF-SHA256, with a label per target and a
     `CANARY_ROUND` var to start a fresh space: the account root key, the identity, and each
     target's space id, space key and index key. D1 holds no key, and losing it loses nothing.
     The genesis envelope's HPKE ephemeral key is drawn from the seed too (`genesis/<target>/<round>`),
     so the genesis hash never changes; record nonces come from the runtime's CSPRNG. A new round leaves the old round's space behind, and it
     counts toward `RELAY_MAX_SPACES` (20) until someone deletes it.
   - **Alerts (reversible):** two failed runs in a row for a target send one email; the first good
     run after sends one more. Every alert is also a row in `alerts`. Mail goes through Cloudflare
     Email Service (`send_email` binding `ALERT`, from `canary@updates.trajectonomics.com`) to the
     secret `ALERT_TO`, set to `alerts@trajectonomics.com`, which lands in the domain's inbox like
     intake's `NOTIFY_TO`. A Monday summary of the week (runs, failures, round-trip p50 and p95,
     marker hits) reports the week. A canary that stops can't report its own silence, so an hourly
     GitHub Actions workflow reads the newest row of `runs` (with the deploy workflow's Cloudflare
     token) and fails when it is more than 20 minutes old; GitHub tells the owner of a failed
     scheduled run.

4. **The plain-text marker.** Each UTC day the canary draws a marker,
   `TRAJCANARY-YYYYMMDD-` and 16 random lowercase letters, and keeps it in `markers`. Every
   record it writes carries it, encrypted. Any hit for today's or yesterday's marker is a privacy
   incident: an email at once, and a row in `marker_hits`. Three searches:
   - **Storage, daily:** the relay exports a `CanaryScan` entrypoint, reachable only through a
     service binding (the canary's `RELAY` and `RELAY_STAGING`), never over HTTP. `scan(needles)`
     reads, row by row through the SQL cursor, every table (not `sqlite_*` or `_cf_*`) in the
     `AccountObject` of `RELAY_CANARY_ACCOUNT` and in each space that account owns (at most 50;
     a space another account shared with it is not the canary's storage), and returns only counts:
     objects, tables, rows, and hits per needle (a value holds the needle's UTF-8 bytes, as text or
     inside a blob). It is refused while an object restores.
   - **The scan's control:** the canary passes both markers and the `blind_id` of its `ping`
     change, which only that space's change rows hold, in plain base64url. The scan must report at
     least two objects (the account and the space) and find the control; otherwise it read nothing
     that matters, and the canary alerts that the storage search is blind. (The account id would
     not do: the `AccountObject` holds it too, so it is found even when no space was read.)
   - **Workers logs, continuously:** `relay` and `relay-staging` name `relay-canary` as a tail
     consumer. Its `tail()` searches each trace's console messages, exceptions and the unredacted
     request URL for the two markers, and keeps only a count per script. It also counts the
     traces it saw per script: the canary's own probes reach each relay 288 times a day, so a
     relay with no trace in a day means the tail is not attached, and the daily job alerts that the
     log search is blind. The daily job reports the day's counts.
   - **PostHog, daily:** a HogQL `count()` of the last two days' events whose properties hold a
     marker, with the secret `POSTHOG_PERSONAL_API_KEY` (project 268299, EU). Its control is the
     same window's unfiltered `count()`, which the apps and sites keep above 0: a 0 there means the
     query reads nothing, and the canary alerts that the PostHog search is blind. Without the key
     the search is recorded as skipped.

5. **The drills**, each on staging, recorded in `docs/runbooks/sync-canary.md`:
   - **Relay down (#1384's planted failure):** detach staging's Custom Domain until two runs fail
     and the alert arrives, then redeploy staging and see the recovery email.
   - **Marker in a log (#1384's planted marker):** staging is deployed for the drill with
     `RELAY_TEST_HOOKS=1` and `ADMIN_TOKEN` set, and the test-only `POST /admin/test-log` writes
     one console line holding today's marker; the tail counts it and the incident email arrives.
     One request carrying the marker in its URL proves the URL search the same way. Then staging
     is deployed again from `main` and the secret deleted; a day without a plant counts 0.
   - **Restore (before stage 1, then each quarter):** with `ADMIN_TOKEN` set on staging for the
     drill only, restore the canary's space and then its account to a point an hour back. The
     data must really go back (the space's last `seq` drops), the canary's next run must see the
     new generation, recover by the restore rule, and pull and decrypt again; then delete the
     secret.

## Consequences

- Each relay invocation also runs the canary's `tail()`, billed by CPU time; at beta traffic it is
  small. The tail sees request metadata only to count markers and stores none of it.
- The canary account `traj-sync-canary` must stay in production's `RELAY_ALLOWED_ACCOUNTS` when
  stage 1 adds people (the secret replaces the whole list).
- The canary holds no one's data, so its alerts and rows carry steps, statuses and times, never
  record content.
