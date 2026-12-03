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

/** Whether a page ends with a product footer: every page but the organisation's home (ADR 0045). */
export function carriesProductFooter(page: LanguagePage): boolean {
	return page.kind !== "home"
}

/** The organisation's homes, whose footer and Structured data are the organisation's (ADR 0045). */
export function builtOrganisationPages(files: readonly BuiltFile[]): readonly BuiltLanguagePage[] {
	return builtLanguagePages(files).filter(({ page }) => page.kind === "home")
}

/** The pages whose footer is a product's: every page but the organisation's home (ADR 0045). */
export function builtProductPages(files: readonly BuiltFile[]): readonly BuiltLanguagePage[] {
	return builtLanguagePages(files).filter(({ page }) => carriesProductFooter(page))
}

/** The OpenRetire pages the build actually produced: the product page whose hero carries the window and prompt. */
export function builtOpenRetirePages(files: readonly BuiltFile[]): readonly BuiltLanguagePage[] {
	return builtLanguagePages(files).filter(({ page }) => page.kind === "openretire")
}
