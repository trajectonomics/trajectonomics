import { expect, type Page } from "@playwright/test"

/**
 * The boxes the OpenJot hero check judges (ADR 0046, amended 2026-12-06 and 2026-12-07), and the
 * viewports it judges them at: the phones, the tablet and the desktops the Site names, with the frame's
 * width floor where the contract names one. The copy column holds the headline, the lede and the
 * tester sign-up; below 64 rem the phone follows the sign-up and the first screen holds the copy and
 * the sign-up's heading, goal and form. From 64 rem the copy column down to the submit button and the
 * whole phone fit the first screen.
 */

/** The width the two-column layout starts at, in CSS pixels, matching the stylesheet's 64 rem. */
export const DESKTOP = 64 * 16

/** One viewport the check judges, and the frame's width floor where the contract names one. */
export interface HeroViewport {
	readonly width: number
	readonly height: number
	readonly minFrameWidth?: number
}

export const VIEWPORTS: readonly HeroViewport[] = Object.freeze([
	{ width: 360, height: 740 },
	{ width: 375, height: 667 },
	{ width: 360, height: 780 },
	{ width: 390, height: 844 },
	{ width: 768, height: 1024 },
	{ width: 1024, height: 768, minFrameWidth: 288 },
	{ width: 1280, height: 800, minFrameWidth: 296 },
	{ width: 1440, height: 900, minFrameWidth: 336 },
])

/** One rectangle of the page, in CSS pixels. */
export interface Box {
	readonly left: number
	readonly right: number
	readonly top: number
	readonly bottom: number
	readonly width: number
}

/** The hero's boxes in the viewport the check set, and how many lines each headline run takes. */
export interface HeroBoxes {
	readonly header: Box | null
	readonly headline: Box | null
	readonly runs: number[]
	readonly lede: Box | null
	readonly heading: Box | null
	readonly progress: Box | null
	readonly email: Box | null
	readonly submit: Box | null
	readonly label: Box | null
	readonly phone: Box | null
	readonly mascots: readonly (Box | null)[]
	readonly scrollWidth: number
	readonly clientWidth: number
	readonly innerHeight: number
}

export async function heroBoxes(page: Page): Promise<HeroBoxes> {
	return page.evaluate(() => {
		const box = (element: Element | null) => {
			if (element === null) return null
			const { left, right, top, bottom, width } = element.getBoundingClientRect()
			return { left, right, top, bottom, width }
		}
		const headline = document.querySelector("[data-hero-headline]")
		return {
			header: box(document.querySelector("header")),
			headline: box(headline),
			runs: [...document.querySelectorAll("[data-hero-headline] span")].map((element) =>
				Math.round(
					element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight),
				),
			),
			lede: box(headline?.nextElementSibling ?? null),
			heading: box(document.querySelector("#testers h2")),
			progress: box(document.querySelector("#testers .openjot-tester-progress-bar")),
			email: box(document.querySelector("#tester-email")),
			submit: box(document.querySelector("#testers form button")),
			label: box(document.querySelector(".openjot-live-label")),
			phone: box(document.querySelector(".openjot-live-screen")),
			mascots: [...document.querySelectorAll("[data-hero] .mascot-peek")].map((element) =>
				box(element),
			),
			scrollWidth: document.documentElement.scrollWidth,
			clientWidth: document.documentElement.clientWidth,
			innerHeight: window.innerHeight,
		}
	})
}

/** Whether two boxes share any pixel. */
function overlaps(one: Box, other: Box): boolean {
	return (
		one.right > other.left &&
		one.left < other.right &&
		one.bottom > other.top &&
		one.top < other.bottom
	)
}

/** The copy never shares a pixel with the phone or the mascot's peek. */
export function expectCopyClear(m: HeroBoxes): void {
	const copy = [m.headline, m.lede, m.heading, m.progress, m.email, m.submit].filter(
		(box): box is Box => box !== null,
	)
	for (const [index, box] of copy.entries()) {
		for (const other of [m.phone, ...m.mascots]) {
			if (other === null) continue
			expect(overlaps(box, other), `copy box ${index} overlaps the phone or mascot`).toBe(false)
		}
	}
}
