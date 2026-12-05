import type { Component } from "svelte"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import PlanMenuList from "../components/shell/PlanMenuList.svelte"

/** The attributes a person reads or hears: a link's and a chart's labels, a tooltip, and a field's placeholder. */
const ATTRIBUTE = /(?:aria-label|title|placeholder)="([^"]*)"/g

/** The text a person reads, without the tags, the code a page quotes, or the CLI's own strings shown as data. */
export function pageText(body: string): string {
	return body
		.replace(/<code\b[\s\S]*?<\/code>/g, " ")
		.replace(/<(li|p|span|div)\b[^>]*\bdata-cli\b[^>]*>[\s\S]*?<\/\1>/g, " ")
		.replace(/<[^>]+>/g, " ")
}

/** The values of the attributes a person reads or hears. */
function pageAttributes(body: string): string {
	return [...body.matchAll(ATTRIBUTE)].map((match) => match[1] ?? "").join(" ")
}

/** Everything a page says to a person, in its text or in an attribute. */
export function visible(body: string): string {
	return `${pageText(body)} ${pageAttributes(body)}`
}

/** The engine's words a page must not say, with the plain words that replace them. */
const BANNED_WORDS: readonly { readonly word: RegExp; readonly name: string }[] = [
	{ word: /seeded/i, name: "seeded" },
	{ word: /as-of terms/i, name: "As-of terms" },
	{ word: /nominal/i, name: "Nominal" },
	{ word: /snapshot/i, name: "Snapshot" },
	{ word: /levy\b/i, name: "Levy " },
	{ word: /success share/i, name: "success share" },
	// Case-sensitive: this names the eyebrow exactly, and a plan may be called "base".
	{ word: /Plan base/, name: "Plan base" },
]

/** A glum word a page must not say, with the plain words that replace it (DESIGN_PRINCIPLES, "Words that encourage"). */
const GLUM_WORDS: readonly {
	readonly word: RegExp
	readonly name: string
	readonly say: string
}[] = [
	{ word: /\bshortfall\b/i, name: "shortfall", say: "short by" },
	{ word: /\bNot met\b/, name: "Not met", say: "Not yet" },
	{ word: /not the answer/i, name: "not the answer", say: "A rule of thumb, to compare" },
	{ word: /\btest fails\b/i, name: "test fails", say: "what to try next" },
	{
		word: /unfortunately|sadly|oops/i,
		name: "Unfortunately, sadly or oops",
		say: "what to try next",
	},
]

/**
 * What the guard forbids in one page: the CLI's word for a Plan, an ISO date, each engine word, and each glum
 * word, with the words to say instead. A statement of a real problem is never glum: "runs out" stays.
 */
export function problemsOf(body: string): string[] {
	const words = visible(body)
	const found: string[] = []
	if (/scenario/i.test(words)) found.push("Scenario")
	if (/\b\d{4}-\d{2}(-\d{2})?\b/.test(words)) found.push("ISO date")
	for (const banned of BANNED_WORDS) if (banned.word.test(words)) found.push(banned.name)
	for (const glum of GLUM_WORDS) {
		if (glum.word.test(words)) found.push(`${glum.name}: say "${glum.say}"`)
	}
	return found
}

// biome-ignore lint/suspicious/noExplicitAny: a test renders pages whose props differ.
type AnyPage = Component<any>

/** A page of the Dashboard: its path under `src/routes/`, and the page component that renders it. */
export interface RoutePage {
	readonly path: string
	readonly page: AnyPage
}

/** Every page under `src/routes/`, so a page added there is guarded without an edit here. */
export async function pagesOfRoutes(): Promise<readonly RoutePage[]> {
	const files = [...new Bun.Glob("**/+page.svelte").scanSync({ cwd: import.meta.dir })].sort()
	const pages = files.map(async (file) => {
		const dir = file.slice(0, -"/+page.svelte".length)
		const path = dir === "" ? "/" : `/${dir}/`
		const imported = (await import(`${import.meta.dir}/${file}`)) as { default: AnyPage }
		return { path, page: imported.default }
	})
	return Promise.all(pages)
}

/** The page's place in the shell, so a test can render the layout around it. */
export const pageSnippet = createRawSnippet(() => ({ render: () => "<p>the page</p>" }))

/** The open plan menu, including a new plan. The shell draws it only while the menu is open. */
export function openPlanMenu(): string {
	return render(PlanMenuList, {
		props: {
			names: ["base"],
			selected: "base",
			rows: [{ name: "base", contentHash: "a", main: true, hasNotes: false, projected: true }],
			onChange: () => undefined,
			editable: true,
			onClose: () => undefined,
		},
	}).body
}
