import type { LanguagePage } from "../language/language-pages"
import { languagePages } from "../language/language-pages"
import type { BuiltFile } from "./built-files"
import { fileAt } from "./built-files"

/** One built page with the config it was built from. */
export interface BuiltLanguagePage {
	readonly page: LanguagePage
	readonly file: BuiltFile
}

/** The pages the build actually produced, so a rule judges a page that is there and not one it expects. */
export function builtLanguagePages(files: readonly BuiltFile[]): readonly BuiltLanguagePage[] {
	return languagePages().flatMap((page) => {
		const file = fileAt(files, page.buildFile)
		return file === undefined ? [] : [Object.freeze({ page, file })]
	})
}

/**
 * Whether a page ends with a product footer: OpenRetire and Sync do, and so does every page that is not
 * the organisation's own. OpenJot ends with the organisation footer (ADR 0046).
 */
export function carriesProductFooter(page: LanguagePage): boolean {
	return page.kind !== "home" && page.kind !== "platform" && page.kind !== "openjot"
}

/**
 * The organisation's own pages, whose footer and Structured data are the organisation's: its home, the
 * Platform page, and OpenJot (ADR 0045, ADR 0046, root ADR 0001).
 */
export function builtOrganisationPages(files: readonly BuiltFile[]): readonly BuiltLanguagePage[] {
	return builtLanguagePages(files).filter(({ page }) => !carriesProductFooter(page))
}

/** The pages whose footer is a product's: every page but the organisation's own (ADR 0045, #1193). */
export function builtProductPages(files: readonly BuiltFile[]): readonly BuiltLanguagePage[] {
	return builtLanguagePages(files).filter(({ page }) => carriesProductFooter(page))
}

/** The OpenRetire pages the build actually produced: the product page whose hero carries the window and prompt. */
export function builtOpenRetirePages(files: readonly BuiltFile[]): readonly BuiltLanguagePage[] {
	return builtLanguagePages(files).filter(({ page }) => page.kind === "openretire")
}
