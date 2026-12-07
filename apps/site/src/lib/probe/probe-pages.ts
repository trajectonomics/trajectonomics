import { localizedPath } from "../language/languages"
import { OPENJOT_PATH } from "../site/openjot"
import { OPENRETIRE_PATH } from "../site/openretire"
import { PLATFORM_PATH } from "../site/platform"
import { SYNC_PATH } from "../site/sync"
import type { Probe } from "./probe"
import { consent } from "./probe-consent"
import { choice, languageRedirect, moved, page } from "./probe-requests"

/** Each product page's own probes: its Thai copy, its root, the choice link, the consent link and its old address. */
export const PAGE_PROBES: readonly Probe[] = Object.freeze([
	page(localizedPath("th", OPENRETIRE_PATH), "th", {}, ["OpenRetire"]),
	page(localizedPath("th", OPENRETIRE_PATH), "th", { acceptLanguage: "en" }, ["OpenRetire"]),
	languageRedirect(OPENRETIRE_PATH, "th", { country: "TH" }),
	page(OPENRETIRE_PATH, "en", { acceptLanguage: "en" }, ["OpenRetire"]),
	choice("th", OPENRETIRE_PATH),
	consent("granted", OPENRETIRE_PATH),
	moved("/openretire", OPENRETIRE_PATH),
	page(localizedPath("th", OPENJOT_PATH), "th", {}, ["OpenJot"]),
	page(localizedPath("th", OPENJOT_PATH), "th", { acceptLanguage: "en" }, ["OpenJot"]),
	languageRedirect(OPENJOT_PATH, "th", { country: "TH" }),
	page(OPENJOT_PATH, "en", { acceptLanguage: "en" }, ["OpenJot"]),
	choice("th", OPENJOT_PATH),
	consent("granted", OPENJOT_PATH),
	moved("/openjot", OPENJOT_PATH),
	page(localizedPath("th", SYNC_PATH), "th", {}, ["OpenRetire Sync"]),
	page(localizedPath("th", SYNC_PATH), "th", { acceptLanguage: "en" }, ["OpenRetire Sync"]),
	languageRedirect(SYNC_PATH, "th", { country: "TH" }),
	page(SYNC_PATH, "en", { acceptLanguage: "en" }, ["OpenRetire Sync"]),
	choice("th", SYNC_PATH),
	consent("granted", SYNC_PATH),
	moved("/sync", SYNC_PATH),
	page(localizedPath("th", PLATFORM_PATH), "th", {}, ["Trajectonomics"]),
	page(localizedPath("th", PLATFORM_PATH), "th", { acceptLanguage: "en" }, ["Trajectonomics"]),
	languageRedirect(PLATFORM_PATH, "th", { country: "TH" }),
	page(PLATFORM_PATH, "en", { acceptLanguage: "en" }, ["Trajectonomics"]),
	choice("th", PLATFORM_PATH),
	consent("granted", PLATFORM_PATH),
	moved("/platform", PLATFORM_PATH),
])
