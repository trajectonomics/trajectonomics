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

/** Hard-splits one word that cannot fit a slot on its own. */
function chunks(word: string, limit: number): string[] {
	const parts: string[] = []
	for (let start = 0; start < word.length; start += limit) {
		parts.push(word.slice(start, start + limit))
	}
	return parts
}

/** Fits one piece into the current line, or starts a new one. */
function addPart(lines: string[], line: string, part: string, limit: number): string {
	if (line === "") return part
	if (`${line} ${part}`.length <= limit) return `${line} ${part}`
	lines.push(line)
	return part
}

/** Wraps a bar's name to the slot's width, keeping whole words where they fit. */
export function wrapLabel(text: string, maxChars: number): string[] {
	const limit = Math.max(6, Math.floor(maxChars))
	const lines: string[] = []
	let line = ""
	for (const word of text.split(/\s+/).filter(Boolean)) {
		for (const part of chunks(word, limit)) {
			line = addPart(lines, line, part, limit)
		}
	}
	if (line !== "") lines.push(line)
	return lines
}
