/** One step of a path: an object key, or an array index. */
export type Seg = string | number

/** The path text of segments: `changes[0].blind_id`, and `""` for the root. */
export function pathOf(segs: readonly Seg[]): string {
	return segs.reduce<string>((out, seg, index) => {
		if (typeof seg === "number") return `${out}[${seg}]`
		return index === 0 ? seg : `${out}.${seg}`
	}, "")
}

/** A path with every array index replaced by `[*]`, the form spec patterns are written in. */
export function normalize(path: string): string {
	return path.replace(/\[\d+\]/g, "[*]")
}

/** True when a normalised path is the pattern, or (unless `exact`) lies below it. */
export function matchesPattern(norm: string, pattern: string, exact: boolean): boolean {
	if (norm === pattern) return true
	if (exact) return false
	if (pattern === "") return true
	return norm.startsWith(`${pattern}.`) || norm.startsWith(`${pattern}[`)
}

export function matchesAny(norm: string, patterns: readonly string[] = []): boolean {
	return patterns.some((pattern) => matchesPattern(norm, pattern, false))
}

/** The normalised path of a key below a parent path (`""` is the root). */
export function childPath(parent: string, key: string): string {
	return parent === "" ? key : `${parent}.${key}`
}

/** The top-level input name a normalised path starts with. */
export function topOf(norm: string): string {
	return norm.split(/[.[]/)[0] ?? ""
}
