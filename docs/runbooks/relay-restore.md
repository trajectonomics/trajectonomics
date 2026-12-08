# Relay restore runbook

The hosted relay (`apps/relay`, Worker `relay`, relay ADR 0002) restores a space or an account from
Durable Objects' point-in-time recovery. Root ADR 0002 decision 11 is the rule: after a restore every
space and account has a new generation, and no device reaches restored data under the old one.

## When to restore

- A space's log or changes were damaged or deleted by a bad write, and the damage is not repaired by the
  devices' own sync.
- An account's data was lost, and its devices must put their key bundle back.

Restore is a last resort. Each restore asks every device of the affected space or account to reconnect and
see the new generation, so run it only when the data cannot be repaired another way.

Point-in-time recovery keeps 30 days of history. `at` must fall inside that window.

## What a restore does

1. The admin call writes a marker with a new generation into the object's guard, closes the object's live
   sockets with `1012 restored` so devices reconnect, then asks Cloudflare to restore the object's storage
   to `at` on its next start, and aborts the object.
2. The next request constructs the object, which finishes the restore before it serves:
   - a **space** takes the new generation and the guard's epoch, and queues each current member's role and
     `null` for each former member;
   - an **account** takes the new generation, and it holds its keys (`keys_held: true`) when it has a bundle.
3. The guard's marker is cleared.

While a restore is under way, the object answers every call with `503 restoring`, so no device reads or writes
the old generation. A space restored to before it existed stays in its members' account lists until each
member's next call answers `404`.

A guard that can't be read within 10 seconds makes its object refuse to serve, so a restore is never
half applied.

## The drill

Run this against the production Worker only with the owner's go-ahead.

1. Set the admin secret. It is a secret, never a `wrangler.jsonc` var:

   ```sh
   cd apps/relay
   wrangler secret put ADMIN_TOKEN
   ```

   Use a long random token. Without the secret every admin route answers `404 not-found`.

2. Ask for the restore. `kind` is `space` or `account`, `id` is the space id or the account id, and `at` is
   the point in time in milliseconds since the epoch:

   ```sh
   curl -sS -X POST https://sync.trajectonomics.com/admin/restore \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "content-type: application/json" \
     -d '{"kind":"space","id":"<space id>","at":1765000000000}'
   ```

   A `202 {"restoring":true,"epoch":n}` answer means the marker is written. `401` means the token is wrong.
   `501 restore-unsupported` means point-in-time recovery refused the bookmark. `detail` carries Cloudflare's reason, and nothing was written.
   `400 bad-request` means the body is wrong. With `"field": "at"`, `at` is outside the last 30 days or in the future.
   `503 restoring` means a restore is already under way on that object.

3. Check the result:
   - for a space: the next `GET /v1/spaces/<id>/log` carries a `Sync-Generation` header that is different
     from the one before the restore, and the members' live sockets had closed with `1012`;
   - for an account: `GET /v1/me` answers `keys: null` and `keys_held: true`. The account's devices put their
     bundle back with `PUT /v1/me/keys`, after which `keys_held` is `false` and `keys` is the bundle again.

4. Delete the admin secret, so the admin routes answer `404` again:

   ```sh
   wrangler secret delete ADMIN_TOKEN
   ```

## Local development

`wrangler dev` does not run point-in-time recovery, so a restore there answers `501 restore-unsupported`.
The marker path is tested locally with `RELAY_TEST_HOOKS=1` (never set in `wrangler.jsonc`): the test route
`POST /admin/test-mark-restored {kind, id}` writes the marker with no bookmark, and is `404` without it.
`src/cloudflare/restore-worker.test.ts` drives it.
