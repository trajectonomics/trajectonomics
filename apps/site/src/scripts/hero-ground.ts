/**
 * The hero's grain gradient (ADR 0044): one full-screen triangle and an original fragment shader,
 * with the CSS ground under the canvas as the fallback for no script or no WebGL. Under reduced
 * motion it draws exactly one frame at t = 0 and grain frame 0, so a screenshot is deterministic.
 * Every uniform it sends is bounded (`hero-clock.ts`), so a phone's 16-bit floats never overflow, and
 * a lost GPU context fades back to the CSS ground and is rebuilt when the browser restores it (the
 * 2026-12-06 amendment). The shader is inert template data in `HeroGround.astro`.
 */
import { heroUniforms } from "../lib/site/hero-clock"
import { buildProgram } from "./hero-program"

/** The controls that keep their own click, so a click on them sends no swirl. */
const CONTROL =
	"a, button, summary, code, input, textarea, select, label, [data-live], [data-phone], [data-desktop-coming-soon]"

function start(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, fragment: string): void {
	let u: (WebGLUniformLocation | null)[] = []
	/** The click the swirl spreads from: its uv, and when it landed. */
	const click = { x: 0.5, y: 0.5, at: -1 }
	const state = { frame: 0, raf: 0, last: 0, visible: false, shown: false }

	/** Match the drawing buffer to the canvas's CSS box at 1x, which is enough for a grainy field. */
	const resize = (): void => {
		const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1)) || 1
		const height = Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 1)) || 1
		if (canvas.width === width && canvas.height === height) return
		canvas.width = width
		canvas.height = height
		gl.viewport(0, 0, width, height)
	}

	const build = (): boolean => {
		const locations = buildProgram(gl, fragment)
		if (locations === null) return false
		u = locations
		state.shown = false
		resize()
		return true
	}

	/** One frame: the uniforms, then the triangle. The first good frame is what fades the canvas in. */
	const draw = (now: number): void => {
		if (gl.isContextLost()) return
		const h = heroUniforms(now, state.frame++, click.at < 0 ? null : now - click.at)
		gl.uniform2f(u[0]!, canvas.width, canvas.height)
		gl.uniform3f(u[1]!, h.phases[0], h.phases[1], h.phases[2])
		gl.uniform2f(u[2]!, click.x, click.y)
		gl.uniform1f(u[3]!, h.clickAge)
		gl.uniform1f(u[4]!, h.grain)
		gl.drawArrays(gl.TRIANGLES, 0, 3)
		if (state.shown) return
		state.shown = true
		canvas.dataset["ready"] = ""
	}

	const tick = (now: number): void => {
		state.raf = requestAnimationFrame(tick)
		if (now - state.last < 33) return
		state.last = now
		draw(now)
	}

	if (!build()) return

	/*
	 * A software renderer (no GPU: a VM, a blocked driver, a CI runner) runs the shader on the CPU, so the
	 * loop would compete with the page itself; it gets the still frame, as a visitor who asks for less
	 * motion does. Chrome masks `RENDERER` as "WebKit WebGL" and names the device only through the
	 * debug extension; Firefox names it in `RENDERER` and warns when that extension is asked for.
	 */
	let renderer = String(gl.getParameter(gl.RENDERER))
	const info = /WebKit/.test(renderer) ? gl.getExtension("WEBGL_debug_renderer_info") : null
	if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
	const still =
		/SwiftShader|llvmpipe|softpipe|Software/i.test(renderer) ||
		matchMedia("(prefers-reduced-motion: reduce)").matches

	// A lost context stops the loop and fades the canvas out to the CSS ground until it is restored.
	canvas.addEventListener("webglcontextlost", (event) => {
		event.preventDefault()
		cancelAnimationFrame(state.raf)
		state.raf = 0
		delete canvas.dataset["ready"]
	})
	canvas.addEventListener("webglcontextrestored", () => {
		if (!build()) return
		state.frame = 0
		if (still) draw(0)
		else if (state.visible) state.raf = requestAnimationFrame(tick)
	})

	if (still) {
		draw(0)
		return
	}
	new ResizeObserver(resize).observe(canvas)
	new IntersectionObserver(([entry]) => {
		state.visible = entry?.isIntersecting ?? false
		cancelAnimationFrame(state.raf)
		state.raf = state.visible && !gl.isContextLost() ? requestAnimationFrame(tick) : 0
	}).observe(canvas)

	/*
	 * The click swirl (ADR 0013's behaviour, kept): a click on the hero's ground sends a ripple
	 * through the gradient, and nothing ever follows the pointer. A control keeps its own click.
	 */
	canvas.closest("[data-hero]")?.addEventListener("click", (event) => {
		const target = event.target
		if (!(target instanceof Element) || target.closest(CONTROL) !== null) return
		const box = canvas.getBoundingClientRect()
		click.x = ((event as MouseEvent).clientX - box.left) / box.width
		click.y = 1 - ((event as MouseEvent).clientY - box.top) / box.height
		click.at = performance.now()
	})
}

const canvas = document.querySelector<HTMLCanvasElement>("[data-hero-ground]")
const gl = canvas?.getContext("webgl")
const fragment = document.querySelector<HTMLTemplateElement>("[data-hero-fragment]")?.innerHTML
if (canvas && gl && fragment) start(canvas, gl, fragment)
