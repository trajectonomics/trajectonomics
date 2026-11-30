import { describe, expect, it } from "bun:test"
import { lintIcon, parseIcon } from "./icons"

const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">'
const PATH = '<path class="accent" d="M10 2H14V18H10Z"/>'
const BASELINE = '<rect x="2" y="20.5" width="20" height="1.5"/>'

function icon(body: string, root: string = OPEN): string {
	return `${root}\n  ${body}\n</svg>`
}

const good = icon(`${PATH}\n  ${BASELINE}`)

describe("icon lint", () => {
	it("accepts a baselined icon with one accent", () => {
		expect(lintIcon("house", good)).toEqual([])
	})

	it("accepts a control with no baseline and no accent", () => {
		expect(lintIcon("plus", icon('<path d="M2 10H22V12H2Z"/>'))).toEqual([])
	})

	it("rejects an accent on a control", () => {
		expect(lintIcon("plus", good)).toContain("accent count 1")
	})

	it("keeps every attribute as a string, including class and fill-rule", () => {
		const svg = icon(
			'<path class="accent" fill-rule="evenodd" d="M8.5 2H15.5L20.5 7V14L15.5 19H8.5Z M11 7H13V13H11Z"/>\n  ' +
				BASELINE,
		)
		expect(parseIcon(svg)).toEqual([
			[
				"path",
				{
					class: "accent",
					"fill-rule": "evenodd",
					d: "M8.5 2H15.5L20.5 7V14L15.5 19H8.5Z M11 7H13V13H11Z",
				},
			],
			["rect", { x: "2", y: "20.5", width: "20", height: "1.5" }],
		])
	})

	const failures: readonly (readonly [string, string, string])[] = [
		["the viewBox", good.replace('viewBox="0 0 24 24"', 'viewBox="0 0 20 20"'), "viewBox"],
		[
			"a root fill that is not currentColor",
			good.replace('fill="currentColor"', 'fill="red"'),
			"root fill",
		],
		["other markup", icon(`${PATH}\n  ${BASELINE}\n  <g>`), "non-self-closing/other markup"],
		[
			"a circle",
			icon(`<circle class="accent" cx="12" cy="12" r="5"/>\n  ${BASELINE}`),
			"element circle",
		],
		[
			"stroke",
			good.replace(PATH, '<path class="accent" stroke="red" d="M10 2H14V18H10Z"/>'),
			"attr stroke",
		],
		[
			"style",
			good.replace(PATH, '<path class="accent" style="fill:red" d="M10 2H14V18H10Z"/>'),
			"attr style",
		],
		[
			"transform",
			good.replace(PATH, '<path class="accent" transform="scale(2)" d="M10 2H14V18H10Z"/>'),
			"attr transform",
		],
		[
			"fill on a child",
			good.replace(PATH, '<path class="accent" fill="red" d="M10 2H14V18H10Z"/>'),
			"attr fill",
		],
		[
			"an unknown attribute",
			good.replace(PATH, '<path class="accent" data-x="1" d="M10 2H14V18H10Z"/>'),
			"attr data-x",
		],
		["a class other than accent", good.replace('class="accent"', 'class="other"'), "class other"],
		[
			"a curve command",
			good.replace(PATH, '<path class="accent" d="M10 2C14 2 14 6 10 6Z"/>'),
			"curve command",
		],
		[
			"a relative command",
			good.replace(PATH, '<path class="accent" d="M10 2h4v16h-4Z"/>'),
			"relative command",
		],
		[
			"an off-grid coordinate",
			good.replace(PATH, '<path class="accent" d="M10.25 2H14V18H10.25Z"/>'),
			"coord 10.25",
		],
		[
			"a coordinate outside the canvas",
			good.replace(PATH, '<path class="accent" d="M2 2H25V18H2Z"/>'),
			"coord out of range 25",
		],
		[
			"a rect beyond the canvas",
			icon(`${PATH}\n  <rect x="20" y="20.5" width="6" height="1.5"/>`),
			"rect beyond canvas",
		],
		[
			"a fill-rule other than evenodd",
			good.replace(PATH, '<path class="accent" fill-rule="nonzero" d="M10 2H14V18H10Z"/>'),
			"attr fill-rule=nonzero",
		],
		["a missing baseline", icon(PATH), "baseline"],
		["no elements", icon(""), "no elements"],
	]

	for (const [rule, svg, expected] of failures) {
		it(`rejects ${rule}`, () => {
			expect(lintIcon("house", svg)).toContain(expected)
		})
	}
})
