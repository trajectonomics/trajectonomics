import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import { LANGUAGES, languageEntry } from "../lib/language/languages"
import { DEMO_PATH } from "../lib/site"
import Hero from "./Hero.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute, withClass } from "./testing/scan"

describe("the OpenRetire hero in every Language, in the home's format (ADR 0051)", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`makes the page's one claim: one h1, no other heading (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			expect(headings(page).map((element) => element.tag)).toEqual(["h1"])
		})

		it(`carries the plain run and the accent in the h1, and highlights only the accent (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const h1 = elementsByTag(page, "h1")[0]
			if (h1 === undefined) throw new Error("the hero rendered no h1")
			expect(textOf(page, h1)).toBe(
				[dictionary.heroHeadingPrefix, dictionary.heroHeadingAccent].join(" "),
			)
			const accent = withAttribute(page, "data-hero-accent")
			expect(accent.map((element) => textOf(page, element))).toEqual([dictionary.heroHeadingAccent])
			expect(accent[0]?.attributes["class"]).toContain("text-accent")
			expect(h1.attributes["class"]).toContain("font-normal")
			expect(h1.attributes["class"]).not.toContain("font-bold")
		})

		it(`puts the eyebrow, the headline and the sub-line in the copy, in that order (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const eyebrow = withClass(page, "eyebrow")[0]
			const h1 = elementsByTag(page, "h1")[0]
			const lede = withAttribute(page, "data-hero-lede")[0]
			if (eyebrow === undefined || h1 === undefined || lede === undefined)
				throw new Error("the hero lost its eyebrow, headline or sub-line")
			expect(textOf(page, eyebrow)).toBe(dictionary.heroEyebrow)
			expect(page.elements.indexOf(eyebrow)).toBeLessThan(page.elements.indexOf(h1))
			expect(page.elements.indexOf(h1)).toBeLessThan(page.elements.indexOf(lede))
			expect(textOf(page, lede)).toBe(dictionary.heroSubline)
		})

		it(`leads with the desktop app's coming-soon status, a span and no link (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const comingSoon = withAttribute(page, "data-desktop-coming-soon")[0]
			if (comingSoon === undefined) throw new Error("the hero rendered no coming-soon control")
			expect(comingSoon.tag).toBe("span")
			// The scanner folds a no-break space into a space, so the words compare apart from it.
			const words = (text: string) => text.replaceAll(" ", " ")
			expect(words(textOf(page, comingSoon))).toBe(words(dictionary.heroDownloadSoon))
			expect(comingSoon.attributes["class"]).toContain("bg-primary")
			expect(
				elementsByTag(page, "a").filter((anchor) => anchor.attributes["href"]?.startsWith("#")),
			).toEqual([])
		})

		it(`carries one text link to the hosted Demo, under the status (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const links = elementsByTag(page, "a").filter(
				(anchor) => anchor.attributes["href"] === DEMO_PATH,
			)
			expect(links.length).toBeGreaterThanOrEqual(1)
			const [copyLink] = links.filter((anchor) =>
				anchor.ancestors.some((ancestor) =>
					ancestor.attributes["class"]?.includes("page-hero-copy"),
				),
			)
			if (copyLink === undefined) throw new Error("the copy rendered no demo link")
			expect(textOf(page, copyLink)).toContain(dictionary.heroDemoLink)
			expect(withClass(page, "hero-demo")).toEqual([])
		})

		it(`puts #install on the copy column, so the inbound anchor lands on the status (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const [install] = withAttribute(page, "id", "install")
			if (install === undefined) throw new Error("the hero rendered no #install")
			expect(withClass(page, "page-hero-copy")[0]).toBe(install)
			const comingSoon = withAttribute(page, "data-desktop-coming-soon")[0]
			if (comingSoon === undefined) throw new Error("the hero rendered no status")
			expect(comingSoon.ancestors).toContain(install)
		})

		it(`carries the live window in #demo, after the copy (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const [demo] = withAttribute(page, "id", "demo")
			if (demo === undefined) throw new Error("the hero rendered no #demo")
			const windows = withAttribute(page, "data-live")
			expect(windows).toHaveLength(1)
			expect(windows[0]?.ancestors).toContain(demo)
			const h1 = elementsByTag(page, "h1")[0]
			if (h1 === undefined) throw new Error("the hero rendered no h1")
			expect(page.elements.indexOf(h1)).toBeLessThan(page.elements.indexOf(demo))
		})

		it(`shows the window as a click-to-load facade, with the iframe only inside <noscript> (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const start = withAttribute(page, "data-live-start")
			expect(start).toHaveLength(1)
			const [facade] = start
			if (facade === undefined) throw new Error("the hero rendered no facade")
			expect(facade.tag).toBe("a")
			expect(facade.attributes["href"]).toBe(DEMO_PATH)
			expect(textOf(page, facade)).toBe(dictionary.liveDemoStart)
			// The window shows the finished-plan still before it is tapped, the home's poster (ADR 0051).
			const [poster] = withClass(page, "live-poster")
			if (poster === undefined) throw new Error("the hero rendered no poster")
			expect(poster.tag).toBe("img")
			expect(poster.attributes["src"]).toBe("/features/fi.webp")
			expect(poster.attributes["width"]).toBe("1040")
			expect(poster.attributes["height"]).toBe("707")
			expect(poster.attributes["alt"]).toBe("")
			const frames = elementsByTag(page, "iframe")
			expect(frames).toHaveLength(1)
			const [frame] = frames
			if (frame === undefined) throw new Error("the hero rendered no no-script iframe")
			expect(
				frame.ancestors.some((ancestor) => ancestor.tag === "noscript"),
				"the iframe is inside <noscript>, so a scripted page has no frame in its DOM",
			).toBe(true)
			expect(frame.attributes["loading"]).toBe("lazy")
		})

		it(`lists the three trust facts under the hero, in the OpenRetire words (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const items = withClass(page, "trust-item").map((item) => textOf(page, item))
			expect(items).toEqual([...dictionary.heroTrust])
			expect(items).toHaveLength(3)
		})

		it(`draws no grain ground, no canvas and no mascot in the hero (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			expect(withClass(page, "hero-ground")).toEqual([])
			expect(withAttribute(page, "data-hero-ground")).toEqual([])
			expect(elementsByTag(page, "canvas")).toEqual([])
			expect(withClass(page, "mascot-peek")).toEqual([])
			expect(withClass(page, "hero-pill")).toEqual([])
		})
	}
})
