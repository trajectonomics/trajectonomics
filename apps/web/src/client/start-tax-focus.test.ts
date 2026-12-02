import { afterEach, describe, expect, test } from "bun:test"
import { focusTaxChange, focusTaxField } from "./start-tax-focus"

// These moves touch the document only after Svelte's tick, so a fake document can record where focus went.
const SAVED_DOCUMENT = Object.getOwnPropertyDescriptor(globalThis, "document")

/** A fake document whose only field is `id`, which records that it was focused. */
function fakeDocument(id: string, focused: string[]): void {
	Object.defineProperty(globalThis, "document", {
		value: {
			getElementById: (wanted: string) =>
				wanted === id ? { focus: () => focused.push(wanted) } : null,
		},
		configurable: true,
		writable: true,
	})
}

afterEach(() => {
	if (SAVED_DOCUMENT === undefined) Reflect.deleteProperty(globalThis, "document")
	else Object.defineProperty(globalThis, "document", SAVED_DOCUMENT)
})

describe("step Tax's focus moves", () => {
	test("focuses the first field a local problem names", async () => {
		const focused: string[] = []
		fakeDocument("tax-ss-me", focused)
		await focusTaxField("tax-ss-me")
		expect(focused).toEqual(["tax-ss-me"])
	})

	test("returns focus to the Change control once the kind list has closed", async () => {
		const focused: string[] = []
		fakeDocument("tax-change-partner-in-1", focused)
		await focusTaxChange("partner", "in-1")
		expect(focused).toEqual(["tax-change-partner-in-1"])
	})
})
