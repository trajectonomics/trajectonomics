/** The hero's grain gradient (ADR 0044, amended 2026-12-06); the shader is inert template data. */
import { heroUniforms } from "../lib/site/hero-clock"

const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"

function start(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, fragment: string): void {
	let u: (WebGLUniformLocation | null)[] = []
	const click = { x: 0.5, y: 0.5, at: -1 }
	const state = { frame: 0, raf: 0, last: 0, visible: false }
	let shown = false

	const resize = (): void => {
		const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1)) || 1
		const height = Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 1)) || 1
		if (canvas.width === width && canvas.height === height) return
		canvas.width = width
		canvas.height = height
		gl.viewport(0, 0, width, height)
	}

	const build = (): boolean => {
		const program = gl.createProgram()!
		const shader = (type: number, source: string): void => {
			const shader = gl.createShader(type)!
			gl.shaderSource(shader, source)
			gl.compileShader(shader)
			gl.attachShader(program, shader)
		}
		shader(gl.VERTEX_SHADER, VERTEX)
		shader(gl.FRAGMENT_SHADER, fragment)
		gl.bindAttribLocation(program, 0, "a")
		gl.linkProgram(program)
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false
		gl.useProgram(program)
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
		gl.enableVertexAttribArray(0)
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
		u = ["r", "w", "c", "k", "f"].map((name) => gl.getUniformLocation(program, name)!)
		shown = false
		resize()
		return true
	}

	const draw = (now: number): void => {
		if (gl.isContextLost()) return
		const h = heroUniforms(now, state.frame++, click.at < 0 ? null : now - click.at)
		gl.uniform2f(u[0]!, canvas.width, canvas.height)
		gl.uniform3f(u[1]!, h.phases[0], h.phases[1], h.phases[2])
		gl.uniform2f(u[2]!, click.x, click.y)
		gl.uniform1f(u[3]!, h.clickAge)
		gl.uniform1f(u[4]!, h.grain)
		gl.drawArrays(gl.TRIANGLES, 0, 3)
		if (!shown) {
			shown = true
			canvas.dataset["ready"] = ""
		}
	}

	const tick = (now: number): void => {
		state.raf = requestAnimationFrame(tick)
		if (now - state.last < 33) return
		state.last = now
		draw(now)
	}

	if (!build()) return

	let renderer = String(gl.getParameter(gl.RENDERER))
	const info = /WebKit/.test(renderer) ? gl.getExtension("WEBGL_debug_renderer_info") : null
	if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
	const motion = matchMedia("(prefers-reduced-motion: reduce)").matches
	const still = /SwiftShader|llvmpipe|softpipe|Software/i.test(renderer) || motion

	canvas.addEventListener("webglcontextlost", (event) => {
		event.preventDefault()
		cancelAnimationFrame(state.raf)
		state.raf = 0
		delete canvas.dataset["ready"]
	})
	canvas.addEventListener("webglcontextrestored", () => {
		if (!build()) return
		if (still) draw(0)
		else if (state.visible) state.raf = requestAnimationFrame(tick)
	})

	if (still) draw(0)
	else {
		new ResizeObserver(resize).observe(canvas)
		new IntersectionObserver(([entry]) => {
			state.visible = entry?.isIntersecting ?? false
			cancelAnimationFrame(state.raf)
			state.raf = state.visible && !gl.isContextLost() ? requestAnimationFrame(tick) : 0
		}).observe(canvas)
		const control =
			"a, button, summary, code, input, textarea, select, label, [data-live], [data-phone], [data-desktop-coming-soon]"
		canvas.closest("[data-hero]")?.addEventListener("click", (event) => {
			const target = event.target
			if (!(target instanceof Element) || target.closest(control) !== null) return
			const box = canvas.getBoundingClientRect()
			click.x = ((event as MouseEvent).clientX - box.left) / box.width
			click.y = 1 - ((event as MouseEvent).clientY - box.top) / box.height
			click.at = performance.now()
		})
	}
}

const canvas = document.querySelector<HTMLCanvasElement>("[data-hero-ground]")
const gl = canvas?.getContext("webgl")
const fragment = document.querySelector<HTMLTemplateElement>("[data-hero-fragment]")?.innerHTML
if (canvas && gl && fragment) start(canvas, gl, fragment)
