/**
 * One canvas's shader frame (ADR 0044): the program, the drawing buffer and the uniform writes. The
 * loop in `hero-ground-loop.ts` asks it for frames, and the entry in `hero-ground.ts` drops it with the
 * canvas a rebuild replaces. It is a function of its canvas and context, never of the page.
 */
import { heroUniforms } from "../lib/site/hero-clock"
import { buildProgram } from "./hero-program"

/** The click the swirl spreads from: its uv, and when it landed (-1 before the first one). */
export interface Click {
	x: number
	y: number
	at: number
}

/** One canvas's frame: the program and buffer behind it, and what the fade-in reads. */
export interface Frame {
	/** The grain's frame counter, and whether the first good frame has faded the canvas in. */
	readonly state: { frame: number; shown: boolean }
	/** The drawing buffer, matched to the canvas's new CSS box. */
	resize(): void
	/** Compile and bind the program again, on this canvas or after a restored context. */
	build(): boolean
	/** One frame at `now`, with the click's age in milliseconds, or none before the first click. */
	draw(now: number, click: Click): void
}

/** Build the frame on one context; null when the shader cannot compile, and the CSS ground stays. */
export function createFrame(
	canvas: HTMLCanvasElement,
	gl: WebGLRenderingContext,
	fragment: string,
): Frame | null {
	let u: (WebGLUniformLocation | null)[] = []
	const state = { frame: 0, shown: false }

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
	const draw = (now: number, click: Click): void => {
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

	if (!build()) return null
	return { state, resize, build, draw }
}
