import type { Page } from "@playwright/test"

/** The renderers that draw on the CPU, the set `hero-ground-loop.ts` reads too. */
const SOFTWARE = /SwiftShader|llvmpipe|softpipe|Software/i

/**
 * Make the page believe a GPU draws it, so the animated path runs on a runner whose own renderer is
 * software (CI draws on SwiftShader). It is injected before any page script runs, and it changes only
 * the renderer name, never the pixels.
 */
export async function spoofGpu(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const original = WebGLRenderingContext.prototype.getParameter
		WebGLRenderingContext.prototype.getParameter = function (
			this: WebGLRenderingContext,
			parameter: number,
		) {
			const value = original.call(this, parameter)
			return typeof value === "string" && /SwiftShader|llvmpipe|softpipe|Software/i.test(value)
				? "ANGLE (NVIDIA GeForce RTX)"
				: value
		}
	})
}

/** The renderer name the page's own ground reads, so a check knows whether it runs on a GPU. */
export async function rendererOf(page: Page): Promise<string> {
	return page.evaluate(() => {
		const gl = document.createElement("canvas").getContext("webgl")
		if (gl === null) return ""
		let renderer = String(gl.getParameter(gl.RENDERER))
		const info = /WebKit/.test(renderer) ? gl.getExtension("WEBGL_debug_renderer_info") : null
		if (info !== null) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
		return renderer
	})
}

/** Whether a renderer name is one of the CPU-drawing ones. */
export function isSoftwareRenderer(renderer: string): boolean {
	return SOFTWARE.test(renderer)
}
