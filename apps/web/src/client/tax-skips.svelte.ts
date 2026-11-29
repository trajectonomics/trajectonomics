/** The skips of the Tax checklist, kept in this browser ([ADR 0045](../../docs/adr/0045-tax-steps-and-their-skips-live-in-this-browser.md)). */
import { parseSkips, serializeSkips, TAX_SKIPS_KEY, withSkip } from "../lib/view/tax/skips"
import { readStoredResult, subscribeStorageKey, tryWriteStored } from "./browser"

/**
 * The steps a person skipped, shared by every Tax page of this visit. A refused read leaves the
 * skips of this page alone; a refused write keeps them here until the page is closed.
 */
class TaxSkips {
	keys = $state<ReadonlySet<string>>(new Set())

	constructor() {
		if (typeof window === "undefined") return
		this.sync()
		subscribeStorageKey(TAX_SKIPS_KEY, () => this.sync())
	}

	/** Reads the stored keys again when another tab changes them. */
	sync(): void {
		const stored = readStoredResult(TAX_SKIPS_KEY)
		if (!stored.ok) return
		this.keys = parseSkips(stored.value)
	}

	/** Skips or unskips one step for this page, and writes the list when the browser allows it. */
	set(key: string, skipped: boolean): void {
		this.keys = withSkip(this.keys, key, skipped)
		tryWriteStored(TAX_SKIPS_KEY, serializeSkips(this.keys))
	}
}

/** The one set of skips on the page. */
export const taxSkips = new TaxSkips()
