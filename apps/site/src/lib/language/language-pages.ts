import type { LanguagePage, PageKind } from "./language-page"
import { homePage } from "./language-page-entries"
import {
	openJotPage,
	openRetirePage,
	platformPage,
	syncPage,
} from "./language-product-page-entries"
import { LANGUAGES } from "./languages"
import { OPENJOT_LANGUAGES } from "./openjot-dictionary"
import { OPENRETIRE_LANGUAGES } from "./openretire-dictionary"
import { PLATFORM_LANGUAGES } from "./platform-dictionary"
import { SYNC_LANGUAGES } from "./sync-dictionary"

export type { LanguagePage, PageKind }

/** Every page the Site builds: its homes first, then each Language's product pages. */
export function languagePages(): readonly LanguagePage[] {
	return Object.freeze([
		...LANGUAGES.map((entry) => homePage(entry.language)),
		...OPENRETIRE_LANGUAGES.map((entry) => openRetirePage(entry.language)),
		...OPENJOT_LANGUAGES.map((entry) => openJotPage(entry.language)),
		...SYNC_LANGUAGES.map((entry) => syncPage(entry.language)),
		...PLATFORM_LANGUAGES.map((entry) => platformPage(entry.language)),
	])
}
