import { HUB_CONTENT, HUB_COPY } from "./hub-copy"
import { type HubProduct, hubPath } from "./hubs"
import { type Language, siteHomeOf, treePath } from "./languages"
import { postPath } from "./posts"
import { productName } from "./products"
import { BLOG_PATH } from "./site"

/** One part of a resolved answer: plain text, or a link with the address it leads to. */
export type HubAnswerPart = string | { readonly text: string; readonly href: string }

/** One question a hub shows, with its answer's parts resolved to addresses. */
export interface HubQuestion {
	readonly question: string
	readonly answer: readonly HubAnswerPart[]
}

/** Everything a hub page states, with its addresses resolved in one Interface Language. */
export interface HubView {
	readonly product: HubProduct
	readonly language: Language
	/** The hub's own address in this Language. */
	readonly path: string
	/** The blog's front page in this Language: the first step of the hub's trail. */
	readonly front: string
	/** The Product's name, which is the same in every Language. */
	readonly name: string
	readonly title: string
	readonly description: string
	readonly heading: string
	readonly intro: string
	readonly install: { readonly label: string; readonly href: string }
	readonly questionsHeading: string
	readonly questions: readonly HubQuestion[]
	readonly comparison: { readonly label: string; readonly href: string }
	/** The front page's link to this hub. */
	readonly linkLabel: string
}

/**
 * A hub's words and addresses in one Language. The install section is the Site's product page at
 * `/<product>/#install` (`/th/<product>/#install` in Thai), and the two guide links name Posts in the
 * same Language Tree.
 */
export function hubView(product: HubProduct, language: Language): HubView {
	const content = HUB_CONTENT[product]
	const words = HUB_COPY[language][product]
	const targets: Readonly<Record<"install" | "guide", string>> = {
		install: `${siteHomeOf(language)}${product}/#install`,
		guide: treePath(language, postPath(content.installGuide)),
	}
	return Object.freeze({
		product,
		language,
		path: hubPath(product, language),
		front: treePath(language, BLOG_PATH),
		name: productName(product),
		title: words.title,
		description: words.description,
		heading: words.heading,
		intro: words.intro,
		install: Object.freeze({ label: words.install, href: targets.install }),
		questionsHeading: words.questionsHeading,
		questions: Object.freeze(
			words.questions.map((entry) =>
				Object.freeze({
					question: entry.question,
					answer: Object.freeze(
						entry.answer.map((part) =>
							typeof part === "string"
								? part
								: Object.freeze({ text: part.text, href: targets[part.target] }),
						),
					),
				}),
			),
		),
		comparison: Object.freeze({
			label: words.comparisonLabel,
			href: treePath(language, postPath(content.comparison)),
		}),
		linkLabel: words.linkLabel,
	})
}

/** An answer as plain text: its parts with their links' words, and no addresses. */
export function answerText(parts: readonly HubAnswerPart[]): string {
	return parts.map((part) => (typeof part === "string" ? part : part.text)).join("")
}
