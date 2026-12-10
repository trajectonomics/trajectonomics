import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

/** The Dashboard's folder, from this file in scripts/. */
const APP = join(import.meta.dir, "..")

/** A file of the app, read as text. */
function read(path: string): string {
	return readFileSync(join(APP, path), "utf8")
}

/** The brand's light Theme CSS, found through the package's own exports, as the app imports it. */
function themeCss(): string {
	return readFileSync(Bun.resolveSync("@trajectonomics/brand/current/light.css", APP), "utf8")
}

/** The value of one custom property in the light Theme's CSS. */
function token(css: string, name: string): string {
	const value = css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]
	if (value === undefined) throw new Error(`the Theme does not state --${name}`)
	return value.trim()
}

/** The light Theme's background token, read once from the Theme CSS. */
const BACKGROUND = token(themeCss(), "ds-color-background")

/** The web app manifest, as a browser reads it. */
interface Manifest {
	readonly background_color: string
	readonly theme_color: string
}

const manifest: Manifest = JSON.parse(read("public/manifest.webmanifest"))

describe("the app's head", () => {
	test("states the light Theme's background in the one theme colour and in the document", () => {
		const html = read("src/app.html")
		expect(BACKGROUND).toBe("#faf7f0")
		expect(html).toContain('<html lang="en" data-theme="light">')
		expect(html.match(/name="theme-color"/g)).toHaveLength(1)
		expect(html).toContain(`<meta name="theme-color" content="${BACKGROUND}" />`)
	})

	test("states the light Theme's background in the manifest too", () => {
		expect(manifest.theme_color).toBe(BACKGROUND)
		expect(manifest.background_color).toBe(BACKGROUND)
	})

	test("links the icon set, the touch icon and the manifest under the assets path", () => {
		const html = read("src/app.html")
		for (const link of [
			'<link rel="icon" href="%sveltekit.assets%/favicon/favicon.svg" type="image/svg+xml" />',
			'<link rel="icon" href="%sveltekit.assets%/favicon/favicon.ico" sizes="16x16 32x32 48x48" />',
			'<link rel="apple-touch-icon" href="%sveltekit.assets%/favicon/apple-touch-icon.png" />',
			'<link rel="manifest" href="%sveltekit.assets%/manifest.webmanifest" />',
		])
			expect(html).toContain(link)
	})

	test("titles a page with the product's name", () => {
		expect(read("src/app.html")).toContain("<title>Dashboard · OpenRetire</title>")
	})

	test("holds the hosted share marker exactly once", () => {
		expect(read("src/app.html").match(/<!-- hosted:share -->/g)).toHaveLength(1)
	})
})
