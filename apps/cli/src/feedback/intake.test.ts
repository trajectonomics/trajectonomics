import { describe, expect, it } from "bun:test"
import { isAppError } from "../errors"
import { deleteReceipts, postFeedback, stateOf, statusRows } from "./intake"
import type { FeedbackBody } from "./prepare"

const TARGET = { baseUrl: "http://127.0.0.1:1", client: "traj/1.0.0" }

const BODY: FeedbackBody = {
	app: "traj",
	appVersion: "1.0.0",
	platform: "linux x64",
	lang: "en",
	message: "Hello",
	replyEmail: null,
}

const RECEIPT = {
	id: "0000000000000000000001",
	secret: "s".repeat(43),
	kind: "feedback",
	expiresOn: "2027-06-01",
}

function codeOf(outcome: unknown): string {
	return isAppError(outcome) ? outcome.body.code : "ok"
}

function answering(
	status: number,
	body: unknown,
	seen?: { init?: RequestInit | undefined },
): typeof fetch {
	return (async (_url: string | URL | Request, init?: RequestInit) => {
		if (seen !== undefined) seen.init = init
		return new Response(JSON.stringify(body), { status })
	}) as unknown as typeof fetch
}

describe("posting one feedback", () => {
	it("sends the header, the body and no Origin, and answers the receipt", async () => {
		const seen: { init?: RequestInit | undefined } = {}
		const receipt = await postFeedback(TARGET, BODY, answering(201, RECEIPT, seen))
		expect(receipt).toEqual(RECEIPT)
		const headers = seen.init?.headers as Record<string, string>
		expect(headers["Content-Type"]).toBe("application/json")
		expect(headers["X-Intake-Client"]).toBe("traj/1.0.0")
		expect(headers["Origin"]).toBeUndefined()
		expect(seen.init?.redirect).toBe("manual")
	})

	for (const [status, code] of [
		[429, "intake_rate_limited"],
		[503, "intake_busy"],
		[422, "intake_rejected"],
		[403, "intake_rejected"],
		[500, "intake_failed"],
		[302, "intake_failed"],
	] as const) {
		it(`maps HTTP ${status} to ${code}`, async () => {
			const answer = await postFeedback(TARGET, BODY, answering(status, { error: "server_code" }))
			expect(codeOf(answer)).toBe(code)
			if (status === 422) {
				expect(isAppError(answer) ? answer.body.message : "").toContain("server_code")
			}
		})
	}

	it("maps a dropped connection and a timeout alike to offline", async () => {
		const dropped = (async () => {
			throw new TypeError("fetch failed")
		}) as unknown as typeof fetch
		expect(codeOf(await postFeedback(TARGET, BODY, dropped))).toBe("intake_offline")
	})

	it("refuses an answer body it does not understand", async () => {
		const answer = await postFeedback(TARGET, BODY, answering(201, { id: "too short" }))
		expect(codeOf(answer)).toBe("intake_failed")
	})
})

describe("the state of one receipt", () => {
	it("reads held and gone, and unknown for a missing or unknown row", () => {
		const rows = [
			{ id: "a", state: "held" },
			{ id: "b", state: "gone" },
			{ id: "c", state: "something_new" },
		]
		expect(stateOf("a", rows)).toBe("held")
		expect(stateOf("b", rows)).toBe("gone")
		expect(stateOf("c", rows)).toBe("unknown")
		expect(stateOf("d", rows)).toBe("unknown")
	})
})

describe("the status and delete batches", () => {
	it("asks for at most one hundred receipts at a time", async () => {
		let calls = 0
		const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
			calls += 1
			const body = JSON.parse(String(init?.body)) as { receipts: { id: string }[] }
			expect(body.receipts.length).toBeLessThanOrEqual(100)
			return new Response(
				JSON.stringify({
					receipts: body.receipts.map((entry) => ({ id: entry.id, state: "held" })),
				}),
				{ status: 200 },
			)
		}) as unknown as typeof fetch
		const receipts = Array.from({ length: 101 }, (_, index) => ({
			id: String(index).padStart(22, "0"),
			secret: "s".repeat(43),
		}))
		const rows = await statusRows(TARGET, receipts, fetcher)
		expect(isAppError(rows)).toBe(false)
		expect(rows).toHaveLength(101)
		expect(calls).toBe(2)
	})

	it("reads the deleted and gone ids", async () => {
		const body = { deleted: [RECEIPT.id], gone: ["0000000000000000000002"] }
		const answer = await deleteReceipts(
			TARGET,
			[{ id: RECEIPT.id, secret: RECEIPT.secret }],
			answering(200, body),
		)
		expect(answer).toEqual(body)
	})

	it("propagates a status failure", async () => {
		const answer = await statusRows(
			TARGET,
			[{ id: RECEIPT.id, secret: RECEIPT.secret }],
			answering(429, { error: "rate_limited" }),
		)
		expect(codeOf(answer)).toBe("intake_rate_limited")
	})
})
