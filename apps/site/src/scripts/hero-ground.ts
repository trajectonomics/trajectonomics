/**
 * The hero's grain gradient (ADR 0044): one full-screen triangle and an original fragment shader,
 * with the CSS ground under the canvas as the fallback for no script or no WebGL. Under reduced
 * motion it draws exactly one frame at t = 0 and grain frame 0, so a screenshot is deterministic.
 * The fragment shader is inert template data in `HeroGround.astro`; only this code is program
 * JavaScript, which is why it stays small.
 */
const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"

/** The canvas, its GL context, and the one program it draws with. */
function start(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, fragment: string): void {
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
	// A shader that fails to build leaves the CSS ground showing, never a black canvas.
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
	gl.useProgram(program)
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
	gl.enableVertexAttribArray(0)
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
	const u = ["r", "t", "c", "k", "f"].map((name) => gl.getUniformLocation(program, name)!)

	/** The click the swirl spreads from: its uv, and when it landed. */
	const click = { x: 0.5, y: 0.5, at: -1 }
	let grain = 0

	/** Match the drawing buffer to the canvas's CSS box at 1x, which is enough for a grainy field. */
	const resize = (): void => {
		const scale = Math.min(window.devicePixelRatio, 1)
		const width = Math.round(canvas.clientWidth * scale) || 1
		const height = Math.round(canvas.clientHeight * scale) || 1
		if (canvas.width === width && canvas.height === height) return
		canvas.width = width
		canvas.height = height
		gl.viewport(0, 0, width, height)
	}

	/** One frame: the uniforms, then the triangle. The first draw is what fades the canvas in. */
	const draw = (now: number): void => {
		gl.uniform2f(u[0]!, canvas.width, canvas.height)
		gl.uniform1f(u[1]!, now / 1000)
		gl.uniform2f(u[2]!, click.x, click.y)
		gl.uniform1f(u[3]!, click.at < 0 ? 9 : (now - click.at) / 1000)
		gl.uniform1f(u[4]!, grain++)
		gl.drawArrays(gl.TRIANGLES, 0, 3)
		canvas.dataset["ready"] = ""
	}

	resize()
	/*
	 * A software renderer (no GPU: a VM, a blocked driver, a CI runner) runs the shader on the CPU, so the
	 * loop would compete with the page itself; it gets the still frame, as a visitor who asks for less
	 * motion does. Chrome masks `RENDERER` as "WebKit WebGL" and names the device only through the
	 * debug extension; Firefox names it in `RENDERER` and warns when that extension is asked for.
	 */
	let renderer = String(gl.getParameter(gl.RENDERER))
	if (/WebKit/.test(renderer)) {
		const info = gl.getExtension("WEBGL_debug_renderer_info")
		if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
	}
	if (
		/SwiftShader|llvmpipe|softpipe|Software/i.test(renderer) ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		draw(0)
		return
	}

	let last = 0
	let raf = 0
	const tick = (now: number): void => {
		raf = requestAnimationFrame(tick)
		if (now - last < 33) return
		last = now
		draw(now)
	}
	new ResizeObserver(resize).observe(canvas)
	new IntersectionObserver(([entry]) => {
		if (entry?.isIntersecting) {
			if (raf === 0) raf = requestAnimationFrame(tick)
		} else {
			cancelAnimationFrame(raf)
			raf = 0
		}
	}).observe(canvas)

	/*
	 * The click swirl (ADR 0013's behaviour, kept): a click on the hero's ground sends a ripple
	 * through the gradient, and nothing ever follows the pointer. A control keeps its own click.
	 */
	const hero = canvas.closest("[data-hero]")
	hero?.addEventListener("click", (event) => {
		const target = event.target
		if (
			!(target instanceof Element) ||
			target.closest(
				"a, button, summary, code, input, textarea, select, label, [data-live], [data-phone], [data-desktop-coming-soon]",
			) !== null
		)
			return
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
