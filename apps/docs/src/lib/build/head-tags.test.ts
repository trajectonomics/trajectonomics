import { describe, expect, test } from "bun:test"
import { pageShare } from "../head-tags"
import { PORTAL_ORIGIN } from "../site"
import type { BuiltFile } from "./built-files"
import { checkHeadTags } from "./head-tags"

/** The head a built page states for `url` in `lang`, as the layout writes it from the page's share. */
function head(url: string, title: string, description?: string, lang = "en"): string {
	const share = pageShare(url.slice(PORTAL_ORIGIN.length) || "/", title, description, lang)
	return [
		`<title>${share.title}</title>`,
		description === undefined ? "" : `<meta name="description" content="${description}">`,
		`<link rel="canonical" href="${share.url}">`,
		...share.alternates.map(
			(alternate) =>
				`<link rel="alternate" hreflang="${alternate.hreflang}" href="${alternate.href}">`,
		),
		`<meta property="og:title" content="${share.title}">`,
		`<meta property="og:description" content="${share.description}">`,
		`<meta property="og:url" content="${share.url}">`,
		'<meta property="og:type" content="website">',
		'<meta property="og:site_name" content="Trajectonomics Docs">',
		`<meta property="og:locale" content="${share.locale}">`,
		share.alternateLocale === undefined
			? ""
			: `<meta property="og:locale:alternate" content="${share.alternateLocale}">`,
		`<meta property="og:image" content="${share.image}">`,
		'<meta property="og:image:width" content="1200">',
		'<meta property="og:image:height" content="630">',
		'<meta property="og:image:type" content="image/png">',
		'<meta name="twitter:card" content="summary_large_image">',
		`<meta name="twitter:image" content="${share.image}">`,
	].join("")
}

/** A built page whose head is `headHtml` around its body, in `lang`. */
function page(path: string, headHtml: string, lang = "en"): BuiltFile {
	return {
		path,
		content: `<!doctype html><html lang="${lang}"><head>${headHtml}</head><body><main></main></body></html>`,
	}
}

const LANDING = page("index.html", head(`${PORTAL_ORIGIN}/`, "Trajectonomics Docs", "Landing."))
const DEEP = page(
	"cli/install/index.html",
	head(`${PORTAL_ORIGIN}/cli/install/`, "Install the CLI", "How to install traj."),
)
const ENGLISH_TWIN = page(
	"cli/tax-season-2026/index.html",
	head(
		`${PORTAL_ORIGIN}/cli/tax-season-2026/`,
		"Estimate your 2026 tax with your agent",
		"Tell your agent your 2026 income.",
	),
)
const THAI_TWIN = page(
	"cli/tax-season-2026-th/index.html",
	head(
		`${PORTAL_ORIGIN}/cli/tax-season-2026-th/`,
		"ประมาณภาษีปี 2569 กับ AI agent ของคุณ",
		"บอกเงินได้และค่าลดหย่อนของคุณ",
		"th",
	),
	"th",
)

function codesOf(files: readonly BuiltFile[]): readonly string[] {
	return checkHeadTags(files).map((failure) => failure.code)
}

describe("the canonical link and share tags of the built Docs Portal", () => {
	test("the landing page and a deep page state the canonical and every Open Graph and X tag", () => {
		expect(codesOf([LANDING, DEEP])).toEqual([])
	})

	test("both copies of the tax-season pair state their locale, image and alternates", () => {
		expect(codesOf([ENGLISH_TWIN, THAI_TWIN])).toEqual([])
	})

	test("a deep page with no canonical link is reported as HEAD_TAG_MISSING", () => {
		const content = DEEP.content.replace(/<link rel="canonical"[^>]*>/, "")

		expect(codesOf([{ ...DEEP, content }])).toEqual(["HEAD_TAG_MISSING"])
	})

	test("a page whose canonical names another page is reported as HEAD_TAG_MISMATCH", () => {
		const content = DEEP.content.replace(`${PORTAL_ORIGIN}/cli/install/`, `${PORTAL_ORIGIN}/cli/`)
		const failures = checkHeadTags([{ ...DEEP, content }])

		expect(failures.map((failure) => failure.code)).toEqual(["HEAD_TAG_MISMATCH"])
		expect(failures[0]?.message).toContain("canonical")
	})

	test("a landing page with no X card is reported as HEAD_TAG_MISSING", () => {
		const content = LANDING.content.replace(
			'<meta name="twitter:card" content="summary_large_image">',
			"",
		)

		expect(codesOf([{ ...LANDING, content }])).toEqual(["HEAD_TAG_MISSING"])
	})

	test("an og:title that differs from the page title is reported as HEAD_TAG_MISMATCH", () => {
		const content = DEEP.content.replace(
			'og:title" content="Install the CLI · Trajectonomics Docs"',
			'og:title" content="Other"',
		)

		expect(codesOf([{ ...DEEP, content }])).toEqual(["HEAD_TAG_MISMATCH"])
	})

	test("a bare title with no Portal name after it is reported as HEAD_TAG_MISMATCH", () => {
		const content = DEEP.content.replace(
			"<title>Install the CLI · Trajectonomics Docs</title>",
			"<title>Install the CLI</title>",
		)
		const failures = checkHeadTags([{ ...DEEP, content }])

		expect(failures.map((failure) => failure.code)).toEqual(["HEAD_TAG_MISMATCH"])
		expect(failures[0]?.message).toContain("title")
	})

	test("a Thai twin with no og:locale:alternate is reported as HEAD_TAG_MISSING", () => {
		const content = THAI_TWIN.content.replace(/<meta property="og:locale:alternate"[^>]*>/, "")

		expect(codesOf([{ ...THAI_TWIN, content }])).toEqual(["HEAD_TAG_MISSING"])
	})

	test("a Thai twin stating the English locale is reported as HEAD_TAG_MISMATCH", () => {
		const content = THAI_TWIN.content.replace(
			'og:locale" content="th_TH"',
			'og:locale" content="en_US"',
		)
		const failures = checkHeadTags([{ ...THAI_TWIN, content }])

		expect(failures.map((failure) => failure.code)).toEqual(["HEAD_TAG_MISMATCH"])
		expect(failures[0]?.message).toContain("og:locale")
	})

	test("an English twin with no Thai alternate is reported as HEAD_TAG_MISSING", () => {
		const content = ENGLISH_TWIN.content.replace(/<link rel="alternate" hreflang="th"[^>]*>/, "")

		expect(codesOf([{ ...ENGLISH_TWIN, content }])).toEqual(["HEAD_TAG_MISSING"])
	})

	test("a page advertising an alternate it has no copy for is reported as HEAD_TAG_MISMATCH", () => {
		const fr = `<link rel="alternate" hreflang="fr" href="${PORTAL_ORIGIN}/cli/install/">`
		const content = DEEP.content.replace("</head>", `${fr}</head>`)

		expect(codesOf([{ ...DEEP, content }])).toEqual(["HEAD_TAG_MISMATCH"])
	})

	test("the 404 page is no reader page and states none of the tags", () => {
		const notFound = page("404.html", "<title>Page not found</title>")

		expect(codesOf([notFound])).toEqual([])
	})
})
