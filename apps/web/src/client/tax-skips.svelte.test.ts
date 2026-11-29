import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { TAX_SKIPS_KEY } from "../lib/view/tax/skips"
import { taxSkips } from "./tax-skips.svelte"

const SAVED = Object.getOwnPropertyDescriptor(globalThis, "window")

type Listener = (event: { key: string | null }) => void
const heard = new Map<string, Listener>()

function stubStorage(store: Map<string, string> | null): void {
	heard.clear()
	const localStorage = {
		getItem: (key: string) => {
			if (store === null) throw new Error("blocked")
			return store.get(key) ?? null
		},
		setItem: (key: string, value: string) => {
			if (store === null) throw new Error("blocked")
			store.set(key, value)
		},
	}
	Object.defineProperty(globalThis, "window", {
		value: {
			localStorage,
			addEventListener: (type: string, listener: Listener) => heard.set(type, listener),
			removeEventListener: (type: string) => heard.delete(type),
		},
		configurable: true,
		writable: true,
	})
}

beforeEach(() => {
	taxSkips.keys = new Set()
})

afterAll(() => {
	if (SAVED === undefined) Reflect.deleteProperty(globalThis, "window")
	else Object.defineProperty(globalThis, "window", SAVED)
})

describe("the Tax skips on this page", () => {
	test("a skip is kept in memory and written to storage", () => {
		const store = new Map<string, string>()
		stubStorage(store)
		taxSkips.set("plan|fund:a", true)
		expect(taxSkips.keys).toEqual(new Set(["plan|fund:a"]))
		expect(store.get(TAX_SKIPS_KEY)).toBe('["plan|fund:a"]')
		taxSkips.set("plan|fund:a", false)
		expect(taxSkips.keys).toEqual(new Set())
		expect(store.get(TAX_SKIPS_KEY)).toBe("[]")
	})

	test("a refused read leaves the skips of this page alone", () => {
		stubStorage(null)
		taxSkips.keys = new Set(["plan|fund:a"])
		taxSkips.sync()
		expect(taxSkips.keys).toEqual(new Set(["plan|fund:a"]))
	})

	test("a refused write keeps the skip for this page only", () => {
		stubStorage(null)
		taxSkips.set("plan|fund:a", true)
		expect(taxSkips.keys).toEqual(new Set(["plan|fund:a"]))
	})
})
