import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

/** The blog's own pages, components, styles and modules: everything that could choose a Theme. */
const SOURCE_ROOT = join(import.meta.dir, "..")
const SOURCE = /(?<!\.test)\.(?:astro|css|svelte|ts)$/

/** The ways the dark Theme, or a Theme chosen by the device, could come back (Site ADR 0048). */
const DARK = /dark\.css|prefers-color-scheme|data-theme=["']?dark/

const sources = readdirSync(SOURCE_ROOT, { recursive: true, encoding: "utf8" }).filter((path) =>
	SOURCE.test(path),
)
const read = (path: string): string => readFileSync(join(SOURCE_ROOT, path), "utf8")

describe("the light Theme is the only Theme", () => {
	test("every page asks for it", () => {
		expect(read("layouts/Layout.astro")).toContain('<html lang={language} data-theme="light">')
	})

	test("no source loads the dark Theme or asks the device for one", () => {
		expect(sources.length).toBeGreaterThan(0)
		expect(sources.filter((path) => DARK.test(read(path)))).toEqual([])
	})

	test("the stylesheet tells the browser the page is light", () => {
		expect(read("styles/global.css")).toContain("color-scheme: light;")
		expect(read("styles/global.css")).not.toContain("color-scheme: dark")
	})
})
