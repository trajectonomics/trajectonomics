/**
 * The hero ground's entry (ADR 0044): it starts the loop in `hero-ground-loop.ts` on the page's one
 * canvas, and gives a lost context a fresh canvas when the browser never restores it. Chrome never
 * restores a context it dropped for holding too many, and a phone can drop one in the background and
 * never give it back, which is the "the animation stopped" report; the CSS ground shows, and drifts,
 * until a rebuild draws again. The CSS ground stays for good after the last rebuild.
 */
import { start } from "./hero-ground-loop"

/** How many fresh canvases one page load may try; after that the CSS ground is the ground. */
const REBUILDS = 3

const fragment =
	document.querySelector<HTMLTemplateElement>("[data-hero-fragment]")?.innerHTML ?? null
let rebuilds = 0
let stop: (() => void) | null = null

/** Start the ground on one canvas, keeping its stop function for the canvas's next rebuild. */
function run(canvas: HTMLCanvasElement): void {
	const gl = canvas.getContext("webgl")
	if (gl === null || fragment === null) return
	stop = start(canvas, gl, fragment, rebuild)
}

/**
 * Replace one dead canvas with a fresh copy: `cloneNode(false)` keeps its attributes, including
 * `data-hero-ground` and its class, and a new canvas is the only way to a context the browser will
 * draw again. The first frame writes `data-ready` and fades it in.
 */
function rebuild(dead: HTMLCanvasElement): void {
	stop?.()
	stop = null
	if (rebuilds >= REBUILDS) return
	rebuilds += 1
	const fresh = dead.cloneNode(false) as HTMLCanvasElement
	delete fresh.dataset["ready"]
	dead.replaceWith(fresh)
	run(fresh)
}

const canvas = document.querySelector<HTMLCanvasElement>("[data-hero-ground]")
if (canvas !== null) run(canvas)
