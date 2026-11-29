-- The OpenJot closed-test sign-ups: one row per email, in the order people joined.
CREATE TABLE IF NOT EXISTS testers (
  email TEXT PRIMARY KEY,
  language TEXT NOT NULL,
  created_at TEXT NOT NULL
);
