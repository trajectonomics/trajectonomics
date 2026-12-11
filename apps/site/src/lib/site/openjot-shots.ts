import type { Language } from "../language/language"

/** One screenshot of the OpenJot app on the page: its file and the size it ships at. */
export interface OpenJotShot {
	/** The screenshot's name without its Language: `bankslips` for `bankslips-en.webp`. */
	readonly name: string
	/** The screenshot's path, from the Site's assets root. */
	readonly src: string
	/** The file's pixel width, so the picture reserves the box before the image loads. */
	readonly width: number
	/** The file's pixel height. */
	readonly height: number
}

function shot(screen: string, language: Language, width: number, height: number): OpenJotShot {
	return Object.freeze({ name: screen, src: `/openjot/${screen}-${language}.webp`, width, height })
}

/**
 * The walkthrough's three screenshots, in step order (ADR 0053, as amended 2026-12-11): the Info screen
 * from its scan buttons to the Bank Slips row, today's records whole, and the summary total with its
 * whole treemap and first category rows. `scripts/openjot-shots.ts` cuts each band from the Demo build
 * on a border of the app's own UI, one file per Language; the sizes here are the files' pixel sizes.
 */
export function openJotHowShots(language: Language): readonly OpenJotShot[] {
	return Object.freeze([
		shot("scan", language, 824, language === "th" ? 1079 : 1089),
		shot("records", language, 806, 465),
		shot("summary", language, 824, 973),
	])
}

/**
 * The gallery's six whole screens, in strip order (ADR 0053, as amended 2026-12-12): the wallet, who
 * owes whom, the summary by tag and compared, and the record sheet by hand and edited. None repeats a
 * walkthrough or feature-card screen, so every picture on the page is a different screen.
 */
export function openJotGalleryShots(language: Language): readonly OpenJotShot[] {
	return Object.freeze([
		shot("wallet", language, 824, 1830),
		shot("debts", language, 824, 1830),
		shot("bytag", language, 824, 1830),
		shot("compare", language, 824, 1830),
		shot("addrecord", language, 824, 1830),
		shot("record", language, 824, 1830),
	])
}

/**
 * The screenshot a capability card carries, if it carries one, by the card's index: the three wide
 * cards carry one each — the Bank Slips screen on the first, the total-budget card whole on the
 * fourth, and the App lock rows on the last (ADR 0053, as amended 2026-12-12) — as the home's wide
 * cards show the desktop app (ADR 0023). Every other card carries none, so the grid stays quiet
 * between its three pictures and no screen is shown twice.
 */
export function openJotCapabilityShot(index: number, language: Language): OpenJotShot | undefined {
	if (index === 0) return shot("bankslips", language, 824, 730)
	if (index === 3) return shot("budget", language, 824, 758)
	if (index === 11) return shot("applock", language, 824, language === "th" ? 690 : 750)
	return undefined
}
