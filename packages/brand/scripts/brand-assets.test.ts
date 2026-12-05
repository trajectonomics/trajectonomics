import { describe, expect, it } from "bun:test"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import {
	brandAssetExportPaths,
	brandAssetSvgs,
	faviconIco,
	faviconPngs,
	faviconSvgExportPath,
} from "./brand-assets"
import { brandTypefaceExportPaths } from "./brand-typeface"

const PACKAGE_ROOT = join(import.meta.dir, "..")
const BRAND_SOURCE_SVG = join(PACKAGE_ROOT, "brands", "trajectonomics", "assets", "svg")

interface PackageManifest {
	readonly exports: Record<string, string>
}

async function packageManifest(): Promise<PackageManifest> {
	return (await Bun.file(join(PACKAGE_ROOT, "package.json")).json()) as PackageManifest
}

/** The owner's source file for one package subpath. */
async function sourceSvg(exportPath: string): Promise<string> {
	const asset = brandAssetSvgs.find((candidate) => candidate.exportPath === exportPath)
	if (asset === undefined) throw new Error(`${exportPath} is not one of the shipped SVGs`)
	return readFile(join(BRAND_SOURCE_SVG, asset.sourceName), "utf8")
}

/** The hex colours an SVG paints with, as written. */
function hexFills(svg: string): readonly string[] {
	return [...svg.matchAll(/fill="(#[0-9a-fA-F]{3,6})"/g)].map((match) => match[1] ?? "")
}

/** Perceived brightness of a `#rgb` or `#rrggbb` colour, from 0 (black) to 1 (white). */
function brightness(hex: string): number {
	const digits = hex.slice(1)
	const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join("") : digits
	const channels = [0, 2, 4].map((start) => Number.parseInt(full.slice(start, start + 2), 16))
	return channels.reduce((total, channel) => total + channel, 0) / (3 * 255)
}

/** The `d` attribute of an SVG's path: the mark's geometry, as written. */
function pathGeometry(svg: string): string {
	return svg.match(/<path[^>]*\bd="([^"]+)"/)?.[1] ?? ""
}

/** The fill an SVG's own style gives an element in the light and in the dark scheme. */
function schemeFills(svg: string, element: string): { light: string; dark: string } {
	const style = svg.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? ""
	const darkBlock = style.split("@media (prefers-color-scheme:dark){")[1] ?? ""
	const fill = (block: string): string =>
		block.match(new RegExp(`${element}\\{fill:(#[0-9a-fA-F]{3,6})\\}`))?.[1] ?? ""
	return { light: fill(style), dark: fill(darkBlock) }
}

describe("Brand Asset manifest", () => {
	it("serves every brand's files through the brands and current export patterns", async () => {
		const manifest = await packageManifest()

		expect(manifest.exports["./brands/*"]).toBe("./dist/brands/*")
		expect(manifest.exports["./current/*"]).toBe("./dist/current/*")
		expect(manifest.exports["./logo/mark.svg"]).toBeUndefined()
	})

	it("derives every favicon raster from the favicon SVG it ships", () => {
		expect(brandAssetSvgs.map((asset) => asset.exportPath)).toContain(faviconSvgExportPath)
		expect(faviconSvgExportPath).toBe("./favicon/favicon.svg")
		expect(faviconPngs.map((png) => png.sizePx)).toEqual([180, 192, 512])
		expect(faviconIco.sizesPx).toEqual([16, 32, 48])
	})

	it("declares every export path once", () => {
		expect(new Set([...brandAssetExportPaths, ...brandTypefaceExportPaths]).size).toBe(
			brandAssetExportPaths.length + brandTypefaceExportPaths.length,
		)
	})
	it("names a source file the owner supplied for every SVG it ships", async () => {
		const sources = await readdir(BRAND_SOURCE_SVG)

		for (const asset of brandAssetSvgs) {
			expect(sources).toContain(asset.sourceName)
		}
	})

	it("leaves the inline variants to the surrounding text colour", async () => {
		for (const exportPath of ["./logo/mark.svg", "./logo/wordmark.svg"]) {
			const svg = await sourceSvg(exportPath)
			expect({ exportPath, currentColor: svg.includes("currentColor") }).toEqual({
				exportPath,
				currentColor: true,
			})
			expect({ exportPath, fills: hexFills(svg) }).toEqual({ exportPath, fills: [] })
		}
	})

	it("keeps the on-light variants dark and the on-dark variants light", async () => {
		for (const exportPath of ["./logo/mark-on-light.svg", "./logo/wordmark-on-light.svg"]) {
			for (const fill of hexFills(await sourceSvg(exportPath))) {
				expect({ exportPath, fill, dark: brightness(fill) < 0.5 }).toEqual({
					exportPath,
					fill,
					dark: true,
				})
			}
		}
		for (const exportPath of ["./logo/mark-on-dark.svg", "./logo/wordmark-on-dark.svg"]) {
			for (const fill of hexFills(await sourceSvg(exportPath))) {
				expect({ exportPath, fill, light: brightness(fill) > 0.5 }).toEqual({
					exportPath,
					fill,
					light: true,
				})
			}
		}
	})

	it("lets the favicon SVG follow the reader's colour scheme", async () => {
		expect(await sourceSvg(faviconSvgExportPath)).toContain("prefers-color-scheme")
	})

	it("draws the tiled mark and the favicon on a real rect of radius 6/40 of the size", async () => {
		for (const exportPath of ["./logo/mark-tile.svg", faviconSvgExportPath]) {
			const svg = await sourceSvg(exportPath)
			const viewBox = Number(svg.match(/viewBox="0 0 (\d+) (\d+)"/)?.[1])
			const rect = svg.match(/<rect([^>]*)\/>/)?.[1] ?? ""
			const rx = Number(rect.match(/\brx="([\d.]+)"/)?.[1])

			expect({ exportPath, viewBox, rx, expected: (viewBox * 6) / 40 }).toEqual({
				exportPath,
				viewBox,
				rx,
				expected: (viewBox * 6) / 40,
			})
			expect(rect).toContain(`width="${viewBox}"`)
			expect(rect).toContain(`height="${viewBox}"`)
		}
	})

	it("keeps the tiled mark's silhouette exactly the plain mark's", async () => {
		const mark = await sourceSvg("./logo/mark.svg")
		const tile = await sourceSvg("./logo/mark-tile.svg")

		expect(pathGeometry(tile)).toBe(pathGeometry(mark))
		expect(pathGeometry(tile)).not.toBe("")
	})

	it("keeps the favicon's mark geometry exactly as the owner drew it", async () => {
		expect(pathGeometry(await sourceSvg(faviconSvgExportPath))).toBe(
			"M120.7 288.0A96.0 96.0 0 0 1 216.7 192.0L555.8 192.0A27.4 27.4 0 0 1 575.2 238.8L438.0 376.0A27.4 27.4 0 0 1 418.6 384.0L216.7 384.0A96.0 96.0 0 0 1 120.7 288.0ZM384.0 832.0A96.0 96.0 0 0 0 480.0 928.0L480.0 928.0A96.0 96.0 0 0 0 576.0 832.0L576.0 636.7A82.3 82.3 0 0 1 600.1 578.5L799.0 379.6A13.7 13.7 0 0 1 818.4 379.6L861.9 423.0A30.2 30.2 0 0 0 913.3 403.8L931.8 143.2A24.7 24.7 0 0 0 905.5 116.9L644.9 135.4A30.2 30.2 0 0 0 625.7 186.8L669.1 230.2A13.7 13.7 0 0 1 669.1 249.6L464.3 454.4A274.3 274.3 0 0 0 384.0 648.4Z",
		)
	})

	it("paints each tile at the built-in Themes' primary pair, swapped for the dark scheme", async () => {
		const roles = {
			tile: { light: "#171717", dark: "#e5e5e5" },
			mark: { light: "#fafafa", dark: "#171717" },
		}

		for (const exportPath of ["./logo/mark-tile.svg", faviconSvgExportPath]) {
			const svg = await sourceSvg(exportPath)
			const fills = { tile: schemeFills(svg, "rect"), mark: schemeFills(svg, "path") }

			expect({ exportPath, ...fills }).toEqual({ exportPath, ...roles })
		}
	})

	it("keeps the owner's licence beside the art it governs", async () => {
		const assets = join(PACKAGE_ROOT, "brands", "trajectonomics", "assets")

		expect(await Bun.file(join(assets, "NOTICE")).exists()).toBe(true)
		expect(await Bun.file(join(assets, "fonts", "NOTICE")).exists()).toBe(true)
	})

	it("ships every Brand Typeface family's OFL licence text beside its woff2 files", async () => {
		const fonts = join(PACKAGE_ROOT, "brands", "trajectonomics", "assets", "fonts")
		const oflLicences = [
			"INTER-OFL-1.1.txt",
			"ALEO-OFL-1.1.txt",
			"AZERET-MONO-OFL-1.1.txt",
			"IBM-PLEX-SANS-THAI-OFL-1.1.txt",
		]

		for (const licence of oflLicences) {
			expect(await Bun.file(join(fonts, licence)).exists()).toBe(true)
		}
	})
})
