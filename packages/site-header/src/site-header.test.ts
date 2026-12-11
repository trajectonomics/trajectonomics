import { describe, expect, test } from "bun:test"
import { experimental_AstroContainer as AstroContainer } from "astro/container"
import LanguageMenu from "./LanguageMenu.astro"
import NavMenu from "./NavMenu.astro"
import SiteHeader from "./SiteHeader.astro"

/** The one container a test file renders through, created on the first render. */
let container: AstroContainer | undefined

/** One component rendered to the HTML string a page would carry. */
async function render(
	component: Parameters<AstroContainer["renderToString"]>[0],
	options: Parameters<AstroContainer["renderToString"]>[1] = {},
): Promise<string> {
	container ??= await AstroContainer.create()
	return container.renderToString(component, options)
}

/** The index of `part` in `html`, failing the test when the page does not carry it. */
function at(html: string, part: string): number {
	const index = html.indexOf(part)
	if (index < 0) throw new Error(`the rendered header has no ${part}`)
	return index
}

describe("SiteHeader", () => {
	test("draws the three columns under one named bar, in reading order", async () => {
		const html = await render(SiteHeader, {
			props: { homeHref: "/", homeLabel: "trajectonomics" },
			slots: {
				nav: '<a class="ds-nav-link" href="/data/">Overview</a>',
				end: '<span data-tools="">tools</span>',
			},
		})

		expect(html).toContain('<header class="ds-header"')
		expect(html).toContain('<nav class="ds-header-inner" aria-label="Main"')
		// Start, menu button, centre, end: a desktop tabs through the sections before the tools, and a
		// phone reaches the button before the sheet it opens.
		expect(at(html, 'class="ds-header-start"')).toBeLessThan(at(html, 'class="ds-menu-button"'))
		expect(at(html, 'class="ds-menu-button"')).toBeLessThan(at(html, 'class="ds-header-nav"'))
		expect(at(html, 'class="ds-header-nav"')).toBeLessThan(at(html, 'class="ds-header-end"'))
		// The centre and the end are exactly where their slots land.
		const nav = html.slice(at(html, 'class="ds-header-nav"'))
		expect(nav).toContain('<a class="ds-nav-link" href="/data/">Overview</a>')
		expect(html.slice(at(html, 'class="ds-header-end"'))).toContain(
			'<span data-tools="">tools</span>',
		)
	})

	test("opens the centre from a named phone button, with no script", async () => {
		const html = await render(SiteHeader, {
			props: { homeHref: "/", homeLabel: "trajectonomics", menuLabel: "เมนู" },
			slots: {
				nav: '<a class="ds-nav-link" href="/data/">Overview</a>',
				"menu-end": '<span data-sheet-tools="">stars</span>',
			},
		})

		expect(html).toContain('<div id="ds-menu" class="ds-header-nav" popover>')
		expect(html).toContain(
			'<button class="ds-menu-button" type="button" popovertarget="ds-menu" aria-label="เมนู"',
		)
		expect(html).toContain('class="ds-menu-icon" aria-hidden="true" focusable="false"')
		// The sheet's own tools close the panel, after the links it opens.
		expect(at(html, '<a class="ds-nav-link" href="/data/">Overview</a>')).toBeLessThan(
			at(html, 'data-sheet-tools=""'),
		)
		expect(html).not.toContain("<script")
	})

	test("names the menu button Menu by default", async () => {
		const html = await render(SiteHeader, {
			props: { homeHref: "/", homeLabel: "trajectonomics" },
			slots: { nav: '<a class="ds-nav-link" href="/data/">Overview</a>' },
		})
		expect(html).toContain('popovertarget="ds-menu" aria-label="Menu"')
	})

	test("draws no button or panel when the site has no menu", async () => {
		const html = await render(SiteHeader, {
			props: { homeHref: "/", homeLabel: "trajectonomics" },
			slots: { end: '<span data-tools="">tools</span>' },
		})
		expect(html).not.toContain("ds-menu-button")
		expect(html).not.toContain('id="ds-menu"')
		expect(html).toContain('<span data-tools="">tools</span>')
	})

	test("puts the tile at the start, named by its link", async () => {
		const html = await render(SiteHeader, {
			props: { homeHref: "/", homeLabel: "trajectonomics" },
		})
		const start = html.slice(at(html, 'class="ds-header-start"'), at(html, 'class="ds-header-end"'))
		expect(start).toContain('<a class="ds-brand" href="/" aria-label="trajectonomics"')
		expect(start).toContain('class="ds-brand-tile"')
		// The link names itself, so the artwork is hidden from assistive technology.
		expect(start).toContain('aria-hidden="true" focusable="false"')
		expect(start).not.toContain('class="ds-marker"')
	})

	test("draws the marker beside the tile and marks only its own page", async () => {
		const marker = { href: "/data/", label: "Data" }
		const current = await render(SiteHeader, {
			props: {
				homeHref: "/",
				homeLabel: "Trajectonomics home",
				marker: { ...marker, current: true },
			},
		})
		const start = current.slice(
			at(current, 'class="ds-header-start"'),
			at(current, 'class="ds-header-end"'),
		)
		expect(start).toContain('class="ds-marker" href="/data/" aria-current="page"')
		expect(start).toMatch(/>\s*Data\s*<\/a>/)

		const elsewhere = await render(SiteHeader, {
			props: {
				homeHref: "/",
				homeLabel: "Trajectonomics home",
				marker: { ...marker, current: false },
			},
		})
		expect(elsewhere).toContain('class="ds-marker" href="/data/"')
		expect(elsewhere).not.toContain('aria-current="page"')
	})

	test("keeps a site's own classes on the header and names the bar it is given", async () => {
		const html = await render(SiteHeader, {
			props: {
				homeHref: "/",
				homeLabel: "trajectonomics",
				class: "site-header fixed inset-x-0 top-0",
				navLabel: "Primary",
			},
		})
		expect(html).toContain('<header class="ds-header site-header fixed inset-x-0 top-0"')
		expect(html).toContain('aria-label="Primary"')
	})
})

describe("LanguageMenu", () => {
	const choice = (language: string) => ({
		href: `/blog/${language === "en" ? "" : `${language}/`}`,
		lang: language,
		hreflang: language,
		label: language === "en" ? "English" : "ไทย",
		current: language === "en",
		ariaLabel: language === "en" ? "Language — English" : undefined,
	})

	test("renders one link per choice, the current one marked", async () => {
		const html = await render(LanguageMenu, {
			props: {
				summaryLabel: "Language",
				currentLabel: "EN",
				choices: [choice("en"), choice("th")],
			},
		})

		expect(html).toContain('<summary class="header-menu-summary ds-nav-link" aria-label="Language"')
		expect(html).toContain("<span>EN</span>")
		expect(html.match(/class="header-menu-link"/g) ?? []).toHaveLength(2)
		expect(html).toContain(
			'href="/blog/" lang="en" hreflang="en" aria-label="Language — English" aria-current="page"',
		)
		expect(html).toContain('href="/blog/th/" lang="th" hreflang="th"')
		expect(html.match(/aria-current="page"/g) ?? []).toHaveLength(1)
		expect(html).toContain("data-header-menu")
		expect(html).toContain("pointer: fine")
	})

	test("ships no script when a page must run none, and the disclosure still renders", async () => {
		const choices = [choice("en"), choice("th")]
		const html = await render(LanguageMenu, {
			props: { summaryLabel: "Language", currentLabel: "EN", choices, script: false },
		})
		expect(html).not.toContain("<script")
		expect(html.match(/class="header-menu-link"/g) ?? []).toHaveLength(2)
	})
})

describe("NavMenu", () => {
	const items = [
		{ href: "/openretire/", label: "OpenRetire", note: "Retirement planner", current: true },
		{ href: "/openjot/", label: "OpenJot", note: "Expense tracker", current: false },
		{ href: "/sync/", label: "Sync", note: "Every device", current: false },
	]

	test("names the group on its summary and lists each page with its note under the name", async () => {
		const html = await render(NavMenu, { props: { label: "Apps", items, current: false } })

		expect(html).toContain('<details class="header-menu header-menu-group" data-header-menu>')
		expect(html).toContain('<summary class="header-menu-summary ds-nav-link"')
		expect(html).toContain("<span>Apps</span>")
		expect(html).toContain('class="header-menu-chevron"')
		expect(html.match(/class="header-menu-link header-menu-link-described"/g) ?? []).toHaveLength(3)
		expect(html).toMatch(
			/<a class="header-menu-link header-menu-link-described" href="\/openjot\/">\s*<span class="header-menu-name">OpenJot<\/span>\s*<span class="header-menu-note">Expense tracker<\/span>\s*<\/a>/,
		)
	})

	test("marks the current page with aria-current, and its group's summary with data-current", async () => {
		const html = await render(NavMenu, { props: { label: "Apps", items, current: true } })

		expect(html).toMatch(/href="\/openretire\/"\s+aria-current="page"/)
		expect(html.match(/aria-current="page"/g) ?? []).toHaveLength(1)
		// Astro writes a true boolean attribute bare, so the summary carries `data-current` with no value.
		expect(html).toMatch(/<summary class="header-menu-summary ds-nav-link" data-current[\s>]/)
	})

	test("lists a page without a note as a plain row, and marks nothing when none is current", async () => {
		const html = await render(NavMenu, {
			props: {
				label: "Learn",
				items: [{ href: "/docs/", label: "Docs", current: false }],
				current: false,
			},
		})

		expect(html).toMatch(
			/<a class="header-menu-link" href="\/docs\/">\s*<span class="header-menu-name">Docs<\/span>\s*<\/a>/,
		)
		expect(html).not.toContain("header-menu-note")
		expect(html).not.toContain("aria-current")
		expect(html).not.toContain("data-current")
	})

	test("ships no script of its own, because the Language menu's script binds every group", async () => {
		const html = await render(NavMenu, { props: { label: "Apps", items, current: false } })

		expect(html).not.toContain("<script")
	})
})
