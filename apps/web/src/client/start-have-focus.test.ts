import { afterEach, describe, expect, test } from "bun:test"
import {
	addHaveRowAndFocus,
	focusAddHave,
	focusHaveName,
	removeHaveRowAndFocus,
} from "./start-have-focus"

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

describe("step Have & owe's focus moves", () => {
	test("puts the caret in the new row's Name after an Add", async () => {
		const focused: string[] = []
		fakeDocument("have-2-name", focused)
		await focusHaveName("have-2")
		expect(focused).toEqual(["have-2-name"])
	})

	test("hands focus to the Add button after a Remove", async () => {
		const focused: string[] = []
		const button = { focus: () => focused.push("add") } as unknown as HTMLButtonElement
		await focusAddHave(button)
		expect(focused).toEqual(["add"])
	})

	test("a tile's Add adds the row and puts the caret in its Name", async () => {
		const focused: string[] = []
		fakeDocument("have-2-name", focused)
		const added: string[] = []
		await addHaveRowAndFocus("loan", (tile) => {
			added.push(tile)
			return "have-2"
		})
		expect(added).toEqual(["loan"])
		expect(focused).toEqual(["have-2-name"])
	})

	test("Remove removes the row and hands focus to the Add button", async () => {
		const focused: string[] = []
		const button = { focus: () => focused.push("add") } as unknown as HTMLButtonElement
		const removed: string[] = []
		await removeHaveRowAndFocus("have-2", (key) => removed.push(key), button)
		expect(removed).toEqual(["have-2"])
		expect(focused).toEqual(["add"])
	})
})
