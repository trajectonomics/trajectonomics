/**
 * A contact sheet for the avatar layers: every body in every outfit, with the child and the
 * elder, at full size on the light Theme and at 56px on both. Run with
 * `bun run avatar-sheet [out.png]` (`BRAND` picks the brand, `CHROME` the browser binary). The
 * HTML lives in a scratch directory that is removed afterwards.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import darkTheme from "../brands/trajectonomics/dark"
import lightTheme from "../brands/trajectonomics/light"
import { themeToCss } from "../src/theme/index"
import { avatarSheetHtml, SHEET_HEIGHT, SHEET_WIDTH } from "./avatar-sheet-html"
import { selectedBrand } from "./build"

const OUTPUT = resolve(process.argv[2] ?? join("docs", "screenshots", "avatars.png"))
const STYLESHEET = join(import.meta.dir, "..", "avatars.css")

async function main(): Promise<void> {
	const themes = themeToCss(lightTheme) + themeToCss(darkTheme)
	const css = themes + (await readFile(STYLESHEET, "utf8"))
	const html = await avatarSheetHtml(selectedBrand(), css)
	const scratch = await mkdtemp(join(homedir(), ".cache", "brand-avatar-sheet-"))
	try {
		const page = join(scratch, "sheet.html")
		await writeFile(page, html)
		await mkdir(dirname(OUTPUT), { recursive: true })
		const chrome = Bun.spawn(
			[
				process.env["CHROME"] ?? "google-chrome",
				"--headless=new",
				"--disable-gpu",
				// The page is our own file; a Playwright Chromium has no setuid sandbox to start with.
				"--no-sandbox",
				"--hide-scrollbars",
				`--window-size=${SHEET_WIDTH},${SHEET_HEIGHT}`,
				`--screenshot=${OUTPUT}`,
				pathToFileURL(page).href,
			],
			{ stdout: "ignore", stderr: "ignore" },
		)
		if ((await chrome.exited) !== 0) throw new Error("The browser failed to render the sheet.")
		console.log(`Wrote ${OUTPUT}`)
	} finally {
		await rm(scratch, { recursive: true, force: true })
	}
}

await main()
