import type { PlottedDot } from "./scatter"

/** Dots that share a point, drawn as one mark with one label. */
export type CoincidentMark = {
	key: string
	cx: number
	cy: number
	label: string
	members: readonly PlottedDot[]
}

/** Centres closer than this share one mark. A few pixels, not a label's width. */
const GAP_PX = 4

/**
 * Groups dots whose centres sit within `gapPx` into one mark. A dot that stands alone keeps its
 * own label. Members of a shared mark run cheapest first.
 */
export function coincidentMarks(dots: readonly PlottedDot[], gapPx = GAP_PX): CoincidentMark[] {
	const clusters: PlottedDot[][] = []
	for (const dot of dots) {
		const cluster = clusters.find((group) => within(group[0], dot, gapPx))
		if (cluster === undefined) clusters.push([dot])
		else cluster.push(dot)
	}
	return clusters.map((group) => toMark(group))
}

/** One label for several names: a shared opening once, then each remainder. */
export function mergedLabel(labels: readonly string[]): string {
	const prefix = sharedOpening(labels).trim()
	if (prefix === "") return labels.join(" · ")
	const rest = labels
		.map((label) => label.slice(prefix.length).trim())
		.filter((part) => part !== "")
	if (rest.length === 0) return prefix
	const body = rest.join(" · ")
	return rest.length === labels.length ? `${prefix} ${body}` : `${prefix} · ${body}`
}

function toMark(group: readonly PlottedDot[]): CoincidentMark {
	const members = cheapestFirst(group)
	const first = members[0] as PlottedDot
	return {
		key: members.map((dot) => dot.key).join("|"),
		cx: first.cx,
		cy: first.cy,
		label: members.length === 1 ? first.label : mergedLabel(members.map((dot) => dot.label)),
		members,
	}
}

function within(anchor: PlottedDot | undefined, dot: PlottedDot, gapPx: number): boolean {
	if (anchor === undefined) return false
	return Math.hypot(anchor.cx - dot.cx, anchor.cy - dot.cy) < gapPx
}

function cheapestFirst(dots: readonly PlottedDot[]): PlottedDot[] {
	return dots
		.map((dot, index) => ({ dot, index }))
		.sort((left, right) => byPrice(left, right))
		.map((entry) => entry.dot)
}

function byPrice(
	left: { dot: PlottedDot; index: number },
	right: { dot: PlottedDot; index: number },
): number {
	const a = left.dot.price ?? null
	const b = right.dot.price ?? null
	if (a === null && b === null) return left.index - right.index
	if (a === null) return 1
	if (b === null) return -1
	return a - b || left.index - right.index
}

function sharedOpening(labels: readonly string[]): string {
	const first = labels[0]
	if (first === undefined || labels.length < 2) return ""
	const end = commonEnd(first, labels.slice(1))
	if (onWordBoundary(labels, end)) return first.slice(0, end)
	const raw = first.slice(0, end)
	const space = raw.lastIndexOf(" ")
	return space === -1 ? "" : raw.slice(0, space + 1)
}

function commonEnd(first: string, labels: readonly string[]): number {
	let end = first.length
	for (const label of labels) {
		let index = 0
		const limit = Math.min(end, label.length)
		while (index < limit && first[index] === label[index]) index += 1
		end = index
	}
	return end
}

function onWordBoundary(labels: readonly string[], end: number): boolean {
	if (end === 0) return false
	return labels.every(
		(label) => label.length === end || label[end] === " " || label[end - 1] === " ",
	)
}
