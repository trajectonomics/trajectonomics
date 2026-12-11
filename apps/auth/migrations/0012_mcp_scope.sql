-- Hand-written, not generated (ADR 0002, ADR 0010, ADR 0011). The relay resource allows the MCP
-- reader's scope, `sync:mcp`, which only a client_credentials-only client may list (ADR 0011,
-- decision 2). The generator inserts a resource row once and never updates it, so the wider
-- allowlist is one UPDATE. Its JSON is the manifest's relay `allowedScopes`, in the same order:
-- `src/core/clients-migration.test.ts` fails when the two drift. 0010 is history and is never edited.

update "oauthResource" set "allowedScopes" = '["openid","profile","email","offline_access","sync:canary","sync:mcp"]', "updatedAt" = '2026-12-10T00:00:00.000Z' where "identifier" = 'https://sync.trajectonomics.com';
