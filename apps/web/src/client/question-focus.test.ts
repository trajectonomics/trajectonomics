import { afterEach, describe, expect, test } from "bun:test"
import { focusIfLost } from "./question-focus"

// These moves touch the document only, so a fake document can record where focus went.
const SAVED_DOCUMENT = Object.getOwnPropertyDescriptor(globalThis, "document")

/** A fake document whose active element is `active`: the body itself stands for focus lost to the page. */
function fakeDocument(active: unknown): void {
	const body = { id: "body" }
	Object.defineProperty(globalThis, "document", {
		value: { activeElement: active === "body" ? body : active, body },
		configurable: true,
		writable: true,
	})
}

afterEach(() => {
	if (SAVED_DOCUMENT === undefined) Reflect.deleteProperty(globalThis, "document")
	else Object.defineProperty(globalThis, "document", SAVED_DOCUMENT)
})

describe("focusIfLost", () => {
	test("focuses the control when focus has fallen to the body", () => {
		fakeDocument("body")
		const focused: string[] = []
		focusIfLost({ focus: () => focused.push("sentence") } as unknown as HTMLElement)
		expect(focused).toEqual(["sentence"])
	})

	test("focuses the control when no element holds focus", () => {
		fakeDocument(null)
		const focused: string[] = []
		focusIfLost({ focus: () => focused.push("sentence") } as unknown as HTMLElement)
		expect(focused).toEqual(["sentence"])
	})

	test("leaves focus where it already sits, such as a control a Stay returned it to", () => {
		fakeDocument({ id: "opener" })
		const focused: string[] = []
		focusIfLost({ focus: () => focused.push("sentence") } as unknown as HTMLElement)
		expect(focused).toEqual([])
	})
})
