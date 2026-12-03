import { afterEach, describe, expect, test } from "bun:test"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import type { ProjectionRun, Read } from "../../lib/contract"
import { demoRun, renderSpan, requestOf, resetReads, setEntry } from "./cashflow-read.test-support"

afterEach(() => {
	resetReads()
	setTestUrl("http://127.0.0.1/")
})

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
			message: "The Dashboard could not reach openretire. Try again.",
			retry: true,
		})
		const body = renderSpan(demoRun("base"), "month", "2030-06")
		expect(body).toContain('role="alert"')
		expect(body).toContain("The Dashboard could not reach openretire. Try again.")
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

	test("the Demo's missing months are a quiet note with a Year link, not an alert", () => {
		setTestUrl("http://127.0.0.1/cash-flow/?demo=1&at=2027-03")
		setEntry(requestOf(2027), { status: "notInDemo" })
		const body = renderSpan(demoRun("base"), "month", "2027-03")
		expect(body).toContain("The demo has months up to Dec 2026. Your own plan shows every month.")
		expect(body).toContain("See 2027 as a year →")
		expect(body).toContain('href="/cash-flow/?span=year&amp;demo=1&amp;at=2027-03"')
		expect(body).toContain("bg-muted/40")
		expect(body).not.toContain('role="alert"')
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
