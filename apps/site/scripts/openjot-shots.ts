import { join } from "node:path"
import { type Browser, chromium, type Page } from "@playwright/test"

const DIST = join(import.meta.dir, "..", "dist")
const OUT = join(import.meta.dir, "..", "public", "openjot")
const WIDTH = 824,
	MAX_BYTES = 90_000
const LABELS = {
	th: { summary: "สรุป", budget: "งบประมาณ", info: "ข้อมูล" },
	en: { summary: "Summary", budget: "Budget", info: "Info" },
} as const
type Language = keyof typeof LABELS
type Button = keyof (typeof LABELS)["th"]
type N = number
type B = Button | undefined
interface View {
	readonly screen: string
	readonly button: B
	readonly x0: N
	readonly y0: N
	readonly y0th: N | undefined
	readonly y1: N
	readonly y1th: N | undefined
}
function band(s: string, b: B, x: N, a: N, z: N, p?: N, q?: N): View {
	return Object.freeze({ screen: s, button: b, x0: x, y0: a, y1: z, y0th: p, y1th: q })
}
const VIEWS: readonly View[] = Object.freeze([
	band("scan", "info", 0, 315, 1404, 285, 1390),
	band("records", undefined, 18, 1040, 1505),
	band("summary", "summary", 0, 575, 1548),
	band("budget", "budget", 0, 450, 1208),
])

function serve() {
	const server = Bun.serve({
		port: 0,
		fetch: async (request) => {
			const path = decodeURIComponent(new URL(request.url).pathname)
			const target = join(DIST, path.endsWith("/") ? `${path}index.html` : path)
			if (!target.startsWith(DIST)) return new Response("Not found", { status: 404 })
			const file = Bun.file(target)
			if (!(await file.exists())) return new Response("Not found", { status: 404 })
			return new Response(file, { headers: { "content-type": file.type } })
		},
	})
	return { server, origin: `http://127.0.0.1:${server.port}` }
}

async function shotOf(page: Page, x0: number, y0: number, y1: number) {
	const png = await page.screenshot()
	return page.evaluate(
		async ({ png, width, x0, y0, y1 }) => {
			const image = new Image()
			image.src = `data:image/png;base64,${png}`
			await image.decode()
			const canvas = document.createElement("canvas")
			canvas.width = width - x0
			canvas.height = y1 - y0
			const context = canvas.getContext("2d")
			if (context === null) throw new Error("the page has no 2d context")
			context.drawImage(image, x0, y0, width - x0, y1 - y0, 0, 0, width - x0, y1 - y0)
			const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.82))
			if (blob === null) throw new Error("the browser refused to encode the screenshot")
			const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()))
			return { bytes, width: canvas.width, height: canvas.height }
		},
		{ png: png.toString("base64"), width: WIDTH, x0, y0, y1 },
	)
}

async function capture(browser: Browser, origin: string, language: Language, view: View) {
	const context = await browser.newContext({
		viewport: { width: 412, height: 915 },
		deviceScaleFactor: 2,
		colorScheme: "dark",
	})
	const page = await context.newPage()
	await page.goto(`${origin}/openjot/demo/?lang=${language}`, { waitUntil: "networkidle" })
	await page.waitForTimeout(1400)
	if (view.button !== undefined) {
		const name = LABELS[language][view.button]
		await page.getByRole("button", { name, exact: true }).first().click()
		await page.waitForTimeout(1000)
	}
	const y0 = language === "th" && view.y0th !== undefined ? view.y0th : view.y0
	const y1 = language === "th" && view.y1th !== undefined ? view.y1th : view.y1
	const shot = await shotOf(page, view.x0, y0, y1)
	await context.close()
	const bytes = Buffer.from(shot.bytes)
	await Bun.write(join(OUT, `${view.screen}-${language}.webp`), bytes)
	console.log(`${view.screen}-${language}.webp ${shot.width}x${shot.height} ${bytes.length}B`)
	if (bytes.length > MAX_BYTES) throw new Error(`${view.screen}-${language}.webp over the cap.`)
}

const { server, origin } = serve()
const browser = await chromium.launch()
try {
	for (const language of ["th", "en"] as const)
		for (const view of VIEWS) await capture(browser, origin, language, view)
} finally {
	await browser.close()
	server.stop(true)
}
