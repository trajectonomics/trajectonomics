/**
 * The mechanical half of the Slab Cut spec (docs/icons.md): parse an icon into
 * its parts and check every rule a machine can check. It is used by the build,
 * by the per-brand test, and by its own unit tests; there is one implementation.
 */
import { CONTROL_ICONS, type IconElement } from "../src/icons/names"
import { checkGeometry as checkArtwork, isBaseline } from "./icon-geometry"

const ROOT = /<svg\b[^>]*>/
const CHILD = /<(\w+)\b([^>]*)\/>/g
const ATTR = /([\w:-]+)="([^"]*)"/g
const NUMBER = /-?\d*\.?\d+/g
const PATH_TOKEN = /[MLHVZmlhvz]|-?\d+(?:\.[05])?/g
const COORD = /^\d+(?:\.[05])?$/

const ALLOWED_TAGS = new Set(["path", "rect", "polygon"])
const GEOMETRY = new Set(["x", "y", "width", "height", "points"])
const BANNED_PREFIXES = ["stroke", "style", "transform", "fill"]
const ROOT_NAMES = new Set(["xmlns", "viewBox", "fill", "aria-hidden"])
const ROOT_VALUES: Readonly<Record<string, string>> = Object.freeze({
	viewBox: "0 0 24 24",
	fill: "currentColor",
	"aria-hidden": "true",
})

/** Parses strict `name="value"` pairs; returns whatever could not be parsed. */
function attributes(text: string): {
	readonly attrs: Record<string, string>
	readonly leftover: string
} {
	const attrs: Record<string, string> = {}
	let leftover = text
	for (const match of text.matchAll(ATTR)) {
		const key = match[1]
		if (key !== undefined) attrs[key] = match[2] ?? ""
		leftover = leftover.replace(match[0], "")
	}
	return { attrs, leftover: leftover.replace(/\s+/g, "") }
}

/** The child elements of an icon's root, in document order, with string attributes. */
export function parseIcon(svg: string): readonly IconElement[] {
	const body = svg.replace(ROOT, "").replace("</svg>", "")
	const elements: IconElement[] = []
	for (const [, tag, raw] of body.matchAll(CHILD)) {
		const { attrs } = attributes(raw ?? "")
		elements.push(Object.freeze([tag as IconElement[0], Object.freeze(attrs)]))
	}
	return Object.freeze(elements)
}

/** Adds a finding for a number off the 0.5 grid or outside the 0..24 canvas. */
function checkNumber(value: string, errors: Set<string>): void {
	for (const token of value.match(NUMBER) ?? []) {
		const number = Number(token)
		if ((number * 2) % 1 !== 0) errors.add(`coord ${token}`)
		if (number < 0 || number > 24) errors.add(`coord out of range ${token}`)
	}
}

/** Checks one whole coordinate: a grid value in the canvas, never a fraction of one. */
function checkCoord(value: string, errors: Set<string>): void {
	if (!COORD.test(value)) {
		errors.add(`coord ${value}`)
		return
	}
	if (Number(value) > 24) errors.add(`coord out of range ${value}`)
}

/** A points list is an even number of whole grid values, separated by space or comma. */
function checkPoints(value: string, errors: Set<string>): void {
	const tokens = value.split(/[\s,]+/).filter((token) => token !== "")
	if (tokens.length % 2 !== 0) errors.add("points count")
	for (const token of tokens) checkCoord(token, errors)
}

/** Rect coordinates are single numbers; polygon points are a list of them. */
function checkGeometryValue(key: string, value: string, errors: Set<string>): void {
	if (key === "points") checkPoints(value, errors)
	else checkCoord(value, errors)
}

function checkPath(value: string, errors: Set<string>): void {
	if (/[acqstACQST]/.test(value)) errors.add("curve command")
	if (/[a-z]/.test(value)) errors.add("relative command")
	checkNumber(value, errors)
	if (value.replace(PATH_TOKEN, "").replace(/\s+/g, "") !== "") errors.add("path token")
}

/** Reports one attribute; returns true only for the one `class="accent"`. */
function checkAttribute(tag: string, key: string, value: string, errors: Set<string>): boolean {
	if (key === "class") {
		if (value === "accent") return true
		errors.add(`class ${value}`)
		return false
	}
	if (key === "fill-rule") {
		// The one extra attribute in the spec: even-odd cut-outs on any path.
		if (tag !== "path" || value !== "evenodd") errors.add(`attr ${key}=${value}`)
		return false
	}
	if (BANNED_PREFIXES.some((prefix) => key.startsWith(prefix))) {
		errors.add(`attr ${key}`)
		return false
	}
	if (key === "d") {
		checkPath(value, errors)
		return false
	}
	if (GEOMETRY.has(key)) {
		checkGeometryValue(key, value, errors)
		return false
	}
	errors.add(`attr ${key}`)
	return false
}

/** Every part must carry the geometry its tag draws. */
function checkGeometry(
	tag: string,
	attrs: Readonly<Record<string, string>>,
	errors: Set<string>,
): void {
	if (tag === "path" && attrs["d"] === undefined) errors.add("missing geometry")
	if (tag === "polygon" && attrs["points"] === undefined) errors.add("missing geometry")
	if (tag === "rect" && ["x", "y", "width", "height"].some((key) => attrs[key] === undefined)) {
		errors.add("missing geometry")
	}
}

function checkBounds(
	tag: string,
	attrs: Readonly<Record<string, string>>,
	errors: Set<string>,
): void {
	if (tag !== "rect" || attrs["width"] === undefined || attrs["height"] === undefined) return
	const right = Number(attrs["x"]) + Number(attrs["width"])
	const bottom = Number(attrs["y"]) + Number(attrs["height"])
	if (right > 24 || bottom > 24) errors.add("rect beyond canvas")
}

function checkRoot(root: string, errors: Set<string>): void {
	const { attrs, leftover } = attributes(root.replace(/^<svg\b/, "").replace(/>$/, ""))
	if (leftover !== "") errors.add("unparsed attribute")
	for (const key of Object.keys(attrs)) {
		if (!ROOT_NAMES.has(key)) errors.add(`root attribute ${key}`)
	}
	for (const key of ROOT_NAMES) {
		if (attrs[key] === undefined) errors.add(`root attribute ${key}`)
	}
	if (attrs["viewBox"] !== ROOT_VALUES["viewBox"]) errors.add("viewBox")
	if (attrs["fill"] !== ROOT_VALUES["fill"]) errors.add("root fill")
	if (attrs["aria-hidden"] !== ROOT_VALUES["aria-hidden"]) errors.add("aria-hidden")
}

function checkBody(body: string, count: number, errors: Set<string>): void {
	if (body.replace(CHILD, "").trim() !== "") errors.add("non-self-closing/other markup")
	if (count === 0) errors.add("no elements")
}

/** A stray quote, a spaced `=` or any other syntax is not a parsed attribute. */
function checkRawAttributes(body: string, errors: Set<string>): void {
	for (const [, , raw] of body.matchAll(CHILD)) {
		if (attributes(raw ?? "").leftover !== "") errors.add("unparsed attribute")
	}
}

function isControlIcon(name: string): boolean {
	return (CONTROL_ICONS as readonly string[]).includes(name)
}

function checkCounts(name: string, accents: number, baseline: boolean, errors: Set<string>): void {
	const isControl = isControlIcon(name)
	if (isControl ? accents !== 0 : accents !== 1) errors.add(`accent count ${accents}`)
	if (!isControl && !baseline) errors.add("baseline")
}

/** Checks one part; an accent may never sit on the baseline itself. */
function checkElement(
	tag: string,
	attrs: Readonly<Record<string, string>>,
	errors: Set<string>,
): { accent: boolean; baseline: boolean } {
	if (!ALLOWED_TAGS.has(tag)) errors.add(`element ${tag}`)
	checkGeometry(tag, attrs, errors)
	let accent = false
	for (const [key, value] of Object.entries(attrs)) {
		if (checkAttribute(tag, key, value, errors)) accent = true
	}
	checkBounds(tag, attrs, errors)
	const baseline = isBaseline([tag as IconElement[0], attrs])
	if (accent && baseline) errors.add("accent on baseline")
	return { accent, baseline }
}

/** Checks every part; returns the accent count and whether a baseline was found. */
function checkElements(
	elements: readonly IconElement[],
	errors: Set<string>,
): { accents: number; baseline: boolean } {
	let accents = 0
	let baseline = false
	for (const [tag, attrs] of elements) {
		const part = checkElement(tag, attrs, errors)
		if (part.accent) accents++
		if (part.baseline) baseline = true
	}
	return { accents, baseline }
}

/** Every broken rule; an empty list means the icon may ship. */
export function lintIcon(name: string, svg: string): string[] {
	const errors = new Set<string>()
	checkRoot(svg.match(ROOT)?.[0] ?? "", errors)
	const body = svg.replace(ROOT, "").replace("</svg>", "")
	const elements = parseIcon(svg)
	checkBody(body, elements.length, errors)
	checkRawAttributes(body, errors)
	const { accents, baseline } = checkElements(elements, errors)
	checkCounts(name, accents, baseline, errors)
	for (const finding of checkArtwork(name, elements, isControlIcon(name))) errors.add(finding)
	return [...errors]
}
