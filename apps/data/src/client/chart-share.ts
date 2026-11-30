import type { ExportOptions } from "../lib/bar-export"
import { planColour } from "../lib/plan-colour"

/** A CSS value that may name Theme roles, resolved to the paint the browser uses. */
export function resolveColour(
	value: string,
	lookup: (role: string) => string = pageRole,
	seen: ReadonlySet<string> = new Set(),
): string {
	const match = /^\s*var\(\s*(--[\w-]+)\s*(?:,\s*(.*?))?\)\s*$/.exec(value)
	if (match === null) return value.trim()
	const roleName = match[1]
	if (roleName === undefined || seen.has(roleName)) return value.trim()
	const nextSeen = new Set(seen).add(roleName)
	const role = lookup(roleName).trim()
	if (role !== "") return resolveColour(role, lookup, nextSeen)
	const fallback = match[2]?.trim() ?? ""
	return fallback === "" ? value.trim() : resolveColour(fallback, lookup, nextSeen)
}

/** A custom property's computed value on the page root. */
function pageRole(name: string): string {
	return getComputedStyle(document.documentElement).getPropertyValue(name)
}

/** The page's Theme roles and plan inks, as concrete colours for a standalone SVG. */
export function readColours(): ExportOptions["colours"] {
	const root = getComputedStyle(document.documentElement)
	const body = getComputedStyle(document.body)
	const role = (name: string, fallback: string): string =>
		root.getPropertyValue(`--ds-color-${name}`).trim() || fallback
	return {
		background: role("background", body.backgroundColor),
		foreground: role("foreground", body.color),
		muted: role("muted-foreground", body.color),
		grid: role("border", body.color),
		ink: (plan) => resolveColour(planColour(plan)),
	}
}

/** Draws a standalone SVG on a canvas at `scale` and returns its PNG bytes. */
export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
	const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }))
	const image = new Image()
	try {
		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve()
			image.onerror = () => reject(new Error("The chart SVG could not be loaded"))
			image.src = url
		})
		const canvas = document.createElement("canvas")
		canvas.width = Math.round((image.naturalWidth || image.width) * scale)
		canvas.height = Math.round((image.naturalHeight || image.height) * scale)
		const context = canvas.getContext("2d")
		if (context === null) throw new Error("The chart PNG could not be drawn")
		context.scale(scale, scale)
		context.drawImage(image, 0, 0)
		return await new Promise<Blob>((resolve, reject) => {
			canvas.toBlob(
				(blob) =>
					blob === null ? reject(new Error("The chart PNG could not be saved")) : resolve(blob),
				"image/png",
			)
		})
	} finally {
		URL.revokeObjectURL(url)
	}
}

/** Saves a blob under a name the reader chose by clicking Download PNG. */
export function downloadBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = filename
	document.body.append(link)
	link.click()
	link.remove()
	// Give the browser time to start the download before the blob URL goes away.
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}
