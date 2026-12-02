import { join } from "node:path"
import { type Browser, chromium, type Page } from "@playwright/test"

const DIST = join(import.meta.dir, "..", "dist")
const OUT = join(import.meta.dir, "..", "public", "features")
const WIDTH = 1040,
	MAX_BYTES = 90_000

const VIEWS = [
	{ path: "/demo/fi/", file: "fi.webp", panel: "What this result says about itself" },
	{ path: "/demo/tax/", file: "tax.webp", panel: "Lower your tax" },
] as const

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

async function paneOf(page: Page, panel: string) {
	return page.evaluate((panel) => {
		const sidebar = document.querySelector("#page-menu")
		const banner = document.querySelector('[role="note"][aria-label="About this demo"]')
		if (!(sidebar instanceof HTMLElement) || !(banner instanceof HTMLElement)) {
			throw new Error("the demo has no sidebar or banner")
		}
		const h2 = [...document.querySelectorAll("h2")].find((e) => e.textContent?.trim() === panel)
		const section = h2?.closest("section")
		const bottom = section?.getBoundingClientRect().bottom ?? window.innerHeight
		const left = Math.ceil(sidebar.getBoundingClientRect().right)
		const top = Math.ceil(banner.getBoundingClientRect().bottom)
		return {
			x: left,
			y: top,
			width: Math.floor(window.innerWidth - left),
			// A card shows the view's top, its one picture, not the whole page: about 3:2, so the UI stays legible at card size.
			height: Math.min(Math.ceil(bottom + 24 - top), Math.round((window.innerWidth - left) * 0.68)),
		}
	}, panel)
}

async function shotOf(page: Page, clip: Awaited<ReturnType<typeof paneOf>>) {
	const png = await page.screenshot({ clip, fullPage: true })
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
			const blob = await new Promise<Blob | null>((resolve) =>
				canvas.toBlob(resolve, "image/webp", 0.82),
			)
			if (blob === null) throw new Error("the browser refused to encode the screenshot")
			const data = await new Promise<string>((resolve, reject) => {
				const reader = new FileReader()
				reader.onload = () => resolve(String(reader.result))
				reader.onerror = () => reject(reader.error)
				reader.readAsDataURL(blob)
			})
			return { data, width: canvas.width, height: canvas.height }
		},
		{ png: png.toString("base64"), width: WIDTH },
	)
}

type View = (typeof VIEWS)[number]

async function capture(browser: Browser, origin: string, view: View): Promise<void> {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		deviceScaleFactor: 1.5,
		colorScheme: "dark",
	})
	const page = await context.newPage()
	await page.goto(`${origin}${view.path}`, { waitUntil: "networkidle" })
	await page.waitForTimeout(1000)
	const shot = await shotOf(page, await paneOf(page, view.panel))
	await context.close()
	const bytes = Buffer.from(shot.data.slice(shot.data.indexOf(",") + 1), "base64")
	await Bun.write(join(OUT, view.file), bytes)
	const path = join("public", "features", view.file)
	console.log(`${path} ${shot.width}x${shot.height} ${bytes.length} bytes`)
	if (bytes.length > MAX_BYTES) throw new Error(`${path} is over ${MAX_BYTES} bytes.`)
}

const { server, origin } = serve()
const browser = await chromium.launch()
try {
	for (const view of VIEWS) await capture(browser, origin, view)
} finally {
	await browser.close()
	server.stop(true)
}
