import { LANGUAGE_CHOICE_COOKIE } from "@trajectonomics/language"
import { CONSENT_COOKIE, VISITOR_COOKIE } from "../analytics/consent"
import { ROBOTS_FILE } from "../crawl/robots"
import { SITEMAP_FILE } from "../crawl/sitemap"
import { BLOG_PATH, DATA_PATH, DOCS_PATH } from "../site"
import { OPENJOT_PATH } from "../site/openjot"
import { OPENRETIRE_PATH } from "../site/openretire"
import { PLATFORM_PATH } from "../site/platform"
import { SYNC_PATH } from "../site/sync"
import type { Probe } from "./probe"
import {
	answered,
	choice,
	consent,
	home,
	moved,
	PAGE_MEDIA,
	page,
	personalised,
	ROBOTS_MEDIA,
	SITEMAP_MEDIA,
} from "./probe-requests"

/** A visitor id a probe sends as the one the Worker must write into the page. */
const VISITOR_ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c"

export type { Probe, ProbeFailure, ProbeFailureCode, ProbeResponse } from "./probe"

/**
 * Every probe the local Worker must answer: the address in each Language the four inputs choose,
 * the choice link, every old prefix, both kinds of miss, both Crawler files, and the consent answers
 * the banner's links and the home they personalise.
 */
export const PROBES: readonly Probe[] = Object.freeze([
	home("th"),
	home("th", { acceptLanguage: "th" }),
	home("th", { country: "TH" }),
	home("th", { cookie: `${LANGUAGE_CHOICE_COOKIE}=th` }),
	home("en", { acceptLanguage: "en", country: "TH" }),
	home("th", { cookie: `${LANGUAGE_CHOICE_COOKIE}=../../etc/passwd` }),
	home("th", { cookie: `${LANGUAGE_CHOICE_COOKIE}=zz` }),
	choice("th"),
	choice("en"),
	choice(null),
	moved("/en"),
	moved("/en/"),
	moved("/en/anything"),
	moved("/th"),
	moved("/th/"),
	moved("/th/anything"),
	answered("/no-such-page", 404, "en", PAGE_MEDIA),
	answered("/__mf-preload.js", 404, null, PAGE_MEDIA),
	answered(DOCS_PATH, 404, null, PAGE_MEDIA),
	answered(BLOG_PATH, 404, null, PAGE_MEDIA),
	answered(DATA_PATH, 404, null, PAGE_MEDIA),
	answered(`/${SITEMAP_FILE}`, 200, null, SITEMAP_MEDIA),
	answered(`/${ROBOTS_FILE}`, 200, null, ROBOTS_MEDIA),
	consent("granted"),
	consent("denied"),
	consent("reset"),
	personalised(
		"th",
		{ cookie: `${CONSENT_COOKIE}=granted; ${VISITOR_COOKIE}=${VISITOR_ID}` },
		{ contains: [`data-consent="granted"`, `data-visitor="${VISITOR_ID}"`] },
	),
	personalised(
		"th",
		{ cookie: `${CONSENT_COOKIE}=granted` },
		{ contains: [`data-consent="granted"`, `data-visitor="`], setsConsent: "visitor" },
	),
	personalised(
		"th",
		{ cookie: `${CONSENT_COOKIE}=denied` },
		{ contains: [`data-consent="denied"`], lacks: ["data-visitor"] },
	),
	personalised(
		"th",
		{ secGpc: "1" },
		{ contains: [`data-consent="denied"`], lacks: ["data-visitor"] },
	),
	{ ...home("th"), lacks: ['data-consent="'] },
	page(OPENRETIRE_PATH, "th", {}, ["OpenRetire"]),
	page(OPENRETIRE_PATH, "en", { acceptLanguage: "en" }, ["OpenRetire"]),
	page(OPENRETIRE_PATH, "th", { country: "TH" }, ["OpenRetire"]),
	choice("th", OPENRETIRE_PATH),
	consent("granted", OPENRETIRE_PATH),
	moved("/openretire", OPENRETIRE_PATH),
	page(OPENJOT_PATH, "th", {}, ["OpenJot"]),
	page(OPENJOT_PATH, "en", { acceptLanguage: "en" }, ["OpenJot"]),
	page(OPENJOT_PATH, "th", { country: "TH" }, ["OpenJot"]),
	choice("th", OPENJOT_PATH),
	consent("granted", OPENJOT_PATH),
	moved("/openjot", OPENJOT_PATH),
	page(SYNC_PATH, "th", {}, ["OpenRetire Sync"]),
	page(SYNC_PATH, "en", { acceptLanguage: "en" }, ["OpenRetire Sync"]),
	page(SYNC_PATH, "th", { country: "TH" }, ["OpenRetire Sync"]),
	choice("th", SYNC_PATH),
	consent("granted", SYNC_PATH),
	moved("/sync", SYNC_PATH),
	page(PLATFORM_PATH, "th", {}, ["Trajectonomics"]),
	page(PLATFORM_PATH, "en", { acceptLanguage: "en" }, ["Trajectonomics"]),
	page(PLATFORM_PATH, "th", { country: "TH" }, ["Trajectonomics"]),
	choice("th", PLATFORM_PATH),
	consent("granted", PLATFORM_PATH),
	moved("/platform", PLATFORM_PATH),
	home("en", { country: "US" }),
	home("th", { acceptLanguage: "ja" }),
	home("en", { cookie: `${LANGUAGE_CHOICE_COOKIE}=en`, acceptLanguage: "th" }),
])
