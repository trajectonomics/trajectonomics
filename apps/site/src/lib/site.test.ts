import { describe, expect, it } from "bun:test"
import * as site from "./site"
import {
	BLOG_PATH,
	BLOG_SITEMAP_URL,
	blogPathFor,
	DATA_PATH,
	DESKTOP_ASSET_URLS,
	DESKTOP_DOWNLOAD_URL,
	DESKTOP_RELEASE_TAG,
	DOCS_CLI_INSTALL_PATH,
	DOCS_CLI_INSTALL_URL,
	DOCS_CLI_PATH,
	DOCS_CLI_URL,
	DOCS_PATH,
	DOCS_SITEMAP_URL,
	DOCS_URL,
	FI_DEMO_COMMAND,
	FI_DEMO_DATE,
	FI_DEMO_OUTPUT,
	GITHUB_OPENJOT_URL,
	GITHUB_ORG_URL,
	GITHUB_REPO_URL,
	GITHUB_SKILLS_URL,
	SITE_BRAND_NAME,
	SITE_NAME,
	SKILLS_LICENCE_URL,
	STAR_REPOS,
} from "./site"

describe("the Site's own constants", () => {
	it("retires the install command constant, because the window prints no command", () => {
		expect(Object.hasOwn(site, "INSTALL_COMMAND")).toBe(false)
	})

	it("names the Site trajectonomics, the brand lockup's accessible name", () => {
		expect(SITE_NAME).toBe("trajectonomics")
		expect(SITE_BRAND_NAME).toBe("Trajectonomics")
	})

	it("points the skills links at the monorepo folder the Site installs from", () => {
		expect(GITHUB_SKILLS_URL).toBe(
			"https://github.com/trajectonomics/trajectonomics/tree/main/skills/customer",
		)
		expect(SKILLS_LICENCE_URL).toBe(
			"https://github.com/trajectonomics/trajectonomics/blob/main/skills/customer/LICENSE",
		)
	})

	it("keeps the footer's organisation link on the organisation", () => {
		expect(GITHUB_ORG_URL).toBe("https://github.com/trajectonomics")
	})

	it("points OpenJot's sameAs at its source folder in the monorepo", () => {
		expect(GITHUB_OPENJOT_URL).toBe(
			"https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot",
		)
	})

	it("names the one repository the header links, and its GitHub name", () => {
		expect(STAR_REPOS.map((repo) => repo.name)).toEqual(["trajectonomics/trajectonomics"])
		expect(STAR_REPOS.map((repo) => repo.repo)).toEqual(["trajectonomics"])
		expect(STAR_REPOS.map((repo) => repo.url)).toEqual([GITHUB_REPO_URL])
	})

	it("mounts the docs, blog and data sites root-relative on the Site's one host", () => {
		expect(DOCS_PATH).toBe("/docs/")
		expect(DOCS_CLI_PATH).toBe("/docs/cli/")
		expect(DOCS_CLI_INSTALL_PATH).toBe("/docs/cli/installation/")
		expect(BLOG_PATH).toBe("/blog/")
		expect(DATA_PATH).toBe("/data/")
		expect(Object.hasOwn(site, "CLI_VERSION")).toBe(false)
		expect(Object.hasOwn(site, "RELEASE_DATE")).toBe(false)
	})

	it("pins the desktop download link at the pinned release page", () => {
		expect(DESKTOP_RELEASE_TAG).toBe("desktop-v0.1.0")
		expect(DESKTOP_DOWNLOAD_URL).toBe(`${GITHUB_REPO_URL}/releases/tag/${DESKTOP_RELEASE_TAG}`)
	})

	it("names the six direct downloads of the pinned release, one per platform and package", () => {
		const version = DESKTOP_RELEASE_TAG.replace(/^desktop-v/, "")
		const base = `${GITHUB_REPO_URL}/releases/download/${DESKTOP_RELEASE_TAG}`
		expect(Object.hasOwn(site, "DESKTOP_VERSION")).toBe(false)
		expect(DESKTOP_ASSET_URLS).toEqual({
			linuxDeb: `${base}/OpenRetire_${version}_amd64.deb`,
			linuxAppImage: `${base}/OpenRetire_${version}_amd64.AppImage`,
			windowsSetup: `${base}/OpenRetire_${version}_x64-setup.exe`,
			windowsMsi: `${base}/OpenRetire_${version}_x64_en-US.msi`,
			macAppleSilicon: `${base}/OpenRetire_${version}_aarch64.dmg`,
			macIntel: `${base}/OpenRetire_${version}_x64.dmg`,
		})
	})

	it("links the blog's front page in the reader's Language Tree", () => {
		expect(blogPathFor("en")).toBe("/blog/")
		expect(blogPathFor("th")).toBe("/th/blog/")
	})

	it("states the docs pages and every sitemap in full, where a reader is away from the Site", () => {
		expect(DOCS_URL).toBe("https://trajectonomics.com/docs/")
		expect(DOCS_CLI_URL).toBe("https://trajectonomics.com/docs/cli/")
		expect(DOCS_CLI_INSTALL_URL).toBe("https://trajectonomics.com/docs/cli/installation/")
		expect(DOCS_SITEMAP_URL).toBe("https://trajectonomics.com/docs/sitemap.xml")
		expect(BLOG_SITEMAP_URL).toBe("https://trajectonomics.com/blog/sitemap.xml")
	})

	it("shows the CLI's own `traj fi` example, with the JSON flag an agent reads", () => {
		expect(FI_DEMO_COMMAND.startsWith("traj fi --scenario base ")).toBe(true)
		expect(FI_DEMO_COMMAND).toContain("--as-of")
		expect(FI_DEMO_COMMAND).toContain("--horizon")
		expect(FI_DEMO_COMMAND.endsWith("--json")).toBe(true)
	})

	it("prints the demo's output as the CLI's JSON, with one date the panel repeats", () => {
		const parsed = JSON.parse(FI_DEMO_OUTPUT.join("\n"))
		expect(parsed.fi).toEqual({ reachable: true, fiDate: FI_DEMO_DATE })
		expect(parsed.tax).toBe("not_applied")
		expect(FI_DEMO_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/)
	})
})
