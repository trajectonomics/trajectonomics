/**
 * One SVG ring segment (web ADR 0046): a donut wedge starting at twelve o'clock and drawn clockwise. A turn longer
 * than a half is cut in two, so a full circle is two half arcs rather than one SVG arc that cannot close itself.
 */
import type { DonutPart } from "./composition-at"

export interface DonutArc {
	readonly key: string
	readonly tone: DonutPart["tone"] | "net" | "track"
	readonly d: string
}

/** The gap between one part and the next, in radians. */
export const DONUT_GAP = 0.012

function point(cx: number, cy: number, radius: number, angle: number): string {
	return `${(cx + radius * Math.sin(angle)).toFixed(3)} ${(cy - radius * Math.cos(angle)).toFixed(3)}`
}

export function ringArc(
	cx: number,
	cy: number,
	rOut: number,
	rIn: number,
	from: number,
	to: number,
): string {
	const span = to - from
	if (span <= 0) return ""
	const middle = from + span / 2
	const cuts = span > Math.PI ? [from, middle, to] : [from, to]
	let d = `M ${point(cx, cy, rOut, from)}`
	for (let at = 1; at < cuts.length; at += 1) {
		d += ` A ${rOut} ${rOut} 0 0 1 ${point(cx, cy, rOut, cuts[at] ?? from)}`
	}
	d += ` L ${point(cx, cy, rIn, to)}`
	for (let at = cuts.length - 1; at > 0; at -= 1) {
		d += ` A ${rIn} ${rIn} 0 0 0 ${point(cx, cy, rIn, cuts[at - 1] ?? from)}`
	}
	return `${d} Z`
}
