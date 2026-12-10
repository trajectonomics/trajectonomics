import { describe, expect, it } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import darkTheme from "../brands/trajectonomics/dark"
import lightTheme from "../brands/trajectonomics/light"
import { AVATAR_LAYER_IDS } from "../src/avatars/names"
import { ICON_NAMES } from "../src/icons/names"
import { themeToCss } from "../src/theme/index"
import { assertBrandExists, buildBrands, selectedBrand, writeBrand } from "./build"
import { buildIcons } from "./build-icons"

const PACKAGE_ROOT = join(import.meta.dir, "..")
const TRAJECTONOMICS = join(PACKAGE_ROOT, "brands", "trajectonomics")

describe("brand build", () => {
	it("writes the light and dark Theme CSS that themeToCss emits for the brand's Themes", async () => {
		const output = await mkdtemp(join(tmpdir(), "brand-build-"))
		try {
			await writeBrand(TRAJECTONOMICS, output)
			expect(await readFile(join(output, "light.css"), "utf8")).toBe(themeToCss(lightTheme))
			expect(await readFile(join(output, "dark.css"), "utf8")).toBe(themeToCss(darkTheme))
			expect(await Bun.file(join(output, "logo", "mark.svg")).exists()).toBe(true)
			expect(await Bun.file(join(output, "fonts", "inter.css")).exists()).toBe(true)
			expect(await Bun.file(join(output, "fonts", "thai.css")).exists()).toBe(true)
			expect(await Bun.file(join(output, "icons.d.mts")).exists()).toBe(true)
			for (const id of AVATAR_LAYER_IDS) {
				expect(await readFile(join(output, "avatars", `${id}.svg`), "utf8")).toBe(
					await readFile(join(TRAJECTONOMICS, "assets", "avatars", `${id}.svg`), "utf8"),
				)
			}
			const module: { ICONS: Record<string, readonly [string, Record<string, string>][]> } =
				await import(pathToFileURL(join(output, "icons.mjs")).href)
			expect(Object.keys(module.ICONS)).toEqual([...ICON_NAMES])
			expect(module.ICONS["house"]?.some(([, attrs]) => attrs["class"] === "accent")).toBe(true)
		} finally {
			await rm(output, { recursive: true, force: true })
		}
	})

	it("selects the default brand when BRAND is unset or empty", () => {
		expect(selectedBrand({})).toBe("trajectonomics")
		expect(selectedBrand({ BRAND: "" })).toBe("trajectonomics")
		expect(selectedBrand({ BRAND: "acme" })).toBe("acme")
	})

	it("fails with the list of brands when BRAND names no brand folder", () => {
		expect(() => assertBrandExists("nope", ["trajectonomics", "acme"])).toThrow(
			"BRAND=nope is not a brand",
		)
	})

	it("mirrors the selected brand into dist/current and copies the shared stylesheets", async () => {
		const dist = await mkdtemp(join(tmpdir(), "brand-dist-"))
		try {
			await buildBrands(PACKAGE_ROOT, "trajectonomics", dist)
			expect(await readFile(join(dist, "current", "light.css"), "utf8")).toBe(
				themeToCss(lightTheme),
			)
			expect(await readFile(join(dist, "tailwind.css"), "utf8")).toBe(
				await readFile(join(PACKAGE_ROOT, "tailwind.css"), "utf8"),
			)
			expect(await readFile(join(dist, "header.css"), "utf8")).toBe(
				await readFile(join(PACKAGE_ROOT, "header.css"), "utf8"),
			)
			expect(await readFile(join(dist, "header-menu.css"), "utf8")).toBe(
				await readFile(join(PACKAGE_ROOT, "header-menu.css"), "utf8"),
			)
			expect(await Bun.file(join(dist, "typography.css")).exists()).toBe(true)
			expect(await Bun.file(join(dist, "header.css")).exists()).toBe(true)
			expect(await Bun.file(join(dist, "header-menu.css")).exists()).toBe(true)
			expect(await Bun.file(join(dist, "icons.css")).exists()).toBe(true)
			expect(await Bun.file(join(dist, "avatars.css")).exists()).toBe(true)
			expect(await Bun.file(join(dist, "current", "avatars", "child.svg")).exists()).toBe(true)
			expect(await Bun.file(join(dist, "current", "icons.mjs")).exists()).toBe(true)
		} finally {
			await rm(dist, { recursive: true, force: true })
		}
	})

	it("fails with the exact set when a brand's icons miss a name or add a file", async () => {
		const root = await mkdtemp(join(tmpdir(), "brand-icons-"))
		try {
			const icons = join(root, "assets", "icons")
			await mkdir(icons, { recursive: true })
			await cp(join(TRAJECTONOMICS, "assets", "icons"), icons, { recursive: true })
			await rm(join(icons, "plus.svg"))
			await expect(buildIcons(icons, join(root, "dist"))).rejects.toThrow(
				"must ship exactly the icon set: missing plus",
			)
			await writeFile(
				join(icons, "plus.svg"),
				await readFile(join(TRAJECTONOMICS, "assets", "icons", "plus.svg")),
			)
			await writeFile(join(icons, "extra.svg"), '<svg viewBox="0 0 24 24"/>')
			await expect(buildIcons(icons, join(root, "dist"))).rejects.toThrow(
				"must ship exactly the icon set: missing none; extra extra",
			)
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})

	it("fails with the file path when one icon breaks the lint", async () => {
		const root = await mkdtemp(join(tmpdir(), "brand-icons-"))
		try {
			const icons = join(root, "assets", "icons")
			await mkdir(icons, { recursive: true })
			await cp(join(TRAJECTONOMICS, "assets", "icons"), icons, { recursive: true })
			await writeFile(
				join(icons, "plus.svg"),
				'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path stroke="red" d="M11 4H13V11H20V13H13V20H11V13H4V11H11Z"/></svg>',
			)
			await expect(buildIcons(icons, join(root, "dist"))).rejects.toThrow(
				`${join(icons, "plus.svg")} breaks the Slab Cut spec: attr stroke`,
			)
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})
})
