import { LANGUAGE_CHOICE_COOKIE } from "@trajectonomics/language"
import { CONSENT_COOKIE, VISITOR_COOKIE } from "../analytics/consent"
import { ROBOTS_FILE } from "../crawl/robots"
import { SITEMAP_FILE } from "../crawl/sitemap"
import { BLOG_PATH, DATA_PATH, DOCS_PATH } from "../site"
import type { Probe } from "./probe"
import { consent, personalised } from "./probe-consent"
import { PAGE_PROBES } from "./probe-pages"
import {
	answered,
	CHOICE_CACHE,
	choice,
	home,
	languageRedirect,
	moved,
	PAGE_MEDIA,
	probe,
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
	home("th", { acceptLanguage: "en" }),
	home("th", { country: "US" }),
	home("th", { cookie: `${LANGUAGE_CHOICE_COOKIE}=en` }),
	languageRedirect("/", "th"),
	languageRedirect("/", "th", { acceptLanguage: "th" }),
	languageRedirect("/", "th", { country: "TH" }),
	languageRedirect("/", "th", { cookie: `${LANGUAGE_CHOICE_COOKIE}=th` }),
	languageRedirect("/", "th", { cookie: `${LANGUAGE_CHOICE_COOKIE}=../../etc/passwd` }),
	languageRedirect("/", "th", { cookie: `${LANGUAGE_CHOICE_COOKIE}=zz` }),
	home("en", { acceptLanguage: "en", country: "TH" }),
	choice("th"),
	choice("en"),
	choice(null),
	moved("/en"),
	moved("/en/"),
	moved("/en/anything"),
	moved("/th", "/th/"),
	probe({ path: "/th/blog", status: 302, location: "/blog/th/", cacheControl: CHOICE_CACHE }),
	probe({
		path: "/th/blog/compare/openjot-vs-meowjot/",
		status: 302,
		location: "/blog/th/compare/openjot-vs-meowjot/",
		cacheControl: CHOICE_CACHE,
	}),
	answered("/th/anything", 404, null, PAGE_MEDIA),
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
	...PAGE_PROBES,
	home("en", { country: "US" }),
	home("th", { acceptLanguage: "ja" }),
	home("en", { cookie: `${LANGUAGE_CHOICE_COOKIE}=en`, acceptLanguage: "th" }),
])
