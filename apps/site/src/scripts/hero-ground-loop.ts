/**
 * The hero ground's live loop (ADR 0044): it asks `hero-ground-frame.ts` for frames and owns one
 * canvas's listeners, observers and restore timer. The entry in `hero-ground.ts` starts it and rebuilds
 * it on a fresh canvas when a lost context is never restored (the 2026-12-06 amendment). Under reduced
 * motion it draws exactly one frame at t = 0 and grain frame 0, so a screenshot is deterministic. A
 * software renderer with motion allowed draws nothing at all, so the moving CSS ground shows instead
 * of a still frame.
 */
import type { Click } from "./hero-ground-frame"
import { createFrame } from "./hero-ground-frame"

/** The controls that keep their own click, so a click on them sends no swirl. */
const CONTROL =
	"a, button, summary, code, input, textarea, select, label, [data-live], [data-phone], [data-desktop-coming-soon]"

/** How long a lost context waits for the browser to restore it before the caller rebuilds the ground. */
const RESTORE_WAIT_MS = 2000

/** The renderers that draw on the CPU: their loop competes with the page, so motion allowed gets none. */
const SOFTWARE = /SwiftShader|llvmpipe|softpipe|Software/i

/**
 * Start the ground on one canvas, and return the stop function that ends this canvas's loop, observers,
 * listeners and restore timer. `rebuild` gets the canvas once a lost context has waited
 * `RESTORE_WAIT_MS` and been restored neither by the browser nor by the page becoming visible.
 */
export function start(
	canvas: HTMLCanvasElement,
	gl: WebGLRenderingContext,
	fragment: string,
	rebuild: (canvas: HTMLCanvasElement) => void,
): () => void {
	let resizeObserver: ResizeObserver | undefined
	let intersectionObserver: IntersectionObserver | undefined
	let section: Element | null = null
	const state = { raf: 0, last: 0, visible: false, timer: 0 }
	/** The click the swirl spreads from: its uv, and when it landed. */
	const click: Click = { x: 0.5, y: 0.5, at: -1 }

	/*
	 * Chrome masks `RENDERER` as "WebKit WebGL" and names the device only through the debug extension;
	 * Firefox names it in `RENDERER` and warns when that extension is asked for.
	 */
	let renderer = String(gl.getParameter(gl.RENDERER))
	const info = /WebKit/.test(renderer) ? gl.getExtension("WEBGL_debug_renderer_info") : null
	if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
	// With motion allowed, the CPU-drawn shader would compete with the page, so the CSS ground moves instead.
	if (!reduced && SOFTWARE.test(renderer)) return () => {}

	const frame = createFrame(canvas, gl, fragment)
	if (frame === null) return () => {}

	const tick = (now: number): void => {
		state.raf = requestAnimationFrame(tick)
		if (now - state.last < 33) return
		state.last = now
		frame.draw(now, click)
	}

	/** A lost context fades the canvas out and waits for the browser to restore it, then for the caller. */
	const lost = (event: Event): void => {
		event.preventDefault()
		cancelAnimationFrame(state.raf)
		state.raf = 0
		delete canvas.dataset["ready"]
		clearTimeout(state.timer)
		state.timer = window.setTimeout(() => {
			state.timer = 0
			// A hidden page waits: `visibleAgain` rebuilds when it is seen, so a phone that is backgrounded
			// again and again does not spend the page's rebuilds where nobody looks.
			if (gl.isContextLost() && document.visibilityState === "visible") rebuild(canvas)
		}, RESTORE_WAIT_MS)
	}

	const restored = (): void => {
		clearTimeout(state.timer)
		state.timer = 0
		if (!frame.build()) return
		frame.state.frame = 0
		if (reduced) frame.draw(0, click)
		else if (state.visible) state.raf = requestAnimationFrame(tick)
	}

	/**
	 * A page that becomes visible on a lost context rebuilds it now, unless the two-second wait for a
	 * restore is still running; a wait that ran out while the page was hidden left that rebuild to here.
	 */
	const visibleAgain = (): void => {
		if (document.visibilityState === "visible" && state.timer === 0 && gl.isContextLost()) {
			rebuild(canvas)
		}
	}

	/** The click swirl (ADR 0013's behaviour, kept): a click on the ground sends a ripple through it. */
	const swirl = (event: Event): void => {
		const target = event.target
		if (!(target instanceof Element) || target.closest(CONTROL) !== null) return
		const box = canvas.getBoundingClientRect()
		click.x = ((event as MouseEvent).clientX - box.left) / box.width
		click.y = 1 - ((event as MouseEvent).clientY - box.top) / box.height
		click.at = performance.now()
	}

	/** Every listener and frame this canvas owns, so a rebuild never piles a second one on the hero. */
	function stop(): void {
		cancelAnimationFrame(state.raf)
		state.raf = 0
		clearTimeout(state.timer)
		state.timer = 0
		resizeObserver?.disconnect()
		intersectionObserver?.disconnect()
		canvas.removeEventListener("webglcontextlost", lost)
		canvas.removeEventListener("webglcontextrestored", restored)
		document.removeEventListener("visibilitychange", visibleAgain)
		section?.removeEventListener("click", swirl)
	}

	canvas.addEventListener("webglcontextlost", lost)
	canvas.addEventListener("webglcontextrestored", restored)
	document.addEventListener("visibilitychange", visibleAgain)
	if (reduced) {
		frame.draw(0, click)
		return stop
	}
	resizeObserver = new ResizeObserver(frame.resize)
	resizeObserver.observe(canvas)
	intersectionObserver = new IntersectionObserver(([entry]) => {
		state.visible = entry?.isIntersecting ?? false
		cancelAnimationFrame(state.raf)
		state.raf = state.visible && !gl.isContextLost() ? requestAnimationFrame(tick) : 0
	})
	intersectionObserver.observe(canvas)
	section = canvas.closest("[data-hero]")
	section?.addEventListener("click", swirl)
	return stop
}
