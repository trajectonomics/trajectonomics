-- Generated from `bun run schema` in apps/auth. Do not edit by hand.
-- Better Auth 1.7.28 tables: core, jwt, passkey, oauth provider and device authorization.
-- This migration adds only: marketingSend.
create table "marketingSend" ("id" text not null primary key, "startedAt" date not null, "completedAt" date, "recipientCount" integer not null, "sentCount" integer not null, "failedCount" integer not null);
