// Run with: node --test site/testers.test.js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { handle } from "./release.js";
import {
	handleTesters,
	INSERT_TESTER_SQL,
	MAX_BODY_BYTES,
	normalizeEmail,
	TESTERS_ERROR,
	TESTERS_THANKS,
} from "./testers.js";

const ENDPOINT = "https://trajectonomics.com/openjot/api/testers";
const FIXED = Date.parse("2026-11-29T12:34:56.000Z");
const STAMP = "2026-11-29T12:34:56.000Z";
const FORM = { "content-type": "application/x-www-form-urlencoded" };

function post(body, headers = {}) {
	return new Request(ENDPOINT, { method: "POST", headers: { ...FORM, ...headers }, body });
}

/** A small in-memory stand-in for D1's prepare/bind/run/first chain. */
function fakeD1(initial = [], options = {}) {
	const rows = [...initial];
	const calls = [];
	const firstCalls = [];
	const db = {
		prepare(sql) {
			let bound = [];
			return {
				bind(...values) {
					bound = values;
					return this;
				},
				async run() {
					calls.push({ sql, bound: [...bound] });
					if (options.fail) throw new Error(`D1 unavailable, email: ${bound[0]}`);
					const [email, language, createdAt] = bound;
					const changed =
						!rows.some((row) => row.email === email) && rows.length < 500;
					if (changed) rows.push({ email, language, created_at: createdAt });
					return options.metaOnly ? { meta: { changes: changed ? 1 : 0 } } : { changes: changed ? 1 : 0 };
				},
				async first() {
					const [email] = bound;
					firstCalls.push({ sql, bound: [...bound] });
					return rows.find((row) => row.email === email) ?? null;
				},
			};
		},
	};
	return { db, rows, calls, firstCalls };
}

async function redirects(res, location) {
	assert.equal(res.status, 303);
	assert.equal(res.headers.get("location"), location);
	assert.equal(res.headers.get("cache-control"), "no-store");
}

test("emails are trimmed, lowercased and checked before they reach D1", () => {
	assert.equal(normalizeEmail("  Person.Name@Example.COM "), "person.name@example.com");
	assert.equal(normalizeEmail("a+b@example.co.uk"), "a+b@example.co.uk");
	for (const bad of [
		"=cmd@example.com",
		"+cmd@example.com",
		"-cmd@example.com",
		"@example.com",
		"cmd@localhost",
		"cmd@@example.com",
		"cmd example@example.com",
		'cmd"q@example.com',
		"cmd<q@example.com",
		"cmd,q@example.com",
		"cmd;q@example.com",
		"cmd:q@example.com",
		"cmd(q@example.com",
		"cmd[q@example.com",
		"cmd\\q@example.com",
		".cmd@example.com",
		"cmd@example.com,other@example.com",
		`${"a".repeat(250)}@example.com`,
		null,
	]) {
		assert.equal(normalizeEmail(bad), null, String(bad));
	}
});

test("a valid POST stores only the email, the language and the time", async () => {
	const { db, rows, calls } = fakeD1();
	const res = await handleTesters(
		post("email=%20Person%40Example.com&lang=th&lang=en"),
		{ TESTERS_DB: db },
		{ now: () => FIXED },
	);
	await redirects(res, TESTERS_THANKS);
	assert.deepEqual(rows, [{ email: "person@example.com", language: "th", created_at: STAMP }]);
	assert.equal(calls.length, 1);
	assert.equal(calls[0].sql, INSERT_TESTER_SQL);
	assert.deepEqual(calls[0].bound, ["person@example.com", "th", STAMP]);
});

test("an unknown language is stored as English", async () => {
	const { db, rows } = fakeD1();
	await handleTesters(post("email=a%40example.com&lang=fr"), { TESTERS_DB: db }, { now: () => FIXED });
	assert.deepEqual(rows, [{ email: "a@example.com", language: "en", created_at: STAMP }]);
});

test("a D1 result that reports changes in meta is still a success", async () => {
	const { db, rows } = fakeD1([], { metaOnly: true });
	await redirects(
		await handleTesters(post("email=a%40example.com"), { TESTERS_DB: db }, { now: () => FIXED }),
		TESTERS_THANKS,
	);
	assert.equal(rows.length, 1);
});

test("a repeat sign-up looks exactly like a first one", async () => {
	const { db, rows, firstCalls } = fakeD1([
		{ email: "a@example.com", language: "en", created_at: "2026-11-20T00:00:00.000Z" },
	]);
	const res = await handleTesters(post("email=A%40Example.com&lang=th"), { TESTERS_DB: db });
	await redirects(res, TESTERS_THANKS);
	assert.equal(rows.length, 1);
	assert.equal(firstCalls.length, 1);
	assert.match(firstCalls[0].sql, /^SELECT email FROM testers WHERE email/);
	assert.deepEqual(firstCalls[0].bound, ["a@example.com"]);
	assert.deepEqual(rows[0], {
		email: "a@example.com",
		language: "en",
		created_at: "2026-11-20T00:00:00.000Z",
	});
});

test("the honeypot gives the success answer and writes nothing", async () => {
	const { db, rows, calls } = fakeD1();
	await redirects(
		await handleTesters(post("email=bot%40example.com&oj_hp_7=spam"), { TESTERS_DB: db }),
		TESTERS_THANKS,
	);
	assert.deepEqual(rows, []);
	assert.deepEqual(calls, []);
});

test("invalid emails redirect to the error and never touch D1", async () => {
	for (const email of [
		"=cmd@example.com",
		"+cmd@example.com",
		"-cmd@example.com",
		"@example.com",
		"cmd@localhost",
		"cmd@@example.com",
		"cmd example@example.com",
		"cmd,q@example.com",
		"cmd:q@example.com",
		`${"a".repeat(250)}@example.com`,
		"",
	]) {
		const { db, rows, calls } = fakeD1();
		await redirects(
			await handleTesters(post(`email=${encodeURIComponent(email)}`), { TESTERS_DB: db }),
			TESTERS_ERROR,
		);
		assert.deepEqual(rows, [], email);
		assert.deepEqual(calls, [], email);
	}
});

test("only POST is allowed, with Allow: POST", async () => {
	for (const method of ["GET", "HEAD", "PUT", "DELETE"]) {
		const res = await handleTesters(new Request(ENDPOINT, { method }), { TESTERS_DB: fakeD1().db });
		assert.equal(res.status, 405, method);
		assert.equal(res.headers.get("allow"), "POST", method);
	}
});

test("a foreign Origin is refused before anything is read or stored", async () => {
	const { db, rows, calls } = fakeD1();
	const res = await handleTesters(
		post("email=a%40example.com", { origin: "https://evil.example" }),
		{ TESTERS_DB: db },
	);
	assert.equal(res.status, 403);
	assert.deepEqual(rows, []);
	assert.deepEqual(calls, []);
});

test("Origin: null passes only when the browser says the post is same-origin", async () => {
	for (const [site, target, stored] of [
		["same-origin", TESTERS_THANKS, 1],
		["cross-site", TESTERS_ERROR, 0],
		[null, TESTERS_ERROR, 0],
	]) {
		const { db, rows } = fakeD1();
		const headers = { origin: "null", ...(site === null ? {} : { "sec-fetch-site": site }) };
		await redirects(await handleTesters(post("email=a%40example.com", headers), { TESTERS_DB: db }), target);
		assert.equal(rows.length, stored, String(site));
	}
});

test("the page's own Origin is allowed", async () => {
	const { db, rows } = fakeD1();
	await redirects(
		await handleTesters(
			post("email=a%40example.com", { origin: "https://trajectonomics.com" }),
			{ TESTERS_DB: db },
			{ now: () => FIXED },
		),
		TESTERS_THANKS,
	);
	assert.equal(rows.length, 1);
});

test("a body over the limit is refused even when Content-Length lies", async () => {
	for (const headers of [{}, { "content-length": "1" }]) {
		const { db, rows, calls } = fakeD1();
		const body = `email=${"a".repeat(MAX_BODY_BYTES)}%40example.com`;
		await redirects(await handleTesters(post(body, headers), { TESTERS_DB: db }), TESTERS_ERROR);
		assert.deepEqual(rows, []);
		assert.deepEqual(calls, []);
	}
});

test("a body at the limit is accepted", async () => {
	const { db, rows } = fakeD1();
	const start = "email=a@example.com&padding=";
	const body = `${start}${"x".repeat(MAX_BODY_BYTES - start.length)}`;
	assert.equal(new TextEncoder().encode(body).length, MAX_BODY_BYTES);
	await redirects(
		await handleTesters(post(body), { TESTERS_DB: db }, { now: () => FIXED }),
		TESTERS_THANKS,
	);
	assert.equal(rows.length, 1);
});

test("a wrong content type redirects to the error", async () => {
	const { db, rows, calls } = fakeD1();
	const request = new Request(ENDPOINT, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: '{"email":"a@example.com"}',
	});
	await redirects(await handleTesters(request, { TESTERS_DB: db }), TESTERS_ERROR);
	assert.deepEqual(rows, []);
	assert.deepEqual(calls, []);
});

test("a full table redirects to the error", async () => {
	const rows = Array.from({ length: 500 }, (_, i) => ({
		email: `p${i}@example.com`,
		language: "en",
		created_at: STAMP,
	}));
	const { db, firstCalls } = fakeD1(rows);
	await redirects(
		await handleTesters(post("email=new%40example.com"), { TESTERS_DB: db }),
		TESTERS_ERROR,
	);
	assert.equal(firstCalls.length, 1);
	assert.deepEqual(firstCalls[0].bound, ["new@example.com"]);
});

test("a missing binding or a failing database redirects to the error", async () => {
	await redirects(await handleTesters(post("email=a%40example.com"), {}), TESTERS_ERROR);
	const { db } = fakeD1([], { fail: true });
	await redirects(
		await handleTesters(post("email=secret%40example.com"), { TESTERS_DB: db }),
		TESTERS_ERROR,
	);
});

test("the email and the database error are never logged", async () => {
	const lines = [];
	const original = { log: console.log, info: console.info, warn: console.warn, error: console.error };
	for (const name of Object.keys(original)) console[name] = (...parts) => lines.push(parts.join(" "));
	try {
		const ok = fakeD1();
		const bad = fakeD1([], { fail: true });
		await handleTesters(post("email=secret%40example.com"), { TESTERS_DB: ok.db });
		await handleTesters(post("email=secret%40example.com"), { TESTERS_DB: bad.db });
	} finally {
		for (const [name, fn] of Object.entries(original)) console[name] = fn;
	}
	assert.equal(lines.join("\n").includes("secret@example.com"), false);
	assert.equal(lines.length, 0);
});

test("release.js routes the endpoint on the apex host without changing other routes", async () => {
	const env = {
		ASSETS: { fetch: async () => new Response("asset") },
		TESTERS_DB: fakeD1().db,
	};
	const res = await handle(
		post("email=routed%40example.com"),
		env,
		null,
		{ now: () => FIXED },
	);
	await redirects(res, TESTERS_THANKS);
	const get = await handle(new Request(ENDPOINT), env, null, {});
	assert.equal(get.status, 405);
	const old = await handle(
		new Request("https://moojot.trajectonomics.com/openjot/api/testers", {
			method: "POST",
			headers: FORM,
			body: "email=a%40example.com",
		}),
		env,
		null,
		{},
	);
	assert.equal(old.status, 405);
	const asset = await handle(new Request("https://trajectonomics.com/blog/"), env, null, {});
	assert.equal(await asset.text(), "asset");
});

let sqlite = null;
try {
	sqlite = await import("node:sqlite");
} catch {
	// Without node:sqlite the SQL is proved with
	// bunx wrangler d1 migrations apply openjot-testers --local, then a local execute.
}

test("the migration and the exact insert work on real SQLite", { skip: sqlite === null }, () => {
	const { DatabaseSync } = sqlite;
	const db = new DatabaseSync(":memory:");
	try {
		db.exec(readFileSync(new URL("./migrations/0001_testers.sql", import.meta.url), "utf8"));
		const insert = db.prepare(INSERT_TESTER_SQL);
		assert.equal(insert.run("a@example.com", "en", STAMP).changes, 1);
		assert.equal(insert.run("a@example.com", "th", STAMP).changes, 0);
		const stored = db
			.prepare("SELECT email, language, created_at FROM testers")
			.all()
			.map((row) => ({ ...row }));
		assert.deepEqual(stored, [{ email: "a@example.com", language: "en", created_at: STAMP }]);
		for (let i = 1; i < 500; i++) insert.run(`p${i}@example.com`, "en", STAMP);
		assert.equal(db.prepare("SELECT count(*) AS n FROM testers").get().n, 500);
		assert.equal(insert.run("over@example.com", "en", STAMP).changes, 0);
	} finally {
		db.close();
	}
});
