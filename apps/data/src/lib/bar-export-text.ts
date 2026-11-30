/** Text and number helpers for the standalone chart SVG. Pure: no DOM, no clock. */

/** Text safe inside an XML text node or a quoted attribute. */
export function escapeXml(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;")
}

/** A coordinate written without the noise of floating point arithmetic. */
export function coord(value: number): string {
	return String(Number(value.toFixed(1)))
}
