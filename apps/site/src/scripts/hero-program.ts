/**
 * The hero ground's one GL program (ADR 0044): a full-screen triangle and the fragment shader read
 * from the inert template. It is built again after a lost context is restored, which is why it is a
 * function of its own rather than setup code inside the loop.
 */
const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"

/** The uniforms, in the order the loop sets them. */
const UNIFORMS = ["r", "w", "c", "k", "f"] as const

/**
 * Compile, link and bind the program, and return its uniform locations. A shader that fails to build
 * returns null, which leaves the CSS ground showing, never a black canvas.
 */
export function buildProgram(
	gl: WebGLRenderingContext,
	fragment: string,
): (WebGLUniformLocation | null)[] | null {
	// A context lost again before the restore's rebuild returns null objects; wait for the next restore.
	if (gl.isContextLost()) return null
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
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
	gl.useProgram(program)
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
	gl.enableVertexAttribArray(0)
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
	return UNIFORMS.map((name) => gl.getUniformLocation(program, name))
}
