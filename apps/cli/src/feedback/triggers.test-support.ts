import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { makeTempDir } from "../temp-dir"
import { type Captured, capture } from "../test-support"
import type { FeedbackRaised } from "./codes"
import { startStubIntake } from "./stub"

type Run = () => ReturnType<typeof capture>

/** A data directory inside a fresh temporary folder, never created by the caller. */
function home(): string {
	return join(makeTempDir("traj-feedback-trigger-"), "home")
}

/** The env every trigger starts from: its own data directory, no usage count, no real service. */
function env(extra: Record<string, string> = {}): Record<string, string> {
	return { TRAJ_HOME: home(), DO_NOT_TRACK: "1", ...extra }
}

/** The service that refuses with one status, so the envelope maps it. */
async function refused(status: number, body: unknown): Promise<Captured> {
	const stub = startStubIntake({ feedback: { status, body } })
	try {
		return await capture(
			["feedback", "send", "A note", "--json"],
			env({ TRAJ_INTAKE_URL: stub.url }),
		)
	} finally {
		stub.close()
	}
}

/** A receipts file that is valid JSON but not the shape this CLI writes. */
function corrupt(): ReturnType<typeof capture> {
	const directory = home()
	mkdirSync(directory, { recursive: true })
	writeFileSync(join(directory, "intake-receipts.json"), '{"receipts":{}}')
	return capture(["feedback", "list", "--json"], {
		TRAJ_HOME: directory,
		TRAJ_INTAKE_URL: "http://127.0.0.1:1",
		DO_NOT_TRACK: "1",
	})
}

/** The service answers, but the data directory turns read-only before the receipt can be saved. */
async function unsaved(): Promise<Captured> {
	const directory = home()
	mkdirSync(directory, { recursive: true })
	const stub = startStubIntake({ beforeIssue: () => chmodSync(directory, 0o500) })
	try {
		return await capture(["feedback", "send", "A note", "--json"], {
			TRAJ_HOME: directory,
			TRAJ_INTAKE_URL: stub.url,
			DO_NOT_TRACK: "1",
		})
	} finally {
		chmodSync(directory, 0o700)
		stub.close()
	}
}

const send = (message: string, extra: Record<string, string> = {}) =>
	capture(["feedback", "send", message, "--json"], env(extra))

/** One real command line per feedback code (the contract test's triggers). */
export const feedbackTriggers: Record<FeedbackRaised, Run> = {
	feedback_empty: () => send(""),
	feedback_too_long: () => send("x".repeat(4001)),
	feedback_bad_email: () => captureBadEmail(),
	feedback_control_chars: () => send("a\u0000b"),
	intake_client_invalid: () => send("A note", { TRAJ_INTAKE_CLIENT: "nope" }),
	intake_url_invalid: () => send("A note", { TRAJ_INTAKE_URL: "http://example.com" }),
	intake_offline: () => send("A note", { TRAJ_INTAKE_URL: "http://127.0.0.1:1" }),
	intake_rate_limited: () => refused(429, { error: "rate_limited" }),
	intake_busy: () => refused(503, { error: "daily_cap" }),
	intake_rejected: () => refused(422, { error: "invalid_message" }),
	intake_failed: () => refused(500, { error: "internal" }),
	receipt_not_found: () =>
		capture(
			["feedback", "delete", "0000000000000000000001", "--json"],
			env({ TRAJ_INTAKE_URL: "http://127.0.0.1:1" }),
		),
	receipts_corrupt: corrupt,
	receipt_unsaved: unsaved,
}

function captureBadEmail(): ReturnType<typeof capture> {
	return capture(
		["feedback", "send", "A note", "--reply-email", "a@b", "--json"],
		env({ TRAJ_INTAKE_URL: "http://127.0.0.1:1" }),
	)
}
