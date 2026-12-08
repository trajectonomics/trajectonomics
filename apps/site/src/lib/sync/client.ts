import type { Language } from "../language/language"
import { syncPageUpdate } from "./waitlist"

/**
 * Apply the price test and the waitlist links to the page a visitor opened. The static HTML is the
 * ฿99 variant with the ฿99 reference id; this reads the address, writes the Thai amounts the address
 * selected, and rewrites the Sync, Family and Founding Member buttons, with every `utm_*` parameter
 * copied across. With no script the page still works at ฿99, and the English page only ever gains attribution.
 */
export function startSyncPage(win: Window = window, doc: Document = document): void {
	const language: Language = doc.documentElement.lang === "th" ? "th" : "en"
	const update = syncPageUpdate(language, win.location.search)
	if (update.prices !== null) {
		const monthly = doc.querySelector("[data-sync-monthly]")
		const yearly = doc.querySelector("[data-sync-yearly]")
		if (monthly !== null) monthly.textContent = update.prices.monthly
		if (yearly !== null) yearly.textContent = update.prices.yearly
	}
	for (const link of doc.querySelectorAll("[data-sync-waitlist]")) {
		link.setAttribute("href", update.href)
	}
	for (const link of doc.querySelectorAll("[data-sync-founder-waitlist]")) {
		link.setAttribute("href", update.founderHref)
	}
	for (const link of doc.querySelectorAll("[data-sync-family-waitlist]")) {
		link.setAttribute("href", update.familyHref)
	}
}
