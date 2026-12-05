import { checkLanguageHomes } from "./language-home"
import { checkOpenJotPages } from "./openjot-pages"
import { checkOpenRetirePages } from "./openretire-pages"
import { checkPlatformPages } from "./platform-pages"
import { checkSyncPages } from "./sync-pages"

/**
 * The rules that judge the pages built in every Language: one home per Language, then one check per
 * product page, so a page that left the build is named at its own path (#1193).
 */
export const PAGE_RULES = [
	checkLanguageHomes,
	checkOpenRetirePages,
	checkOpenJotPages,
	checkSyncPages,
	checkPlatformPages,
] as const
