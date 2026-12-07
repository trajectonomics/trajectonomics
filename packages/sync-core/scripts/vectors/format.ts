/**
 * JSON with each list item on its own line, written compactly, and each object key on its own line.
 * It keeps a file of many cases or log entries small and still readable, without changing a value.
 */
export function linedJson(value: unknown, depth = 0): string {
	const inner = "  ".repeat(depth + 1)
	const close = "  ".repeat(depth)
	if (Array.isArray(value)) {
		if (value.length === 0) return "[]"
		return `[\n${value.map((item) => inner + JSON.stringify(item)).join(",\n")}\n${close}]`
	}
	if (typeof value === "object" && value !== null) {
		const lines = Object.entries(value).map(
			([key, item]) => `${inner}${JSON.stringify(key)}: ${linedJson(item, depth + 1)}`,
		)
		return `{\n${lines.join(",\n")}\n${close}}`
	}
	return JSON.stringify(value)
}
