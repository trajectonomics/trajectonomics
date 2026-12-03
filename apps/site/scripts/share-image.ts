import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Resvg } from "@resvg/resvg-js"
import { shareColours } from "../src/lib/social/share-colours"
import type { ShareImage } from "../src/lib/social/share-image"
import { readDesignTokens } from "./adapters/design-tokens"
import { shareImageFonts } from "./adapters/share-fonts"
import { readShareLockup } from "./adapters/share-lockup"
import { readShareMascot } from "./adapters/share-mascot"
import { shareImageFiles } from "./share-image-cards"

/** The PNG one composed share image rasterizes to, with its own fonts and no system font. */
export function renderShareImage(image: ShareImage, fonts: readonly string[]): Uint8Array {
	const resvg = new Resvg(image.svg, {
		font: { fontFiles: [...fonts], loadSystemFonts: false, defaultFontFamily: "Aleo" },
	})
	return resvg.render().asPng()
}

/** The same render as the rasterizer's own pixels, so a test can judge the ink it laid down. */
export function renderShareImagePixels(image: ShareImage, fonts: readonly string[]) {
	const resvg = new Resvg(image.svg, {
		font: { fontFiles: [...fonts], loadSystemFonts: false, defaultFontFamily: "Aleo" },
	})
	return resvg.render()
}

/**
 * Writes one share image per page and Language, and returns the file names it wrote. The words,
 * colours and lockup all come from their one source, so no part of a picture is written twice.
 */
export async function writeShareImages(destination: string): Promise<readonly string[]> {
	const colours = shareColours(await readDesignTokens())
	const fonts = await shareImageFonts()
	await mkdir(destination, { recursive: true })
	const files = shareImageFiles(colours, await readShareLockup(), await readShareMascot())
	for (const { path: name, image } of files) {
		const png = renderShareImage(image, fonts)
		const path = join(destination, name)
		await writeFile(path, png)
		const written = Bun.file(path)
		if (!(await written.exists()) || written.size !== png.length) {
			throw new Error(`share-image: ${path} was not written in full.`)
		}
	}
	return Object.freeze(files.map((file) => file.path))
}

if (import.meta.main) {
	const destination = fileURLToPath(new URL("../public/og", import.meta.url))
	const images = await writeShareImages(destination)
	console.log(`share-image: ${images.join(", ")} in ${destination}`)
}
