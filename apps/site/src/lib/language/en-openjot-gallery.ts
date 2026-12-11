import type { OpenJotGalleryWords } from "./openjot-dictionary"

/**
 * The English words of the OpenJot page's screen gallery: six more screens whole, in a strip
 * after the walkthrough — the wallet, debts, the By Tag and Compare summaries, and the record
 * sheet by hand and edited (ADR 0053, as amended 2026-12-12). Each sentence states only what
 * its picture shows; the shots carry sample data, as the walkthrough's note says.
 */
export const ENGLISH_OPENJOT_GALLERY: OpenJotGalleryWords = Object.freeze({
	galleryEyebrow: "In the app",
	galleryHeading: "Six more screens",
	galleryLede: "The rest of the app, in six screens.",
	galleryTitles: Object.freeze([
		"Wallet",
		"Who owes whom",
		"By tag",
		"Compare",
		"Add by hand",
		"Out of budget",
	] as const),
	galleryCopies: Object.freeze([
		"Bank accounts, e-wallets and your bitcoin and funds, in one list.",
		"Owed to you at the top; mark it paid when it lands.",
		"The same month, summed by #trip and #bigspending.",
		"Six months of spending bars, this month in orange.",
		"No slip? Amount, category and tags by hand, sums included.",
		"A record marked out of budget, with who pays it back.",
	] as const),
	galleryShotAlts: Object.freeze([
		"The Wallet screen: total assets, then Bitkub bitcoin, Kasikornbank accounts, a Finnomena fund, Siam Commercial Bank and Cash",
		"The Debts screen: owed to you 1,700 baht, with Office and Ann listed, each with a Mark all paid button",
		"The Summary screen on the By Tag tab: the month's treemap and its tags below, #trip and #bigspending, with amounts",
		"The Summary screen on the Compare tab: average spending and six monthly bars from July to December, December in orange",
		"The new-record sheet: the Spending tab, an amount field, a category picker, tag chips and a number pad with plus, times and equals keys",
		"A spending record being edited: 640 baht, Entertainment category, tags, Siam Commercial Bank, marked Not in budget, with Someone pays this back",
	] as const),
})
