import { expect, type Locator, type Page } from "@playwright/test"
import { expectNoSideScroll } from "./guided-plan"

// The Have & owe picture's rules, measured on the drawn boxes.

/** Every box the picture's rules read, measured in the browser. */
function measure(scene: Locator) {
	return scene.evaluate((root) => {
		const box = (element: Element) => {
			const { left, right, top, bottom, width, height } = element.getBoundingClientRect()
			return { left, right, top, bottom, width, height }
		}
		const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)]
		const sideways: string[] = []
		for (let one: Element | null = root; one !== null; one = one.parentElement) {
			if (one.scrollWidth > one.clientWidth) sideways.push(one.tagName)
		}
		return {
			picture: box(root),
			line: box(all("[data-zero-line]")[0] as Element),
			labels: all("[data-bar-text]").map(box),
			captions: all("figcaption").map(box),
			amounts: all("[data-amount]").map((element) => ({
				lines: element.getClientRects().length,
				height: box(element).height,
				lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
				whiteSpace: getComputedStyle(element).whiteSpace,
			})),
			bars: all("[data-bar]").map((element) => ({
				side: element.dataset["side"],
				...box(element),
			})),
			sideways,
		}
	})
}

type Box = Awaited<ReturnType<typeof measure>>["picture"]

function intersect(a: Box, b: Box): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

/** The picture's rules: no label over another or over a person, no broken amount, no sideways scroll, one scale. */
export async function checkRules(page: Page, width: number, scene: Locator, count: number) {
	await expect(scene.locator("[data-bar-text]")).toHaveCount(count)
	const found = await measure(scene)
	for (const [index, label] of found.labels.entries()) {
		for (const other of [...found.labels.slice(index + 1), ...found.captions]) {
			expect(intersect(label, other), `label ${index} overlaps`).toBe(false)
		}
		expect(label.left).toBeGreaterThanOrEqual(found.picture.left)
		expect(label.right).toBeLessThanOrEqual(found.picture.right)
	}
	expect(found.amounts).toHaveLength(count)
	for (const amount of found.amounts) {
		expect(amount.lines).toBe(1)
		expect(amount.height).toBeLessThanOrEqual(amount.lineHeight)
		expect(amount.whiteSpace).toBe("nowrap")
	}
	expect(found.sideways, "elements that scroll sideways").toEqual([])
	if (width === 360) await expectNoSideScroll(page)
	// Every bar starts at the one zero line: assets to its right, debts to its left.
	const zero = found.line.left + found.line.width / 2
	for (const bar of found.bars) {
		expect(Math.abs((bar.side === "have" ? bar.left : bar.right) - zero)).toBeLessThanOrEqual(1)
	}
	return found
}
