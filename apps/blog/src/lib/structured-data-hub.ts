import { CONTEXT } from "./structured-data"

/*
 * The Structured data a product hub states, and the Posts under it: the trail a reader follows down
 * to a page, and the FAQ a hub shows. Both are data in, data out, like the other builders.
 */

/** One step of a trail: the name a reader reads and the absolute URL of the page it names. */
export interface BreadcrumbStepInput {
	readonly name: string
	readonly url: string
}

/** The `BreadcrumbList` node a page states for its trail, from the blog down to the page itself. */
export interface BreadcrumbListNode {
	readonly "@context": string
	readonly "@type": "BreadcrumbList"
	readonly itemListElement: readonly {
		readonly "@type": "ListItem"
		readonly position: number
		readonly name: string
		readonly item: string
	}[]
}

/** One question a page shows, with its answer as plain text: the text a reader reads, without links. */
export interface FaqQuestionInput {
	readonly question: string
	readonly answer: string
}

/** The `FAQPage` node a page states for the questions it shows, in the order it shows them. */
export interface FaqPageNode {
	readonly "@context": string
	readonly "@type": "FAQPage"
	readonly mainEntity: readonly {
		readonly "@type": "Question"
		readonly name: string
		readonly acceptedAnswer: { readonly "@type": "Answer"; readonly text: string }
	}[]
}

/**
 * The `BreadcrumbList` for one trail, from its first step (the blog) to its last (the page). Each
 * step's position counts from one, so the order a reader sees is the order an answer engine reads.
 */
export function breadcrumbList(steps: readonly BreadcrumbStepInput[]): BreadcrumbListNode {
	if (steps.length === 0) {
		throw new Error("breadcrumbList: a trail has at least one step")
	}
	return Object.freeze({
		"@context": CONTEXT,
		"@type": "BreadcrumbList",
		itemListElement: Object.freeze(
			steps.map((step, index) =>
				Object.freeze({
					"@type": "ListItem" as const,
					position: index + 1,
					name: step.name,
					item: step.url,
				}),
			),
		),
	})
}

/** The `FAQPage` for the questions one page shows, each with the answer the page shows for it. */
export function faqPage(questions: readonly FaqQuestionInput[]): FaqPageNode {
	return Object.freeze({
		"@context": CONTEXT,
		"@type": "FAQPage",
		mainEntity: Object.freeze(
			questions.map((entry) =>
				Object.freeze({
					"@type": "Question" as const,
					name: entry.question,
					acceptedAnswer: Object.freeze({ "@type": "Answer" as const, text: entry.answer }),
				}),
			),
		),
	})
}
