import type { Page } from "@playwright/test"

/** Labels of the Cash flow waterfall stay in their own column and inside the chart's box. */
export function waterfallLabelProblems(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		type Box = {
			readonly left: number
			readonly right: number
			readonly top: number
			readonly bottom: number
		}
		const outside = (inner: Box, outer: Box): boolean =>
			inner.left < outer.left - 0.5 ||
			inner.right > outer.right + 0.5 ||
			inner.top < outer.top - 0.5 ||
			inner.bottom > outer.bottom + 0.5
		const overlaps = (a: Box, b: Box): boolean =>
			Math.max(a.left, b.left) < Math.min(a.right, b.right) - 0.5 &&
			Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom) - 0.5

		const chart = document.querySelector("[data-waterfall]")
		if (!(chart instanceof SVGElement)) return ["no waterfall drawn"]
		const box = chart.getBoundingClientRect()
		const wrapper = chart.parentElement?.getBoundingClientRect()
		const problems: string[] = []
		if (wrapper !== undefined && outside(box, wrapper)) problems.push("the chart leaves its box")
		const labels = [...document.querySelectorAll("[data-waterfall-label]")].map((label) => ({
			text: label.textContent?.trim() ?? "",
			rect: label.getBoundingClientRect(),
		}))
		problems.push(
			...labels
				.filter((label) => outside(label.rect, box))
				.map((label) => `label "${label.text}" leaves the chart`),
		)
		problems.push(
			...labels.flatMap((label, index) =>
				labels
					.slice(index + 1)
					.filter((other) => overlaps(label.rect, other.rect))
					.map((other) => `labels "${label.text}" and "${other.text}" overlap`),
			),
		)
		return problems
	})
}
