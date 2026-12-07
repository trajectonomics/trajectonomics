type Piece = { readonly node: unknown } | { readonly text: string }

const leafText = (value: unknown): string => {
	if (typeof value === "number") {
		if (Object.is(value, -0)) return "-0"
		return Number.isFinite(value) ? JSON.stringify(value) : String(value)
	}
	if (value === undefined) return "undefined"
	return JSON.stringify(value) ?? String(value)
}

const isContainer = (value: unknown): value is object => typeof value === "object" && value !== null

/**
 * A stable text for any value the harness compares: keys sorted, `undefined` dropped, non-finite
 * numbers spelled out. It walks with an explicit stack, so a mutant nested thousands deep is
 * compared, not a stack overflow at the harness.
 */
export function canon(value: unknown): string {
	const out: string[] = []
	const pending: Piece[] = [{ node: value }]
	while (pending.length > 0) {
		const piece = pending.pop() as Piece
		if ("text" in piece) out.push(piece.text)
		else pushNode(piece.node, pending, out)
	}
	return out.join("")
}

function pushNode(value: unknown, pending: Piece[], out: string[]): void {
	if (!isContainer(value)) {
		out.push(leafText(value))
		return
	}
	if (Array.isArray(value)) {
		pending.push({ text: "]" })
		for (let index = value.length - 1; index >= 0; index--) {
			pending.push({ node: value[index] })
			if (index > 0) pending.push({ text: "," })
		}
		pending.push({ text: "[" })
		return
	}
	const entries = Object.entries(value)
		.filter(([, item]) => item !== undefined)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
	pending.push({ text: "}" })
	for (let index = entries.length - 1; index >= 0; index--) {
		const [key, item] = entries[index] as [string, unknown]
		pending.push({ node: item })
		pending.push({ text: `${JSON.stringify(key)}:` })
		if (index > 0) pending.push({ text: "," })
	}
	pending.push({ text: "{" })
}
