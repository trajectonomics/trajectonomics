import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import PageHero from "./PageHero.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute, withClass } from "./testing/scan"

const base = {
	eyebrow: "Eyebrow",
	headingPrefix: "Plan your",
	headingAccent: "free.",
	lede: "One sentence about the product.",
}

describe("the hero every page takes (ADR 0051)", () => {
	it("states the eyebrow, one h1 with its accent, and the lede under it", async () => {
		const page = scanComponent(
			await renderComponent(PageHero, { ...base, primary: { label: "Go", href: "/go" } }),
		)
		expect(headings(page).map((element) => element.tag)).toEqual(["h1"])
		const [eyebrow] = withClass(page, "eyebrow")
		const [lede] = withAttribute(page, "data-hero-lede")
		const h1 = elementsByTag(page, "h1")[0]
		if (eyebrow === undefined || lede === undefined || h1 === undefined)
			throw new Error("the hero lost its eyebrow, headline or lede")
		expect(textOf(page, eyebrow)).toBe("Eyebrow")
		expect(textOf(page, h1)).toBe("Plan your free.")
		expect(withAttribute(page, "data-hero-accent").map((element) => textOf(page, element))).toEqual(
			["free."],
		)
		expect(textOf(page, lede)).toBe(base.lede)
	})

	it("renders the stage with the page's class added to its own", async () => {
		const plain = scanComponent(
			await renderComponent(PageHero, { ...base, primary: { label: "Go", href: "/go" } }),
		)
		const [stage] = withAttribute(plain, "data-hero")
		expect(stage?.attributes["class"]).toContain("page-hero")
		expect(stage?.attributes["class"]).toContain("bg-background")
		const classed = scanComponent(
			await renderComponent(PageHero, {
				...base,
				class: "openjot-hero",
				primary: { label: "Go", href: "/go" },
			}),
		)
		expect(withClass(classed, "openjot-hero")).toHaveLength(1)
	})

	it("renders a link as the primary action, with the attributes it is given", async () => {
		const page = scanComponent(
			await renderComponent(PageHero, {
				...base,
				primary: {
					label: "Join",
					href: "https://example.test/waitlist",
					attrs: { "data-sync-waitlist": "", referrerpolicy: "no-referrer-when-downgrade" },
				},
			}),
		)
		const [action] = withAttribute(page, "data-hero-primary")
		if (action === undefined) throw new Error("the hero rendered no primary action")
		expect(action.tag).toBe("a")
		expect(action.attributes["href"]).toBe("https://example.test/waitlist")
		expect(action.attributes["referrerpolicy"]).toBe("no-referrer-when-downgrade")
		expect(withAttribute(page, "data-sync-waitlist")).toHaveLength(1)
		expect(textOf(page, action)).toBe("Join")
		expect(action.attributes["class"]).toContain("bg-primary")
	})

	it("renders a primary with no href as the bevel status span, and no link", async () => {
		const page = scanComponent(
			await renderComponent(PageHero, { ...base, primary: { label: "Download coming soon" } }),
		)
		const [status] = withAttribute(page, "data-desktop-coming-soon")
		if (status === undefined) throw new Error("the hero rendered no status")
		expect(status.tag).toBe("span")
		expect(status.attributes["class"]).toContain("desktop-soon")
		expect(status.attributes["class"]).toContain("bg-primary")
		expect(elementsByTag(page, "a")).toEqual([])
	})

	it("adds the secondary text link with its arrow only when it is given", async () => {
		const without = scanComponent(
			await renderComponent(PageHero, { ...base, primary: { label: "Go", href: "/go" } }),
		)
		expect(withClass(without, "page-hero-secondary")).toEqual([])
		const withLink = scanComponent(
			await renderComponent(PageHero, {
				...base,
				primary: { label: "Go", href: "/go" },
				secondary: { label: "Try the demo", href: "/demo/" },
			}),
		)
		const [link] = withClass(withLink, "page-hero-secondary")
		if (link === undefined) throw new Error("the hero rendered no secondary link")
		expect(link.attributes["href"]).toBe("/demo/")
		expect(textOf(withLink, link)).toContain("Try the demo")
		expect(withClass(withLink, "page-hero-secondary-arrow")).toHaveLength(1)
	})

	it("sets a note under the actions only when it is given", async () => {
		const without = scanComponent(
			await renderComponent(PageHero, { ...base, primary: { label: "Go", href: "/go" } }),
		)
		expect(withClass(without, "page-hero-note")).toEqual([])
		const withNote = scanComponent(
			await renderComponent(PageHero, {
				...base,
				primary: { label: "Go", href: "/go" },
				note: "We email you once.",
			}),
		)
		const [note] = withClass(withNote, "page-hero-note")
		if (note === undefined) throw new Error("the hero rendered no note")
		expect(textOf(withNote, note)).toBe("We email you once.")
	})

	it("puts the copy's id on the copy column, for an inbound anchor", async () => {
		const page = scanComponent(
			await renderComponent(PageHero, {
				...base,
				primary: { label: "Go", href: "/go" },
				copyId: "install",
			}),
		)
		const [copy] = withClass(page, "page-hero-copy")
		expect(copy?.attributes["id"]).toBe("install")
	})

	it("draws the trust facts in a strip under the hero, with one column per fact", async () => {
		const page = scanComponent(
			await renderComponent(PageHero, {
				...base,
				primary: { label: "Go", href: "/go" },
				trust: ["Free", "Open", "Local"],
			}),
		)
		const items = withClass(page, "trust-item").map((item) => textOf(page, item))
		expect(items).toEqual(["Free", "Open", "Local"])
		const [strip] = withClass(page, "trust")
		expect(strip?.attributes["style"]).toContain("--trust-count: 3")
		expect(withClass(page, "trust-band")).toHaveLength(1)
	})

	it("draws no trust strip when no facts are given, and no grain ground", async () => {
		const page = scanComponent(
			await renderComponent(PageHero, { ...base, primary: { label: "Go", href: "/go" } }),
		)
		expect(withClass(page, "trust-band")).toEqual([])
		expect(withClass(page, "hero-ground")).toEqual([])
		expect(elementsByTag(page, "canvas")).toEqual([])
		expect(withClass(page, "hero-pill")).toEqual([])
	})

	it("keeps the visual column, empty of the page's picture when nothing fills it", async () => {
		const page = scanComponent(
			await renderComponent(PageHero, { ...base, primary: { label: "Go", href: "/go" } }),
		)
		expect(withClass(page, "page-hero-visual")).toHaveLength(1)
	})
})
