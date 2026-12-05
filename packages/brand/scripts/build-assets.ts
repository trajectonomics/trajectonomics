/**
 * Writes the packages/assets `dist` directory: the owner's SVG sources, the
 * favicon rasters derived from the favicon SVG, and the Brand Typeface's woff2
 * files with their generated `@font-face` stylesheets. Run with `bun run build`.
 */
import { mkdir, readdir, readFile, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
	brandAssetSvgs,
	distPath,
	faviconIco,
	faviconPngs,
	faviconSvgExportPath,
} from "./brand-assets"
import {
	brandFontSubsets,
	brandStylesheets,
	brandTypefaceStylesheet,
	brandTypefaceStylesheetExportPath,
	brandTypefaceSubsets,
	thaiStylesheet,
	thaiStylesheetExportPath,
} from "./brand-typeface"
import { packIco } from "./raster"
import { rasteriseSvgToPng } from "./rasterise"
import { inspectSvg } from "./svg-safety"

/** Where the brand sources and the package's build output live. */
export interface BuildAssetsOptions {
	/** The directory that holds the owner's SVG sources. */
	readonly sourceDirectory: string
	/** The directory that holds the vendored Brand Typeface woff2 files. */
	readonly fontsDirectory: string
	/** The brand's Mascot Poses, when it ships them; a brand without the folder builds unchanged. */
	readonly mascotDirectory?: string
	/** The directory to write; it is replaced, so a stale file cannot ship. */
	readonly outputDirectory: string
}

/** The `.webp` Mascot Poses in a brand's mascot folder, or none when the folder is absent. */
async function mascotPoses(directory: string): Promise<readonly string[]> {
	try {
		const entries = await readdir(directory)
		return entries.filter((name) => name.endsWith(".webp")).sort()
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return []
		throw error
	}
}

async function writeAsset(
	outputDirectory: string,
	exportPath: string,
	contents: string | Uint8Array,
): Promise<void> {
	const path = join(outputDirectory, distPath(exportPath))
	await mkdir(dirname(path), { recursive: true })
	await Bun.write(path, contents)
}

/** Writes each checked-in brand stylesheet, and the Thai-only stylesheet generated from brand.css. */
async function writeBrandStylesheets(
	fontsDirectory: string,
	outputDirectory: string,
): Promise<void> {
	for (const stylesheet of brandStylesheets) {
		const css = await readFile(join(fontsDirectory, stylesheet.sourceName), "utf8")
		await writeAsset(outputDirectory, stylesheet.exportPath, css)
		// The Thai-only stylesheet sits beside brand.css, generated from the same checked-in source, so
		// an app that keeps Latin on the system stack emits only the three Thai woff2 files.
		if (stylesheet.sourceName === "brand.css") {
			await writeAsset(outputDirectory, thaiStylesheetExportPath, thaiStylesheet(css))
		}
	}
}

/** Writes every Brand Asset and the Brand Typeface, failing on an SVG the safety rules reject. */
export async function buildAssets({
	sourceDirectory,
	fontsDirectory,
	mascotDirectory,
	outputDirectory,
}: BuildAssetsOptions): Promise<void> {
	await rm(outputDirectory, { recursive: true, force: true })

	for (const asset of brandAssetSvgs) {
		const svg = await readFile(join(sourceDirectory, asset.sourceName), "utf8")
		const findings = inspectSvg(svg)
		if (findings.length > 0) {
			const rules = findings.map((finding) => finding.rule).join(", ")
			throw new Error(`${asset.sourceName} cannot ship as a Brand Asset: ${rules}`)
		}
		await writeAsset(outputDirectory, asset.exportPath, svg)
	}

	// The rasters derive from the SVG as it ships, so a consumer's PNG fallback
	// and its SVG favicon can never disagree.
	const faviconSvg = await readFile(join(outputDirectory, distPath(faviconSvgExportPath)), "utf8")
	for (const png of faviconPngs) {
		await writeAsset(
			outputDirectory,
			png.exportPath,
			await rasteriseSvgToPng(faviconSvg, png.sizePx),
		)
	}

	const icoImages = []
	for (const sizePx of faviconIco.sizesPx) {
		icoImages.push({ sizePx, png: await rasteriseSvgToPng(faviconSvg, sizePx) })
	}
	await writeAsset(outputDirectory, faviconIco.exportPath, packIco(icoImages))

	// The Brand Typeface ships as the vendored woff2 bytes plus the stylesheet
	// generated from the same data, so the CSS can never drift from the files.
	for (const subset of [...brandTypefaceSubsets, ...brandFontSubsets]) {
		await writeAsset(
			outputDirectory,
			subset.exportPath,
			await readFile(join(fontsDirectory, subset.sourceName)),
		)
	}
	await writeBrandStylesheets(fontsDirectory, outputDirectory)
	await writeAsset(outputDirectory, brandTypefaceStylesheetExportPath, brandTypefaceStylesheet())

	// The Mascot Poses are optional: a brand without the folder ships none, and one with it
	// ships every pose byte-identical to the owner's cut-out.
	if (mascotDirectory !== undefined) {
		for (const pose of await mascotPoses(mascotDirectory)) {
			await writeAsset(
				outputDirectory,
				`./mascot/${pose}`,
				await readFile(join(mascotDirectory, pose)),
			)
		}
	}
}

if (import.meta.main) {
	await buildAssets({
		sourceDirectory: fileURLToPath(new URL("../brands/trajectonomics/assets/svg", import.meta.url)),
		fontsDirectory: fileURLToPath(new URL("../fonts", import.meta.url)),
		mascotDirectory: fileURLToPath(
			new URL("../brands/trajectonomics/assets/mascot", import.meta.url),
		),
		outputDirectory: fileURLToPath(new URL("../dist", import.meta.url)),
	})
}
