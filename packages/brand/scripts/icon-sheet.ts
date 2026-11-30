/**
 * A contact sheet for the Slab Cut set: every icon at 96, 24 and 16 px in a
 * light and a dark panel, with the accent opt-in class switched on. Run with
 * `bun run icon-sheet <out.png>`; the HTML lives in a scratch directory that is
 * removed afterwards, so the only committed artefact is the screenshot.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { ICON_NAMES } from "../src/icons/names"

const ICONS_DIRECTORY = join(import.meta.dir, "..", "brands", "trajectonomics", "assets", "icons")
const OUTPUT = resolve(process.argv[2] ?? join("docs", "screenshots", "icons.png"))

/** The icon's parts, placed in a sized root that inherits the panel's ink. */
function draw(svg: string, size: number): string {
	const inner = svg
		.replace(/^<svg\b[^>]*>/, "")
		.replace(/<\/svg>\s*$/, "")
		.trim()
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor">${inner}</svg>`
}

function cell(name: string, svg: string): string {
	return `<div class="cell"><div class="large">${draw(svg, 96)}</div><div class="label">${name}</div><div class="small">${draw(svg, 24)}${draw(svg, 16)}</div></div>`
}

function panel(
	title: string,
	background: string,
	ink: string,
	accent: string,
	cells: string,
): string {
	return `<section class="panel icon-accent-on" style="background:${background};color:${ink};--ds-color-accent:${accent}"><h2>${title}</h2><div class="grid">${cells}</div></section>`
}

const STYLE = `
* { box-sizing: border-box; }
body { margin: 0; padding: 24px; background: #f5f5f5; font: 12px/1.4 system-ui, sans-serif; }
.panel { padding: 24px; margin-bottom: 24px; }
h1, h2 { font-size: 16px; font-weight: 600; margin: 0 0 16px; }
.grid { display: grid; grid-template-columns: repeat(4, 240px); gap: 16px 24px; }
.cell { display: flex; flex-direction: column; align-items: center; padding: 8px; }
.large, .small { display: flex; align-items: center; justify-content: center; }
.large { height: 104px; }
.small { gap: 24px; height: 40px; }
.label { padding: 4px 0; font-size: 12px; }
.icon-accent-on .accent { fill: var(--ds-color-accent); }
`

async function main(): Promise<void> {
	const svgs = new Map<string, string>()
	for (const name of ICON_NAMES) {
		svgs.set(name, await readFile(join(ICONS_DIRECTORY, `${name}.svg`), "utf8"))
	}
	const cells = ICON_NAMES.map((name) => cell(name, svgs.get(name) ?? "")).join("")
	const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Slab Cut icons</title><style>${STYLE}</style></head><body>
<h1>Slab Cut icons</h1>
${panel("Light", "#ffffff", "#171717", "#c2410c", cells)}
${panel("Dark", "#0a0a0a", "#f5f5f5", "#fb923c", cells)}
</body></html>`

	const scratch = await mkdtemp(join(homedir(), ".cache", "brand-icon-sheet-"))
	try {
		const page = join(scratch, "sheet.html")
		await writeFile(page, html)
		await mkdir(dirname(OUTPUT), { recursive: true })
		const chrome = Bun.spawn(
			[
				"google-chrome",
				"--headless=new",
				"--disable-gpu",
				"--hide-scrollbars",
				"--window-size=1200,10000",
				`--screenshot=${OUTPUT}`,
				pathToFileURL(page).href,
			],
			{ stdout: "ignore", stderr: "inherit" },
		)
		if ((await chrome.exited) !== 0)
			throw new Error("google-chrome failed to render the icon sheet.")
		console.log(`Wrote ${OUTPUT}`)
	} finally {
		await rm(scratch, { recursive: true, force: true })
	}
}

await main()
