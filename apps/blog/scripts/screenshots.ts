import { mkdir } from "node:fs/promises"
import { join, resolve } from "node:path"
import { chromium, type Page } from "playwright-core"
import { hubPath } from "../src/lib/hubs"
import { buildPathOf, treePath } from "../src/lib/languages"
import { BLOG_BASE } from "../src/lib/site"

/** The built assets root the Worker serves. */
const BUILD_ROOT = resolve(import.meta.dir, "..", "dist")

/** Where the committed screenshots live: one light set, the Theme every build ships. */
const OUTPUT_ROOT = resolve(import.meta.dir, "..", "docs", "screenshots")

/** The pages a Surface ticket shows, by file-name stem, at their public paths under the blog's base. */
const PAGES = Object.freeze([
	{ name: "front", path: `${BLOG_BASE}/` },
	{ name: "front-filtered", path: `${BLOG_BASE}/?type=compare` },
	{ name: "post", path: `${BLOG_BASE}/essays/one-answer-every-time/` },
	{ name: "front-th", path: treePath("th", "/") },
	{ name: "post-th", path: treePath("th", "/essays/one-answer-every-time/") },
	{ name: "post-fallback", path: `${BLOG_BASE}/essays/software-factory/` },
	{ name: "openjot-hub", path: hubPath("openjot", "en") },
	{ name: "openjot-hub-th", path: hubPath("openjot", "th") },
	{ name: "openjot-post", path: `${BLOG_BASE}/guides/budget-from-payday/` },
	{ name: "not-found", path: `${BLOG_BASE}/missing/` },
])

/** The widths every Surface ticket's evidence covers: desktop, wide and phone. */
const WIDTHS = Object.freeze([1280, 2000, 390])

/**
 * The one device scheme the evidence is captured under. Every build ships the light Theme to every
 * device (Site ADR 0048), so one light pass is the whole look.
 */
const SCHEME = "light"

/**
 * Answers a request the way Workers Static Assets does for this build under `assets.base_path`:
 * the base is stripped before the file lookup, index files resolve, and the Not-found Page answers
 * a miss or a path outside the base.
 */
async function answer(request: Request): Promise<Response> {
	const requested = new URL(request.url).pathname
	const path = buildPathOf(requested)
	if (path !== undefined) {
		const file = Bun.file(
			join(BUILD_ROOT, path === "" || path.endsWith("/") ? `${path}index.html` : path),
		)
		if (await file.exists()) return new Response(file)
	}
	return new Response(Bun.file(join(BUILD_ROOT, "404.html")), {
		status: 404,
		headers: { "content-type": "text/html; charset=utf-8" },
	})
}

/**
 * Loads the lazy images below the first screen. A full-page screenshot never scrolls,
 * so without this a Post's figures would show as blank space.
 */
async function loadEveryImage(page: Page): Promise<void> {
	await page.evaluate(async () => {
		const images = [...document.images]
		for (const image of images) image.loading = "eager"
		await Promise.all(images.map((image) => image.decode()))
	})
}

const server = Bun.serve({ port: 0, fetch: answer })
const browser = await chromium.launch()
try {
	await mkdir(join(OUTPUT_ROOT, SCHEME), { recursive: true })
	for (const width of WIDTHS) {
		const context = await browser.newContext({
			colorScheme: SCHEME,
			locale: "en-US",
			viewport: { width, height: 900 },
		})
		const page = await context.newPage()
		for (const { name, path } of PAGES) {
			await page.goto(new URL(path, server.url).href, { waitUntil: "networkidle" })
			await loadEveryImage(page)
			await page.screenshot({
				path: join(OUTPUT_ROOT, SCHEME, `${name}-${width}.png`),
				fullPage: true,
			})
		}
		await context.close()
	}
	console.log(`screenshots: ${WIDTHS.length * PAGES.length} files in ${OUTPUT_ROOT}`)
} finally {
	await browser.close()
	server.stop()
}
