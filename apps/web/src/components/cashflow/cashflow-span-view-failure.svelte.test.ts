import { afterEach, describe, expect, test } from "bun:test"
import type { ProjectionRun, Read } from "../../lib/contract"
import { demoRun, renderSpan, requestOf, resetReads, setEntry } from "./cashflow-read.test-support"

afterEach(resetReads)

const REFUSAL =
	"The demo holds the months of the first year only. Open your own plan to read another year."
const failedRead: Read<ProjectionRun> = {
	argv: [],
	ok: false,
	error: {
		code: "no_projection",
		exitCode: 1,
		message: "The Snapshot holds no projection for base.",
	},
}

describe("a Cash flow month read that fails", () => {
	test("a retryable failure is an alert with a Try again button and a focus ring", () => {
		setEntry(requestOf(), {
			status: "failed",
			message: "The Dashboard could not reach traj. Try again.",
			retry: true,
		})
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain('role="alert"')
		expect(body).toContain("The Dashboard could not reach traj. Try again.")
		expect(body).toContain("data-breakdown-retry")
		expect(body).toContain("Try again")
		expect(body).toContain(
			"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
		)
		// The wrapper that takes focus after Try again shows the same ring, and nothing hides it.
		expect(body).toMatch(
			/data-cashflow-read="" tabindex="-1" class="[^"]*focus-visible:outline-ring/,
		)
		expect(body).not.toContain("outline-none")
	})

	test("the demo's refusal has no Try again button", () => {
		setEntry(requestOf(), { status: "failed", message: REFUSAL, retry: false })
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain(REFUSAL)
		expect(body).not.toContain("data-breakdown-retry")
		expect(body).not.toContain("Try again")
	})

	test("a Read the server refused is shown by ReadView, named for the plan", () => {
		setEntry(requestOf(), { status: "done", read: failedRead })
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain("Cash flow of base could not be read")
		expect(body).toContain("The Snapshot holds no projection for base.")
		expect(body).not.toContain("data-month-strip")
	})
})
