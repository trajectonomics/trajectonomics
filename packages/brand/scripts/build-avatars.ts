/**
 * Copies one avatar set into a brand's output folder. The set must be exactly the closed list
 * of layer files, and each must pass the SVG safety rules, before anything is written.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { AVATAR_LAYER_IDS } from "../src/avatars/names"
import { inspectSvg } from "./svg-safety"

/** Fails with the missing and extra files when a folder is not exactly the set. */
async function assertLayerFiles(directory: string): Promise<void> {
	const files = (await readdir(directory)).filter((file) => file.endsWith(".svg")).sort()
	const expected = AVATAR_LAYER_IDS.map((id) => `${id}.svg`)
	const missing = expected.filter((file) => !files.includes(file))
	const extra = files.filter((file) => !expected.includes(file))
	if (missing.length === 0 && extra.length === 0) return
	throw new Error(
		`${directory} must ship exactly the avatar layers: missing ${missing.join(", ") || "none"}; extra ${extra.join(", ") || "none"}.`,
	)
}

/** Reads and checks one avatar set, then writes it into `outputDirectory`. */
export async function buildAvatars(
	avatarsDirectory: string,
	outputDirectory: string,
): Promise<void> {
	await assertLayerFiles(avatarsDirectory)
	const layers: (readonly [file: string, svg: string])[] = []
	for (const id of AVATAR_LAYER_IDS) {
		const file = join(avatarsDirectory, `${id}.svg`)
		const svg = await readFile(file, "utf8")
		const unsafe = inspectSvg(svg).map((finding) => finding.rule)
		if (unsafe.length > 0) {
			throw new Error(`${file} cannot ship as an avatar layer: ${unsafe.join(", ")}.`)
		}
		layers.push([`${id}.svg`, svg])
	}
	await mkdir(outputDirectory, { recursive: true })
	for (const [file, svg] of layers) await writeFile(join(outputDirectory, file), svg)
}
