/**
 * The sampling half of the Slab Cut geometry lint: turn each SVG part into
 * closed subpaths, then mark the cells of a step grid at their centres.
 * Pure and deterministic: no I/O, no clock, no randomness.
 */
import type { IconElement } from "../src/icons/names"

type Point = readonly [x: number, y: number]
type Subpath = readonly Point[]

interface Shape {
	readonly subpaths: readonly Subpath[]
	readonly evenodd: boolean
}

export interface Bounds {
	readonly x0: number
	readonly x1: number
	readonly y0: number
	readonly y1: number
	readonly count: number
}

/** Coverage of each part and of their union, indexed row-major on the grid. */
export interface Raster {
	readonly step: number
	readonly side: number
	readonly parts: readonly ReadonlySet<number>[]
	readonly union: ReadonlySet<number>
}

const TOKEN = /[MLHVZ]|-?\d*\.?\d+/g
const COMMAND = /^[MLHVZ]$/

/** Appends one coordinate pair to a subpath; returns the next token index. */
function advance(tokens: readonly string[], i: number, command: string, path: Point[]): number {
	const previous = path[path.length - 1]
	if (command === "H") {
		path.push([Number(tokens[i]), previous?.[1] ?? 0])
		return i + 1
	}
	if (command === "V") {
		path.push([previous?.[0] ?? 0, Number(tokens[i])])
		return i + 1
	}
	path.push([Number(tokens[i]), Number(tokens[i + 1] ?? 0)])
	return i + 2
}

/** Starts a new subpath, or closes the current one on Z. */
function command(
	token: string,
	path: Point[],
	result: Point[][],
): { readonly command: string; readonly path: Point[] } {
	if (token !== "Z") return { command: token, path }
	if (path.length > 0) result.push(path)
	return { command: token, path: [] }
}

/** Appends a coordinate pair; an M starts a new subpath and becomes an L. */
function pointToken(
	tokens: readonly string[],
	i: number,
	current: string,
	path: Point[],
	result: Point[][],
): { readonly i: number; readonly current: string } {
	if (current === "M" && path.length > 0) result.push(path)
	return { i: advance(tokens, i, current, path), current: current === "M" ? "L" : current }
}

/** Turns the M/L/H/V/Z commands the icon lint allows into closed subpaths. */
export function subpaths(d: string): readonly Subpath[] {
	const tokens = d.match(TOKEN) ?? []
	const result: Point[][] = []
	let path: Point[] = []
	let current = ""
	for (let i = 0; i < tokens.length; ) {
		const token = tokens[i] ?? ""
		if (COMMAND.test(token)) {
			const next = command(token, path, result)
			current = next.command
			path = next.path
			i++
			continue
		}
		const next = pointToken(tokens, i, current, path, result)
		i = next.i
		current = next.current
	}
	if (path.length > 0) result.push(path)
	return result
}

/** A rect is one simple closed loop. */
function rectShape(attrs: Readonly<Record<string, string>>): Shape {
	const x = Number(attrs["x"])
	const y = Number(attrs["y"])
	const right = x + Number(attrs["width"])
	const bottom = y + Number(attrs["height"])
	return {
		subpaths: [
			[
				[x, y],
				[right, y],
				[right, bottom],
				[x, bottom],
			],
		],
		evenodd: false,
	}
}

/** A polygon is one simple loop; its vertices come straight from `points`. */
function polygonShape(attrs: Readonly<Record<string, string>>): Shape {
	const values = (attrs["points"] ?? "")
		.split(/[\s,]+/)
		.filter(Boolean)
		.map(Number)
	const vertices: Point[] = []
	for (let i = 0; i + 1 < values.length; i += 2) {
		vertices.push([values[i] ?? 0, values[i + 1] ?? 0])
	}
	return { subpaths: [vertices], evenodd: false }
}

/** One part as closed subpaths; only paths may request even-odd holes. */
function shape([tag, attrs]: IconElement): Shape {
	if (tag === "rect") return rectShape(attrs)
	if (tag === "polygon") return polygonShape(attrs)
	return { subpaths: subpaths(attrs["d"] ?? ""), evenodd: attrs["fill-rule"] === "evenodd" }
}

interface Edge {
	readonly x: number
	readonly up: boolean
}

/** Where one edge crosses the sample line, and which way it runs. */
function edgeAt(loop: Subpath, i: number, py: number): Edge | null {
	const a = loop[i]
	const b = loop[(i + 1) % loop.length]
	if (a === undefined || b === undefined) return null
	if (a[1] <= py === b[1] <= py) return null
	return {
		x: a[0] + ((py - a[1]) / (b[1] - a[1])) * (b[0] - a[0]),
		up: b[1] > a[1],
	}
}

/** Crossings and winding contributed by one subpath at a point. */
function crossings(loop: Subpath, px: number, py: number): { count: number; winding: number } {
	let count = 0
	let winding = 0
	for (let i = 0; i < loop.length; i++) {
		const edge = edgeAt(loop, i, py)
		if (edge === null || px >= edge.x) continue
		count++
		winding += edge.up ? 1 : -1
	}
	return { count, winding }
}

/** Even-odd counts crossings; nonzero adds a winding direction to them. */
function inside({ subpaths: loops, evenodd }: Shape, px: number, py: number): boolean {
	let count = 0
	let winding = 0
	for (const loop of loops) {
		const crossed = crossings(loop, px, py)
		count += crossed.count
		winding += crossed.winding
	}
	return evenodd ? count % 2 === 1 : winding !== 0
}

/** Adds one cell to every shape that covers its centre. */
function mark(
	cell: number,
	x: number,
	y: number,
	shapes: readonly Shape[],
	parts: readonly Set<number>[],
	union: Set<number>,
): void {
	for (let i = 0; i < shapes.length; i++) {
		const part = shapes[i]
		if (part !== undefined && inside(part, x, y)) {
			parts[i]?.add(cell)
			union.add(cell)
		}
	}
}

/** Samples every part at cell centres of a `step` grid over the canvas. */
export function rasterise(elements: readonly IconElement[], step = 0.25): Raster {
	const side = Math.round(24 / step)
	const shapes = elements.map(shape)
	const parts = shapes.map(() => new Set<number>())
	const union = new Set<number>()
	for (let row = 0; row < side; row++) {
		for (let col = 0; col < side; col++) {
			mark(row * side + col, (col + 0.5) * step, (row + 0.5) * step, shapes, parts, union)
		}
	}
	return { step, side, parts, union }
}

/** The outer edges of a coverage set, in canvas units. */
export function bounds(cells: ReadonlySet<number>, step: number, side: number): Bounds {
	let x0 = Infinity
	let x1 = -Infinity
	let y0 = Infinity
	let y1 = -Infinity
	for (const cell of cells) {
		const x = (cell % side) * step
		const y = Math.floor(cell / side) * step
		x0 = Math.min(x0, x)
		x1 = Math.max(x1, x + step)
		y0 = Math.min(y0, y)
		y1 = Math.max(y1, y + step)
	}
	return { x0, x1, y0, y1, count: cells.size }
}
