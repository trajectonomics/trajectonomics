import type { Language } from "../language/language"

/** One screenshot of the OpenJot app on the page: its file and the size it ships at. */
export interface OpenJotShot {
	/** The screenshot's path, from the Site's assets root. */
	readonly src: string
	/** The file's pixel width, so the picture reserves the box before the image loads. */
	readonly width: number
	/** The file's pixel height. */
	readonly height: number
}

/** Every screenshot is the Demo phone at 412 × 915, doubled: the size `scripts/openjot-shots.ts` writes. */
const WIDTH = 824,
	HEIGHT = 1830

function shot(screen: string, language: Language): OpenJotShot {
	return Object.freeze({ src: `/openjot/${screen}-${language}.webp`, width: WIDTH, height: HEIGHT })
}

/**
 * The walkthrough's three screenshots, in step order (ADR 0053, as amended 2026-12-11): the Info screen
 * with its scan buttons, the home records, and the summary. `scripts/openjot-shots.ts` makes them from
 * the hosted Demo, one file per Language, and the alt text is in the Dictionary.
 */
export function openJotHowShots(language: Language): readonly OpenJotShot[] {
	return Object.freeze([
		shot("scan", language),
		shot("records", language),
		shot("summary", language),
	])
}

/**
 * The screenshot a capability card carries, if it carries one, by the card's index: the first card (reading
 * slips) shows the scan buttons and the fourth (budgets) the budget rings, as the home's wide cards show
 * the desktop app (ADR 0023). The other cards carry none, so the grid stays quiet.
 */
export function openJotCapabilityShot(index: number, language: Language): OpenJotShot | undefined {
	if (index === 0) return shot("scan", language)
	if (index === 3) return shot("budget", language)
	return undefined
}
