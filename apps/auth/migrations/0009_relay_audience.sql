-- Hand-written, not generated (ADR 0002). The relay's OAuth resource moves from
-- https://relay.trajectonomics.com to https://sync.trajectonomics.com, as root ADR 0002 decision 7
-- names it (#1407). The generator only inserts rows, so a rename is an UPDATE. 0003 keeps the old
-- identifier as history and is never edited.
-- "oauthClientResource"."resourceId" references the identifier with no ON UPDATE, so the foreign-key
-- check is deferred to the end of the migration's transaction: the parent and any link move together.
-- No client is linked to the relay resource today.

pragma defer_foreign_keys = true;

update "oauthResource" set "identifier" = 'https://sync.trajectonomics.com', "updatedAt" = '2026-12-08T00:00:00.000Z' where "identifier" = 'https://relay.trajectonomics.com';
update "oauthClientResource" set "resourceId" = 'https://sync.trajectonomics.com' where "resourceId" = 'https://relay.trajectonomics.com';
