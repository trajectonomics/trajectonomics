import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { Language } from "../../packages/language/src/index"

const REPO_ROOT = join(import.meta.dir, "..", "..")
const appSource = readFileSync(
	join(REPO_ROOT, "apps", "openjot", "site", "public", "app.js"),
	"utf8",
)

/** One click on a language button: the cookies and localStorage it wrote, and what it painted. */
export interface ClickAnswer {
	readonly cookies: readonly string[]
	readonly stored: string | null
	readonly initialLang: string
	readonly lang: string
	readonly dataLang: string | undefined
}

/** Run app.js with fake globals and click one language button. */
export function click(hostname: string, language: Language): ClickAnswer {
	const attributes = new Map<string, string>()
	const root = {
		lang: "unset",
		getAttribute(name: string): string | null {
			return attributes.get(name) ?? null
		},
		setAttribute(name: string, value: string): void {
			attributes.set(name, value)
		},
	}
	const written: string[] = []
	const listeners = new Map<string, ((event: unknown) => void)[]>()
	const document = {
		documentElement: root,
		title: "",
		readyState: "loading",
		addEventListener(name: string, listener: (event: unknown) => void): void {
			const list = listeners.get(name) ?? []
			list.push(listener)
			listeners.set(name, list)
		},
		querySelectorAll(): readonly unknown[] {
			return []
		},
		createElement() {
			return { href: "", textContent: "", setAttribute() {} }
		},
	}
	Object.defineProperty(document, "cookie", {
		get: () => written.join("; "),
		set: (value: string) => void written.push(value),
	})
	const values = new Map<string, string>()
	const storage = {
		getItem(name: string): string | null {
			return values.get(name) ?? null
		},
		setItem(name: string, value: string): void {
			values.set(name, String(value))
		},
	}
	const window = { fetch: undefined, addEventListener() {}, matchMedia: undefined }
	const location = { hostname }
	const run = new Function("window", "document", "localStorage", "location", appSource)
	run(window, document, storage, location)
	const initialLang = root.lang
	const listener = listeners.get("click")?.[0]
	if (listener === undefined) throw new Error("app.js registered no click listener")
	const button = { getAttribute: () => language }
	listener({ target: { closest: () => button } })
	return {
		cookies: written,
		stored: values.get("moojot_site_lang") ?? null,
		initialLang,
		lang: root.lang,
		dataLang: attributes.get("data-lang"),
	}
}
