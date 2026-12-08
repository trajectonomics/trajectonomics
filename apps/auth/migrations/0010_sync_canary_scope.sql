-- Hand-written, not generated (ADR 0002, ADR 0010). The relay resource allows the sync canary's
-- scope, `sync:canary`, which only a client_credentials-only client may list (ADR 0010, decision 2).
-- The generator inserts a resource row once and never updates it, so the wider allowlist is one
-- UPDATE. Its JSON is the manifest's relay `allowedScopes`, in the same order:
-- `src/core/clients-migration.test.ts` fails when the two drift. 0003 and 0009 are history and are
-- never edited.

update "oauthResource" set "allowedScopes" = '["openid","profile","email","offline_access","sync:canary"]', "updatedAt" = '2026-12-08T00:00:00.000Z' where "identifier" = 'https://sync.trajectonomics.com';
