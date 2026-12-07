import type { Page } from "@playwright/test"

/** The attribute `textBoxes` marks every element it measures with, so `glyphsHidden` can find them. */
export const TEXT_BOX_MARKER = "data-hero-text-box"

/** One text element over the hero's ground: what it is, and the box its pixels occupy. */
export interface TextBox {
	readonly label: string
	readonly color: string
	readonly fontSize: number
	readonly fontWeight: number
	readonly box: {
		readonly x: number
		readonly y: number
		readonly width: number
		readonly height: number
	}
}

/**
 * Every visible text element inside `header` and `[data-hero]` whose box overlaps the ground, except
 * the text that sits on its own opaque surface: the live window, the phone, and a control whose own
 * or ancestor's background covers the ground. That text's contrast does not depend on the ground.
 */
export async function textBoxes(page: Page): Promise<readonly TextBox[]> {
	return page.evaluate((marker) => {
		/** Whether a colour's alpha makes its surface opaque, so the text on it never sees the ground. */
		const alphaOf = (value: string): number => {
			if (value === "transparent") return 0
			const channels = (/rgba?\(([^)]+)\)/.exec(value)?.[1] ?? "0, 0, 0, 1")
				.split(/[\s,/]+/)
				.filter(Boolean)
			return channels.length >= 4 ? Number(channels[3]) : 1
		}
		// Stop at the hero, whose own background sits under the ground, and at the document.
		const onOpaqueSurface = (element: Element | null): boolean =>
			element !== null &&
			!element.hasAttribute("data-hero") &&
			element !== document.body &&
			element !== document.documentElement &&
			(alphaOf(getComputedStyle(element).backgroundColor) > 0.95 ||
				onOpaqueSurface(element.parentElement))
		const directText = (element: Element): string =>
			[...element.childNodes]
				.filter((node) => node.nodeType === Node.TEXT_NODE)
				.map((node) => node.nodeValue ?? "")
				.join("")
				.replace(/\s+/g, " ")
				.trim()
		const overlaps = (box: DOMRect, other: DOMRect): boolean =>
			box.right > other.left &&
			box.left < other.right &&
			box.bottom > other.top &&
			box.top < other.bottom
		const candidate = (element: Element, text: string, groundBox: DOMRect): boolean => {
			const style = getComputedStyle(element)
			const box = element.getBoundingClientRect()
			return (
				style.display !== "none" &&
				style.visibility !== "hidden" &&
				Number(style.opacity) !== 0 &&
				text !== "" &&
				box.width >= 4 &&
				box.height >= 4 &&
				box.bottom > 0 &&
				box.top < window.innerHeight &&
				overlaps(box, groundBox)
			)
		}
		const described = (element: Element, text: string): TextBox => {
			const style = getComputedStyle(element)
			const classes = [...element.classList].join(".")
			const box = element.getBoundingClientRect()
			return {
				label: `${element.tagName.toLowerCase()}${classes === "" ? "" : `.${classes}`} "${text.slice(0, 60)}"`,
				color: style.color,
				fontSize: Number.parseFloat(style.fontSize),
				fontWeight: Number(style.fontWeight),
				box: { x: box.x, y: box.y, width: box.width, height: box.height },
			}
		}
		// A page with no ground (the organisation home) is measured against the hero's own surface.
		const ground = document.querySelector(".hero-ground") ?? document.querySelector("[data-hero]")
		if (ground === null) return []
		const groundBox = ground.getBoundingClientRect()
		const roots = [...document.querySelectorAll("header, [data-hero]")]
		const elements = roots.flatMap((root) => [root, ...root.querySelectorAll("*")])
		return elements.flatMap((element) => {
			const text = directText(element)
			const excluded =
				element.closest("[data-live], [data-phone], [data-live-frame], [data-phone-frame]") !== null
			if (excluded || !candidate(element, text, groundBox)) return []
			if (onOpaqueSurface(element)) return []
			// Mark exactly the elements measured, so the hide wait reads the colours that matter.
			element.setAttribute(marker, "")
			return [described(element, text)]
		})
	}, TEXT_BOX_MARKER)
}
