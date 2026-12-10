import { join } from "node:path"
import { type Browser, chromium, type Page } from "@playwright/test"

const DIST = join(import.meta.dir, "..", "dist")
const OUT = join(import.meta.dir, "..", "public", "openjot")
const WIDTH = 824,
	HEIGHT = 1830,
	MAX_BYTES = 90_000
const LABELS = {
	th: { summary: "สรุป", budget: "งบประมาณ", info: "ข้อมูล" },
	en: { summary: "Summary", budget: "Budget", info: "Info" },
} as const
type Language = keyof typeof LABELS
type Button = keyof (typeof LABELS)["th"]
const VIEWS = Object.freeze([
	Object.freeze(["scan", "info"] as const),
	Object.freeze(["records", undefined] as const),
	Object.freeze(["summary", "summary"] as const),
	Object.freeze(["budget", "budget"] as const),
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

async function shotOf(page: Page) {
	const png = await page.screenshot()
	return page.evaluate(
		async ({ png, width }) => {
			const image = new Image()
			image.src = `data:image/png;base64,${png}`
			await image.decode()
			const canvas = document.createElement("canvas")
			const scale = Math.min(1, width / image.width)
			canvas.width = Math.round(image.width * scale)
			canvas.height = Math.round(image.height * scale)
			const context = canvas.getContext("2d")
			if (context === null) throw new Error("the page has no 2d context")
			context.drawImage(image, 0, 0, canvas.width, canvas.height)
			const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.82))
			if (blob === null) throw new Error("the browser refused to encode the screenshot")
			const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()))
			return { bytes, width: canvas.width, height: canvas.height }
		},
		{ png: png.toString("base64"), width: WIDTH },
	)
}

async function capture(
	browser: Browser,
	origin: string,
	language: Language,
	screen: string,
	button: Button | undefined,
) {
	const context = await browser.newContext({
		viewport: { width: 412, height: 915 },
		deviceScaleFactor: 2,
		colorScheme: "dark",
	})
	const page = await context.newPage()
	await page.goto(`${origin}/openjot/demo/?lang=${language}`, { waitUntil: "networkidle" })
	await page.waitForTimeout(1400)
	if (button !== undefined) {
		await page.getByRole("button", { name: LABELS[language][button], exact: true }).first().click()
		await page.waitForTimeout(1000)
	}
	const shot = await shotOf(page)
	await context.close()
	if (shot.width !== WIDTH || shot.height !== HEIGHT)
		throw new Error(
			`${screen}-${language} is ${shot.width}x${shot.height}, not ${WIDTH}x${HEIGHT}.`,
		)
	const bytes = Buffer.from(shot.bytes)
	await Bun.write(join(OUT, `${screen}-${language}.webp`), bytes)
	console.log(
		`public/openjot/${screen}-${language}.webp ${shot.width}x${shot.height} ${bytes.length} bytes`,
	)
	if (bytes.length > MAX_BYTES)
		throw new Error(`${screen}-${language}.webp is over ${MAX_BYTES} bytes.`)
}

const { server, origin } = serve()
const browser = await chromium.launch()
try {
	for (const language of ["th", "en"] as const)
		for (const [screen, button] of VIEWS) await capture(browser, origin, language, screen, button)
} finally {
	await browser.close()
	server.stop(true)
}
