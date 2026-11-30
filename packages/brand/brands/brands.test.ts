import { describe, expect, it } from "bun:test"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { lintIcon } from "../scripts/icons"
import { inspectSvg } from "../scripts/svg-safety"
import { avatarDirectory, avatarLayers } from "../src/avatars/layers"
import { AVATAR_LAYER_IDS } from "../src/avatars/names"
import { BRANDS_DIRECTORY, brands } from "../src/brands"
import { ICON_NAMES } from "../src/icons/names"
import { defineTheme } from "../src/theme/index"
import { contrastFailures, describeContrastFailure } from "../src/tokens/contrast"
import { CONTRAST_PAIRS } from "../src/tokens/contrast-pairs"
import type { Theme } from "../src/tokens/theme"

/** The files every brand must ship, relative to its folder. */
const REQUIRED_ASSETS = ["assets/svg/mark.svg", "assets/svg/favicon.svg", "assets/fonts/brand.css"]

/** What an avatar layer breaks of the file rules in the set's README. */
function avatarProblems(svg: string): readonly string[] {
	const rules: readonly (readonly [problem: string, broken: boolean])[] = [
		["canvas is not 120x240", !/^<svg [^>]*viewBox="0 0 120 240"/.test(svg)],
		["root is not aria-hidden", !/^<svg [^>]*aria-hidden="true"/.test(svg)],
		["4 KB or more", Buffer.byteLength(svg) >= 4096],
		["leaks into the page it is inlined in", /\sid=|<style\b|<title\b/.test(svg)],
		["carries text or a raster", /<text\b|<image\b|data:/.test(svg)],
		[
			"a variable outside the contract, or with no fallback",
			[...svg.matchAll(/var\([^)]*\)/g)].some(([use]) => !AVATAR_VARIABLE.test(use)),
		],
	]
	return rules.filter(([, broken]) => broken).map(([problem]) => problem)
}

const AVATAR_VARIABLE = /^var\(--avatar-(?:skin|hair|cloth-1|cloth-2),#[0-9a-f]{6}\)$/

async function loadTheme(brand: string, name: "light" | "dark"): Promise<Theme> {
	const module: { default?: unknown } = await import(join(BRANDS_DIRECTORY, brand, `${name}.ts`))
	return module.default as Theme
}

describe("brands", () => {
	it("contains at least one brand folder", () => {
		expect(brands().length).toBeGreaterThan(0)
	})

	for (const brand of brands()) {
		describe(brand, () => {
			it("has a light and a dark Theme, each named after its file and valid against the Contract", async () => {
				for (const name of ["light", "dark"] as const) {
					const theme = await loadTheme(brand, name)
					expect(theme.name).toBe(name)
					expect(defineTheme(theme).name).toBe(name)
				}
			})

			for (const name of ["light", "dark"] as const) {
				it(`meets the WCAG AA contrast floors in the ${name} Theme`, async () => {
					const theme = await loadTheme(brand, name)
					expect(contrastFailures(theme, CONTRAST_PAIRS).map(describeContrastFailure)).toEqual([])
				})
			}

			it("ships the required assets: logo mark, favicon and the fonts stylesheet", async () => {
				for (const asset of REQUIRED_ASSETS) {
					expect(await Bun.file(join(BRANDS_DIRECTORY, brand, asset)).exists()).toBe(true)
				}
			})

			it("ships exactly the icon set, and every icon passes the Slab Cut lint and safety rules", async () => {
				const directory = join(BRANDS_DIRECTORY, brand, "assets", "icons")
				const files = (await readdir(directory)).filter((file) => file.endsWith(".svg")).sort()
				expect(files).toEqual(ICON_NAMES.map((name) => `${name}.svg`).sort())
				for (const name of ICON_NAMES) {
					const svg = await readFile(join(directory, `${name}.svg`), "utf8")
					expect({ name, findings: inspectSvg(svg) }).toEqual({ name, findings: [] })
					expect({ name, problems: lintIcon(name, svg) }).toEqual({ name, problems: [] })
				}
			})

			it("resolves all 16 avatar layers, from a folder that holds nothing else", async () => {
				const files = (await readdir(avatarDirectory(brand))).filter((file) =>
					file.endsWith(".svg"),
				)
				expect(files.sort()).toEqual(AVATAR_LAYER_IDS.map((id) => `${id}.svg`).sort())
				expect(Object.keys(avatarLayers(brand))).toHaveLength(16)
			})

			it("draws every avatar layer on the shared canvas, safe to inline and under 4 KB", async () => {
				for (const [id, path] of Object.entries(avatarLayers(brand))) {
					const svg = await readFile(path, "utf8")
					expect({ id, findings: inspectSvg(svg) }).toEqual({ id, findings: [] })
					expect({ id, problems: avatarProblems(svg) }).toEqual({ id, problems: [] })
				}
			})

			it("ships only SVG assets that pass the safety rules", async () => {
				const directory = join(BRANDS_DIRECTORY, brand, "assets", "svg")
				for (const file of await readdir(directory)) {
					if (!file.endsWith(".svg")) continue
					expect({
						file,
						findings: inspectSvg(await readFile(join(directory, file), "utf8")),
					}).toEqual({
						file,
						findings: [],
					})
				}
			})
		})
	}
})
