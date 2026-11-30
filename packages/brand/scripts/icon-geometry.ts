/**
 * The rule half of the Slab Cut geometry lint (docs/icons.md): G1 live area,
 * G2 baseline, G3 accent share, G4 centred controls, G5 no wasted ink. It
 * works only on coverage sets from the raster module: data in, findings out.
 */
import type { IconElement } from "../src/icons/names"
import { type Bounds, bounds, rasterise } from "./icon-raster"

export type { Raster } from "./icon-raster"
export { rasterise } from "./icon-raster"

/** The four icons whose accent is the data, not a small detail. */
export const ACCENT_DATA: readonly string[] = Object.freeze([
	"calendar",
	"chart-column",
	"trending-down",
	"trending-up",
])

/** The baseline is the 1.5-tall rule at the bottom of every object icon. */
export function isBaseline([tag, attrs]: IconElement): boolean {
	return (
		tag === "rect" &&
		attrs["y"] === "20.5" &&
		attrs["height"] === "1.5" &&
		Number(attrs["width"]) > 0
	)
}

function isAccent([, attrs]: IconElement): boolean {
	return attrs["class"] === "accent"
}

function percentage(part: number, whole: number): number {
	return whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10
}

/** Cells of part `index` that are also drawn by at least one other part. */
export function overlap(index: number, parts: readonly ReadonlySet<number>[]): number {
	let shared = 0
	for (const cell of parts[index] ?? []) {
		if (parts.some((part, i) => i !== index && part.has(cell))) shared++
	}
	return shared
}

/** G1: every marked cell lies inside the live area. */
function liveArea(
	union: ReadonlySet<number>,
	step: number,
	side: number,
	control: boolean,
): string[] {
	const low = control ? 3 : 2
	const high = control ? 21 : 22
	for (const cell of union) {
		const x = ((cell % side) + 0.5) * step
		const y = (Math.floor(cell / side) + 0.5) * step
		if (x < low || x > high || y < low || y > high) return ["ink outside live area"]
	}
	return []
}

/** G2c: the baseline must have exactly the object's x-span. */
function footprint(base: ReadonlySet<number>, box: Bounds, step: number, side: number): string[] {
	if (base.size === 0) return []
	const rule = bounds(base, step, side)
	if (rule.x0 === box.x0 && rule.x1 === box.x1) return []
	return [`baseline ${rule.x0}..${rule.x1} vs object ${box.x0}..${box.x1}`]
}

/** The icons whose bottom is a point or a spike, which may end above 19 (down to 18). */
export const POINTED_BOTTOM: readonly string[] = Object.freeze([
	"activity",
	"receipt",
	"sparkles",
	"star",
])

/** G2b: the lowest object edge sits at y 19; a pointed bottom in `POINTED_BOTTOM` may end at 18..19. */
function objectBottom(name: string, box: Bounds): string[] {
	if (box.y1 > 19) return ["object below 19"]
	const floor = POINTED_BOTTOM.includes(name) ? 18 : 19
	if (box.y1 < floor) return [`object bottom ${box.y1}`]
	return []
}

/** G4: a control's bounding box is centred on 12,12 within half a unit. */
function controlCentre(box: Bounds): string[] {
	const cx = (box.x0 + box.x1) / 2
	const cy = (box.y0 + box.y1) / 2
	if (Math.abs(cx - 12) > 0.5 || Math.abs(cy - 12) > 0.5) {
		return [`control centre ${cx},${cy}`]
	}
	return []
}

/** G3: the accent may not paint too much of the object. */
function accentShare(
	name: string,
	elements: readonly IconElement[],
	parts: readonly ReadonlySet<number>[],
	objectSize: number,
): string[] {
	let cells = 0
	for (let i = 0; i < elements.length; i++) {
		if (isAccent(elements[i] as IconElement)) cells += parts[i]?.size ?? 0
	}
	const ceiling = ACCENT_DATA.includes(name) ? 0.55 : 0.3
	if (cells / objectSize <= ceiling) return []
	return [`accent ${percentage(cells, objectSize)}%`]
}

/** G5: no hidden plain part, and no accent painted over other ink. */
function partFindings(
	elements: readonly IconElement[],
	parts: readonly ReadonlySet<number>[],
): string[] {
	const errors: string[] = []
	for (let i = 0; i < elements.length; i++) {
		const element = elements[i] as IconElement
		const size = parts[i]?.size ?? 0
		const shared = overlap(i, parts)
		if (isAccent(element)) {
			if (percentage(shared, size) > 10) errors.push(`accent on ink ${percentage(shared, size)}%`)
		} else if (size > 0 && shared === size) {
			errors.push(`dead part ${i}`)
		}
	}
	return errors
}

/** Ink that is not the baseline: the footprint the object stands on. */
function objectCells(union: ReadonlySet<number>, base: ReadonlySet<number>): Set<number> {
	const object = new Set<number>()
	for (const cell of union) if (!base.has(cell)) object.add(cell)
	return object
}

/** Every broken geometry rule; an empty list means the artwork passes G1..G5. */
export function checkGeometry(
	name: string,
	elements: readonly IconElement[],
	isControl: boolean,
): string[] {
	const { step, side, parts, union } = rasterise(elements)
	if (union.size === 0) return []
	const errors = liveArea(union, step, side, isControl)
	const baseIndex = elements.findIndex(isBaseline)
	const base = baseIndex < 0 ? new Set<number>() : (parts[baseIndex] ?? new Set<number>())
	const object = objectCells(union, base)
	if (isControl) {
		errors.push(...controlCentre(bounds(union, step, side)))
	} else {
		const box = bounds(object, step, side)
		errors.push(...objectBottom(name, box))
		errors.push(...footprint(base, box, step, side))
		errors.push(...accentShare(name, elements, parts, object.size))
	}
	errors.push(...partFindings(elements, parts))
	return errors
}
