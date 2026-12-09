/**
 * The schema, one step per `PRAGMA user_version`. A step runs once, in its own transaction, and the
 * database only moves forward. Byte fields are BLOBs; a log entry, a state and a bundle are JSON text.
 */
export const MIGRATIONS: readonly string[] = [
	`
CREATE TABLE spaces (
	space_id TEXT PRIMARY KEY,
	generation TEXT NOT NULL,
	seq INTEGER NOT NULL,
	bytes INTEGER NOT NULL,
	state TEXT NOT NULL,
	created_at INTEGER NOT NULL
);
CREATE TABLE tombstones (
	space_id TEXT PRIMARY KEY REFERENCES spaces (space_id),
	kind TEXT NOT NULL,
	at INTEGER NOT NULL,
	notice TEXT
);
CREATE TABLE log (
	space_id TEXT NOT NULL REFERENCES spaces (space_id),
	n INTEGER NOT NULL,
	hash TEXT NOT NULL,
	entry TEXT NOT NULL,
	PRIMARY KEY (space_id, n),
	UNIQUE (space_id, hash)
);
CREATE TABLE envelopes (
	space_id TEXT NOT NULL REFERENCES spaces (space_id),
	n INTEGER NOT NULL,
	recipient TEXT NOT NULL,
	epoch INTEGER NOT NULL,
	sealed BLOB NOT NULL,
	PRIMARY KEY (space_id, n, recipient, epoch)
);
CREATE INDEX envelopes_by_recipient ON envelopes (space_id, recipient, n);
CREATE TABLE changes (
	space_id TEXT NOT NULL REFERENCES spaces (space_id),
	blind_id TEXT NOT NULL,
	seq INTEGER NOT NULL,
	epoch INTEGER NOT NULL,
	author TEXT NOT NULL,
	log_head TEXT NOT NULL,
	ciphertext BLOB NOT NULL,
	signature BLOB NOT NULL,
	cause TEXT,
	received_at INTEGER NOT NULL,
	PRIMARY KEY (space_id, blind_id)
);
CREATE INDEX changes_by_seq ON changes (space_id, seq);
CREATE TABLE history (
	history_id INTEGER PRIMARY KEY AUTOINCREMENT,
	space_id TEXT NOT NULL REFERENCES spaces (space_id),
	blind_id TEXT NOT NULL,
	seq INTEGER NOT NULL,
	epoch INTEGER NOT NULL,
	author TEXT NOT NULL,
	log_head TEXT NOT NULL,
	ciphertext BLOB NOT NULL,
	signature BLOB NOT NULL,
	cause TEXT,
	received_at INTEGER NOT NULL,
	replaced_at INTEGER NOT NULL
);
CREATE INDEX history_by_replaced ON history (space_id, replaced_at);
CREATE INDEX history_by_id ON history (space_id, history_id);
CREATE TABLE rate (
	space_id TEXT NOT NULL REFERENCES spaces (space_id),
	author TEXT NOT NULL,
	minute INTEGER NOT NULL,
	count INTEGER NOT NULL,
	PRIMARY KEY (space_id, author, minute)
);
CREATE TABLE accounts (
	account_id TEXT PRIMARY KEY,
	generation TEXT,
	bundle TEXT,
	keys_held INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE memberships (
	account_id TEXT NOT NULL,
	space_id TEXT NOT NULL,
	role TEXT NOT NULL,
	PRIMARY KEY (account_id, space_id)
);
CREATE TABLE meta (
	key TEXT PRIMARY KEY,
	value INTEGER NOT NULL
);
INSERT INTO meta (key, value) VALUES ('writes', 0);
`,
	`
CREATE TABLE invites (
	space_id TEXT NOT NULL REFERENCES spaces (space_id),
	invite_id TEXT NOT NULL,
	role TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	created_by TEXT NOT NULL,
	request TEXT,
	request_account TEXT,
	received_at INTEGER,
	PRIMARY KEY (space_id, invite_id)
);
`,
]
