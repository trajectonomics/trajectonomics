/**
 * The mechanical half of the Slab Cut spec (docs/icons.md): parse an icon into
 * its parts and check every rule a machine can check. It is used by the build,
 * by the per-brand test, and by its own unit tests; there is one implementation.
 */
import { CONTROL_ICONS, type IconElement } from "../src/icons/names"

const ROOT = /<svg\b[^>]*>/
const CHILD = /<(\w+)\b([^>]*)\/>/g
const ATTR = /([\w:-]+)="([^"]*)"/g
const NUMBER = /-?\d*\.?\d+/g

const ALLOWED_TAGS = new Set(["path", "rect", "polygon"])
const GEOMETRY = new Set(["x", "y", "width", "height", "points"])
const BANNED_PREFIXES = ["stroke", "style", "transform", "fill"]

/** The child elements of an icon's root, in document order, with string attributes. */
export function parseIcon(svg: string): readonly IconElement[] {
	const body = svg.replace(ROOT, "").replace("</svg>", "")
	const elements: IconElement[] = []
	for (const [, tag, raw] of body.matchAll(CHILD)) {
		const attrs: Record<string, string> = {}
		for (const match of (raw ?? "").matchAll(ATTR)) {
			const key = match[1]
			if (key !== undefined) attrs[key] = match[2] ?? ""
		}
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

function checkPath(value: string, errors: Set<string>): void {
	if (/[acqstACQST]/.test(value)) errors.add("curve command")
	if (/[a-z]/.test(value)) errors.add("relative command")
	checkNumber(value, errors)
}

/** Reports one attribute; returns true only for the one `class="accent"`. */
function checkAttribute(tag: string, key: string, value: string, errors: Set<string>): boolean {
	if (key === "class") {
		if (value === "accent") return true
		errors.add(`class ${value}`)
		return false
	}
	if (key === "fill-rule") {
		// The one extra attribute in the spec: cut-outs in circle-alert.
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
		checkNumber(value, errors)
		return false
	}
	errors.add(`attr ${key}`)
	return false
}

function isBaseline(tag: string, attrs: Readonly<Record<string, string>>): boolean {
	return (
		tag === "rect" &&
		attrs["y"] === "20.5" &&
		attrs["height"] === "1.5" &&
		Number(attrs["width"]) > 0
	)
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
	if (!/viewBox="0 0 24 24"/.test(root)) errors.add("viewBox")
	if (!/fill="currentColor"/.test(root)) errors.add("root fill")
}

function checkBody(body: string, count: number, errors: Set<string>): void {
	if (body.replace(CHILD, "").trim() !== "") errors.add("non-self-closing/other markup")
	if (count === 0) errors.add("no elements")
}

function checkCounts(name: string, accents: number, baseline: boolean, errors: Set<string>): void {
	const isControl = (CONTROL_ICONS as readonly string[]).includes(name)
	if (isControl ? accents !== 0 : accents !== 1) errors.add(`accent count ${accents}`)
	if (!isControl && !baseline) errors.add("baseline")
}

/** Checks every part; returns the accent count and whether a baseline was found. */
function checkElements(
	elements: readonly IconElement[],
	errors: Set<string>,
): { accents: number; baseline: boolean } {
	let accents = 0
	let baseline = false
	for (const [tag, attrs] of elements) {
		if (!ALLOWED_TAGS.has(tag)) errors.add(`element ${tag}`)
		for (const [key, value] of Object.entries(attrs)) {
			if (checkAttribute(tag, key, value, errors)) accents++
		}
		checkBounds(tag, attrs, errors)
		if (isBaseline(tag, attrs)) baseline = true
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
	const { accents, baseline } = checkElements(elements, errors)
	checkCounts(name, accents, baseline, errors)
	return [...errors]
}
