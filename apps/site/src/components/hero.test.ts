import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import { LANGUAGES, languageEntry } from "../lib/language/languages"
import { DEMO_PATH, INSTALL_PROMPT } from "../lib/site"
import Hero from "./Hero.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute, withClass } from "./testing/scan"

describe("the Hero component in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`makes the page's one claim: one h1, no other heading (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			expect(headings(page).map((element) => element.tag)).toEqual(["h1"])
		})

		it(`carries the live window inside the hero, after the copy, so it is seen on landing (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const hero = withAttribute(page, "data-hero")[0]
			if (hero === undefined) throw new Error("the hero rendered no stage")
			const windows = withAttribute(page, "data-live")
			expect(windows).toHaveLength(1)
			expect(windows[0]?.ancestors.includes(hero)).toBe(true)
			const h1 = elementsByTag(page, "h1")[0]
			const comingSoon = withAttribute(page, "data-desktop-coming-soon")[0]
			if (h1 === undefined || comingSoon === undefined || windows[0] === undefined)
				throw new Error("the hero lost its headline, its download control or its window")
			expect(page.elements.indexOf(h1)).toBeLessThan(page.elements.indexOf(comingSoon))
			expect(page.elements.indexOf(comingSoon)).toBeLessThan(page.elements.indexOf(windows[0]))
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
			const frames = elementsByTag(page, "iframe")
			expect(frames).toHaveLength(1)
			const [frame] = frames
			if (frame === undefined) throw new Error("the hero rendered no no-script iframe")
			expect(
				frame.ancestors.some((ancestor) => ancestor.tag === "noscript"),
				"the iframe is inside <noscript>, so a scripted page has no frame in its DOM",
			).toBe(true)
			expect(frame.attributes["src"]).toBe(DEMO_PATH)
			expect(frame.attributes["title"]).toBe(dictionary.liveDemoFrameTitle)
			expect(frame.attributes["loading"]).toBe("lazy")
		})

		it(`lets the grain ground run behind the copy and the window alike (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const hero = withAttribute(page, "data-hero")[0]
			const ground = withClass(page, "hero-ground")[0]
			const canvas = withAttribute(page, "data-hero-ground")[0]
			const window = withAttribute(page, "data-live")[0]
			if (
				hero === undefined ||
				ground === undefined ||
				canvas === undefined ||
				window === undefined
			)
				throw new Error("the hero lost its ground or its window")
			// The ground is a direct child of the stage, so it spans the copy and the window.
			expect(ground.ancestors.at(-1)).toBe(hero)
			expect(window.ancestors.includes(ground)).toBe(false)
			expect(canvas.tag).toBe("canvas")
			expect(canvas.ancestors.includes(ground)).toBe(true)
			expect(withClass(page, "hero-blast")).toEqual([])
		})

		it(`carries the plain run and the accent in the h1 (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const h1 = elementsByTag(page, "h1")[0]
			if (h1 === undefined) throw new Error("the hero rendered no h1")
			expect(textOf(page, h1)).toBe(
				[dictionary.heroHeadingPrefix, dictionary.heroHeadingAccent].join(" "),
			)
		})

		it(`highlights only the accent, and never cycles it (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const accent = withAttribute(page, "data-hero-accent")
			expect(accent.map((element) => textOf(page, element))).toEqual([dictionary.heroHeadingAccent])
			expect(withAttribute(page, "data-hero-stack")).toEqual([])
			expect(accent[0]?.attributes["class"]).toContain("text-accent")
		})

		it(`shows the release pill above the headline: the version, a hairline, the licence (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const pill = withClass(page, "hero-pill")[0]
			if (pill === undefined) throw new Error("the hero rendered no release pill")
			expect(textOf(page, pill)).toContain(dictionary.heroVersion)
			expect(textOf(page, pill)).toContain(dictionary.heroLicence)
			const hair = page.elements.find(
				(element) =>
					element.attributes["data-slot"] === "separator" && element.ancestors.includes(pill),
			)
			expect(hair).toBeDefined()
		})

		it(`marks the command name in the subline as code (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const codes = elementsByTag(page, "code").map((element) => textOf(page, element))
			expect(codes).toContain("traj")
		})

		it(`carries the way out to the hosted Demo in the window's bar, and no link under it (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const link = elementsByTag(page, "a").find(
				(anchor) => anchor.attributes["href"] === DEMO_PATH,
			)
			if (link === undefined) throw new Error("the hero rendered no demo link")
			expect(textOf(page, link)).toBe(dictionary.liveDemoOpen)
			const bar = withClass(page, "live-bar")[0]
			if (bar === undefined) throw new Error("the hero rendered no window bar")
			expect(link.ancestors.includes(bar)).toBe(true)
			expect(withClass(page, "hero-demo")).toEqual([])
		})

		it(`names the window's anchor on the wrapper the window sits in (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const anchor = page.elements.find((element) => element.attributes["id"] === "demo")
			if (anchor === undefined) throw new Error("the hero rendered no #demo anchor")
			expect(anchor.attributes["class"]).toContain("hero-app")
			expect(withAttribute(page, "data-live")[0]?.ancestors.includes(anchor)).toBe(true)
		})

		it(`carries no facts strip, which belongs to the footer (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			expect(withAttribute(page, "data-facts")).toEqual([])
		})

		it(`leads with the desktop app's coming-soon control, not a prompt, and no step strip (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const comingSoon = withAttribute(page, "data-desktop-coming-soon")[0]
			if (comingSoon === undefined) throw new Error("the hero rendered no coming-soon control")
			expect(comingSoon.tag).toBe("span")
			expect(textOf(page, comingSoon)).toBe(dictionary.heroDownloadSoon)
			expect(comingSoon.attributes["class"]).toContain("bg-primary")
			const link = elementsByTag(page, "a").find(
				(anchor) => anchor.attributes["href"] === "#install",
			)
			if (link === undefined) throw new Error("the hero rendered no #install link")
			expect(textOf(page, link)).toBe(dictionary.heroSecondaryLink)
			expect(link.attributes["class"]).toContain("window-exit")
			// The copy prompt moved to the AgentsCli section, so the hero carries none.
			expect(withAttribute(page, "data-install-prompt")).toEqual([])
			expect(withAttribute(page, "data-copy-prompt")).toEqual([])
			expect(page.text.some((run) => run.text.includes(INSTALL_PROMPT))).toBe(false)
			expect(withClass(page, "window-steps")).toEqual([])
			expect(withClass(page, "window-step")).toEqual([])
		})

		it(`draws one ground canvas, with no pixel-blast layer or rim (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			const ground = withClass(page, "hero-ground")[0]
			if (ground === undefined) throw new Error("the hero rendered no ground")
			expect(ground.attributes["aria-hidden"]).toBe("true")
			expect(withAttribute(page, "data-hero-ground")).toHaveLength(1)
			expect(withClass(page, "hero-blast-pixels")).toEqual([])
			expect(withClass(page, "hero-blast-rim")).toEqual([])
			expect(withClass(page, "hero-blast-drift")).toEqual([])
		})

		it(`leaves the click swirl to the ground script, never an inline ripple (${language})`, async () => {
			const page = scanComponent(await renderComponent(Hero, { dictionary }))
			expect(withAttribute(page, "data-hero").length).toBe(1)
			expect(withAttribute(page, "data-ripple")).toEqual([])
			expect(withAttribute(page, "data-pointer-glow")).toEqual([])
		})

		it(`sets the headline in regular weight, with the accent in the accent colour and no bold (${language})`, async () => {
			const html = await renderComponent(Hero, { dictionary })
			const page = scanComponent(html)
			const h1 = elementsByTag(page, "h1")[0]
			expect(h1?.attributes["class"]).toContain("font-normal")
			expect(h1?.attributes["class"]).not.toContain("font-bold")
			expect(html).not.toContain("<strong")
		})
	}
})
