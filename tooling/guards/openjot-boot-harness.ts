import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { Language } from "../../packages/language/src/index"
import {
	chooseFromPreferences,
	isLanguage,
	languageFromCookie,
} from "../../packages/language/src/index"

/** The repo root, from `tooling/guards/`. */
const REPO_ROOT = join(import.meta.dir, "..", "..")
const SITE = join(REPO_ROOT, "apps", "openjot", "site", "public")

const bootSource = readFileSync(join(SITE, "boot.js"), "utf8")

/** The comparison page's built html, read beside its scripts. */
export const indexSource: string = readFileSync(join(SITE, "index.html"), "utf8")

/** One run of boot.js' inputs. */
export interface BootInput {
	readonly query?: string
	readonly cookie?: string
	readonly stored?: string
	readonly preferences?: readonly string[]
	readonly fallback?: string
}

/** What boot.js painted: `<html lang>` and `data-lang`. */
export interface BootAnswer {
	readonly lang: string
	readonly dataLang: string | undefined
}

/** Run boot.js with fake globals, the way the browser runs it before first paint. */
export function boot(input: BootInput = {}): BootAnswer {
	const attributes = new Map<string, string>()
	const root = {
		lang: "unset",
		setAttribute(name: string, value: string): void {
			attributes.set(name, value)
		},
	}
	const document = { documentElement: root, cookie: input.cookie ?? "" }
	const location = { search: input.query ?? "" }
	const navigator = {
		languages: input.preferences ?? [],
		language: input.fallback ?? "",
		userAgent: "",
	}
	const storage = {
		getItem(name: string): string | null {
			return name === "moojot_site_lang" ? (input.stored ?? null) : null
		},
	}
	const run = new Function(
		"document",
		"location",
		"navigator",
		"localStorage",
		"URLSearchParams",
		bootSource,
	)
	run(document, location, navigator, storage, URLSearchParams)
	return { lang: root.lang, dataLang: attributes.get("data-lang") }
}

/** The Language the whole order must answer, composed from the shared package itself. */
export function expectedLanguage(input: BootInput): Language {
	const query = new URLSearchParams(input.query ?? "").get("lang")?.trim().toLowerCase()
	if (query !== undefined && isLanguage(query)) return query
	const cookie = languageFromCookie(input.cookie ?? null)
	if (cookie !== undefined) return cookie
	const stored = input.stored?.trim().toLowerCase()
	if (stored !== undefined && isLanguage(stored)) return stored
	const preferences = input.preferences ?? []
	if (preferences.length > 0) return chooseFromPreferences(undefined, preferences)
	return chooseFromPreferences(undefined, [input.fallback ?? ""])
}
