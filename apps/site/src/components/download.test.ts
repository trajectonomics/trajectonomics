import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import { LANGUAGES, languageEntry } from "../lib/language/languages"
import { DESKTOP_ASSET_URLS, DESKTOP_DOWNLOAD_URL } from "../lib/site"
import Download from "./Download.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute, withClass } from "./testing/scan"

describe("the download section in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`carries one h2 and no deeper heading, so a platform name is plain text (${language})`, async () => {
			const page = scanComponent(await renderComponent(Download, { dictionary }))
			expect(headings(page).map((element) => element.tag)).toEqual(["h2"])
			const h2 = elementsByTag(page, "h2")[0]
			if (h2 === undefined) throw new Error("the section rendered no h2")
			expect(textOf(page, h2)).toBe(dictionary.downloadHeading)
			expect(withAttribute(page, "id", "download")).toHaveLength(1)
		})

		it(`offers the six direct downloads, one card per platform (${language})`, async () => {
			const page = scanComponent(await renderComponent(Download, { dictionary }))
			const platforms = withClass(page, "download-platform")
			expect(platforms.map((group) => group.attributes["data-platform"])).toEqual([
				"linux",
				"windows",
				"macos",
			])
			expect(withClass(page, "download-platform-name").map((name) => textOf(page, name))).toEqual([
				dictionary.downloadPlatformLinux,
				dictionary.downloadPlatformWindows,
				dictionary.downloadPlatformMacos,
			])
			expect(withClass(page, "download-note").map((note) => textOf(page, note))).toEqual([
				dictionary.downloadLinuxNote,
				dictionary.downloadWindowsNote,
				dictionary.downloadMacNote,
			])
			const downloads = elementsByTag(page, "a").filter((anchor) =>
				anchor.attributes["href"]?.includes("/releases/download/"),
			)
			expect(downloads.map((anchor) => anchor.attributes["href"])).toEqual([
				DESKTOP_ASSET_URLS.linuxDeb,
				DESKTOP_ASSET_URLS.linuxAppImage,
				DESKTOP_ASSET_URLS.windowsSetup,
				DESKTOP_ASSET_URLS.windowsMsi,
				DESKTOP_ASSET_URLS.macAppleSilicon,
				DESKTOP_ASSET_URLS.macIntel,
			])
			expect(downloads.map((anchor) => textOf(page, anchor))).toEqual([
				dictionary.downloadLinuxDeb,
				dictionary.downloadLinuxAppImage,
				dictionary.downloadWindowsSetup,
				dictionary.downloadWindowsMsi,
				dictionary.downloadMacAppleSilicon,
				dictionary.downloadMacIntel,
			])
			// One primary per card carries closing-primary, which download.css fills only on the
			// recommended group; the second download of each card stays outlined.
			expect(
				platforms.map(
					(group) =>
						elementsByTag(page, "a").filter(
							(anchor) =>
								anchor.ancestors.includes(group) &&
								(anchor.attributes["class"] ?? "").includes("closing-primary"),
						).length,
				),
			).toEqual([1, 1, 1])
		})

		it(`carries the badge the highlight script reveals, and no group marked yet (${language})`, async () => {
			const html = await renderComponent(Download, { dictionary })
			const page = scanComponent(html)
			expect(withClass(page, "download-badge").map((badge) => textOf(page, badge))).toEqual([
				dictionary.downloadForYourSystem,
				dictionary.downloadForYourSystem,
				dictionary.downloadForYourSystem,
			])
			expect(withAttribute(page, "data-recommended")).toEqual([])
			// The script that marks the visitor's group is inline, and never throws: links work without it.
			expect(html).toContain("data-recommended")
			expect(html).toContain("userAgentData")
		})

		it(`links to the release page with a plain checksum sentence (${language})`, async () => {
			const page = scanComponent(await renderComponent(Download, { dictionary }))
			const verify = withClass(page, "download-verify")
			expect(verify).toHaveLength(1)
			const [line] = verify
			if (line === undefined) throw new Error("the section rendered no verify line")
			const links = elementsByTag(page, "a").filter((anchor) => anchor.ancestors.includes(line))
			expect(links.map((anchor) => anchor.attributes["href"])).toEqual([DESKTOP_DOWNLOAD_URL])
			expect(links.map((anchor) => textOf(page, anchor))).toEqual([dictionary.downloadAllDownloads])
			expect(textOf(page, line)).toContain(dictionary.downloadVerify)
			expect(textOf(page, line)).not.toContain("attestation")
			expect(elementsByTag(page, "code")).toEqual([])
		})
	}
})
