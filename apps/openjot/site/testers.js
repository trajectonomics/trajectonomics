// Tester sign-ups for OpenJot's Google Play closed test, POSTed from the Site's OpenJot page
// to /openjot/api/testers. Routed from handle() in release.js (which stays the router).
//
// The form is plain HTML: the browser posts urlencoded fields to this Worker, which writes the
// email, the page language and the time to D1 (binding TESTERS_DB, database openjot-testers) and
// redirects back to a CSS :target message on the landing page. No script, no PostHog event, no
// cookie, no IP address and no user agent: only the three columns below are stored. The email is
// never written to a log, including in a database error.

/** The path the Worker owns, on the apex host only. */
export const TESTERS_PATH = "/openjot/api/testers";
/** Where a finished form lands: a CSS :target message, never a JSON body. */
export const TESTERS_THANKS = "/openjot/#tester-thanks";
export const TESTERS_ERROR = "/openjot/#tester-error";
/** Refuse a body larger than this, measured on the text actually received, not Content-Length. */
export const MAX_BODY_BYTES = 2048;
/** The hidden field only a bot fills. */
export const HONEYPOT_FIELD = "oj_hp_7";
/** The closed test needs a couple of dozen people; the table is capped at this many rows. */
export const TESTER_CAP = 500;

/** The one insert, with the row cap inside the statement so two concurrent posts cannot pass it. */
export const INSERT_TESTER_SQL =
	"INSERT INTO testers (email, language, created_at) SELECT ?1, ?2, ?3 WHERE (SELECT count(*) FROM testers) < " +
	TESTER_CAP +
	" ON CONFLICT(email) DO NOTHING";

const LOCAL_FORBIDDEN = /[\s"'<>,;:()\[\]\\]/;
const DOMAIN_LABEL = /^[a-z0-9-]+$/;

/** A trimmed, lowercase email, or null when it is not one we accept. */
export function normalizeEmail(raw) {
	if (typeof raw !== "string") return null;
	const email = raw.trim().toLowerCase();
	if (email.length === 0 || email.length > 254) return null;
	const parts = email.split("@");
	if (parts.length !== 2) return null;
	const local = parts[0];
	const domain = parts[1];
	// Starting with =, +, - or @ would turn the email into a formula in the owner's CSV export.
	if (!/^[a-z0-9]/.test(local) || LOCAL_FORBIDDEN.test(local)) return null;
	const labels = domain.split(".");
	if (labels.length < 2) return null;
	if (!labels.every((label) => label.length > 0 && DOMAIN_LABEL.test(label))) return null;
	return email;
}

function redirect(location) {
	return new Response(null, {
		status: 303,
		headers: { location, "cache-control": "no-store" },
	});
}

const accepted = () => redirect(TESTERS_THANKS);
const rejected = () => redirect(TESTERS_ERROR);

/** Handle one POST. `deps.now` fixes the clock in tests; nothing else uses the outside world. */
export async function handleTesters(request, env, deps = {}) {
	const url = new URL(request.url);
	if (request.method.toUpperCase() !== "POST") {
		return new Response("method not allowed", { status: 405, headers: { allow: "POST" } });
	}

	// A form from another origin must not be able to sign people up through a visitor's browser.
	// A strict referrer policy makes a browser send "Origin: null" even from our own page, so that
	// value needs the browser's own Sec-Fetch-Site to say same-origin, and otherwise shows the form's
	// error instead of a bare refusal.
	const origin = request.headers.get("origin");
	if (origin === "null") {
		if (request.headers.get("sec-fetch-site") !== "same-origin") return rejected();
	} else if (origin !== null) {
		let sameOrigin = false;
		try {
			sameOrigin = new URL(origin).origin === url.origin;
		} catch {
			sameOrigin = false;
		}
		if (!sameOrigin) return new Response("forbidden", { status: 403 });
	}

	const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
	if (type !== "application/x-www-form-urlencoded") return rejected();

	let body;
	try {
		body = await request.text();
	} catch {
		return rejected();
	}
	if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) return rejected();

	const fields = new URLSearchParams(body);
	// A bot that fills every field gets the same answer as a person, but nothing is written.
	// The field's name means nothing, so that a browser's autofill never fills it for a real person.
	if ((fields.get(HONEYPOT_FIELD) ?? "").length > 0) return accepted();

	const email = normalizeEmail(fields.get("email"));
	if (email === null) return rejected();
	const language = fields.get("lang") === "th" ? "th" : "en";

	const db = env?.TESTERS_DB;
	if (!db) return rejected();

	const clock = deps.now ?? Date.now;
	const createdAt = new Date(clock()).toISOString();
	try {
		const run = await db.prepare(INSERT_TESTER_SQL).bind(email, language, createdAt).run();
		const changes = run?.changes ?? run?.meta?.changes ?? 0;
		if (changes > 0) return accepted();
		// No row changed: either this email is already there, or the table has reached its cap.
		const existing = await db
			.prepare("SELECT email FROM testers WHERE email = ?1")
			.bind(email)
			.first();
		return existing === null || existing === undefined ? rejected() : accepted();
	} catch {
		// Never log the error: a driver may quote the bound email in its message.
		return rejected();
	}
}
