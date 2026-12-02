/** One screenshot of the desktop app on a wide Features card: its file and the size it ships at. */
export interface FeatureShot {
	/** The screenshot's path, from the Site's assets root. */
	readonly src: string
	/** The file's pixel width, so the card reserves the box before the image loads. */
	readonly width: number
	/** The file's pixel height. */
	readonly height: number
}

/**
 * The two screenshots on the Features section's wide cards, in the cards' order: the desktop app's FI
 * date view and its Tax view (ADR 0023's amendment). `scripts/feature-shots.ts` makes them from the
 * hosted Demo and the files are committed; the alt text is in the Dictionary, one Language at a time.
 */
export const FEATURE_SHOTS: readonly FeatureShot[] = Object.freeze([
	Object.freeze({ src: "/features/fi.webp", width: 1040, height: 1068 }),
	Object.freeze({ src: "/features/tax.webp", width: 1040, height: 1096 }),
])
