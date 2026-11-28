import {
	CAPTION_FIRST_BASELINE,
	CAPTION_LINE_CHARS,
	CAPTION_LINE_HEIGHT,
	CAPTION_SIZE,
} from "./chart-layout"
import { MARGIN } from "./layout"
import { statementText } from "./share-text"
import { statementLines } from "./statement"

/**
 * The home card's caption, one statement-face run per line: the category line split at
 * `CAPTION_LINE_CHARS`, each line left-aligned at the margin on its own caption baseline.
 */
export function captionMarkup(caption: string, colour: string): readonly string[] {
	return statementLines(caption, CAPTION_LINE_CHARS).map((line, index) =>
		statementText(
			line,
			MARGIN,
			CAPTION_FIRST_BASELINE + index * CAPTION_LINE_HEIGHT,
			CAPTION_SIZE,
			colour,
		),
	)
}
