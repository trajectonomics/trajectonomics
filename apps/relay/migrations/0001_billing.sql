-- The hosted relay's billing (relay ADR 0002, decisions 8 and 9). Written by the Polar webhook and the daily
-- reconcile; read by every plan check. Times are epoch milliseconds.
CREATE TABLE subscriptions (
	id TEXT PRIMARY KEY,
	holder TEXT NOT NULL,
	plan TEXT NOT NULL,
	status TEXT NOT NULL,
	period_end INTEGER,
	modified_at INTEGER NOT NULL
);
CREATE INDEX subscriptions_holder ON subscriptions (holder);

-- A seat belongs to its holder, so a new subscription keeps the seats it already has.
CREATE TABLE seats (
	holder TEXT NOT NULL,
	account_id TEXT NOT NULL,
	added_at INTEGER NOT NULL,
	PRIMARY KEY (holder, account_id)
);
CREATE INDEX seats_account ON seats (account_id);

-- Every account that has ever been covered by a plan. A known account with no lapse row stays covered.
CREATE TABLE known (
	account_id TEXT PRIMARY KEY,
	at INTEGER NOT NULL
);

-- An account whose plan lapsed, from the moment it lapsed. The two email times are for the notice sent to it.
CREATE TABLE lapses (
	account_id TEXT PRIMARY KEY,
	lapsed_at INTEGER NOT NULL,
	email_day0_at INTEGER,
	email_day23_at INTEGER
);

-- The last reconcile that finished (key `last`), by UTC day.
CREATE TABLE reconciles (
	key TEXT PRIMARY KEY,
	day TEXT NOT NULL,
	at INTEGER NOT NULL
);
