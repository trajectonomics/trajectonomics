import { ROOT_LANGUAGE } from "../language/language"
import { ABSOLUTE_CLEAN_URL, dictionaryFor } from "../language/languages"
import { openJotDictionaryFor } from "../language/openjot-dictionary"
import { orgDictionaryFor } from "../language/org-dictionary"
import { DOCS_URL, GITHUB_ORG_URL, GITHUB_REPO_URL, LICENCE_URL } from "../site"
import { ABSOLUTE_OPENJOT_URL } from "../site/openjot"
import { ABSOLUTE_OPENRETIRE_URL } from "../site/openretire"
import { linkLine, renderLlms, section } from "./llms-markdown"

/** The short Answer engine file's built path, relative to the Worker's assets root. */
export const LLMS_FILE = "llms.txt"

/** The words the file uses, taken from the Language a crawler falls back to, so none is invented. */
const dictionary = orgDictionaryFor(ROOT_LANGUAGE)

/** The OpenRetire page's words, in the same root Language. */
const openRetire = dictionaryFor(ROOT_LANGUAGE)

/** The OpenJot page's words, in the same root Language. */
const openJot = openJotDictionaryFor(ROOT_LANGUAGE)

/** The Site has one address, so it is listed once rather than once per Language (ADR 0045). */
const SITE_LINES = [
	linkLine(dictionary.heroEyebrow, ABSOLUTE_CLEAN_URL),
	linkLine(openRetire.documentTitle, ABSOLUTE_OPENRETIRE_URL),
	linkLine(openJot.documentTitle, ABSOLUTE_OPENJOT_URL),
]

/** The Docs Portal, where the product's developer detail lives, under the footer's own words for it. */
const DOCS_LINES = [linkLine(openRetire.footerDocsLink, DOCS_URL)]

/** The repository the apps are built in, and the organisation that publishes them. */
const SOURCE_LINES = [
	linkLine(dictionary.footerGithubLink, GITHUB_REPO_URL),
	linkLine(openRetire.org, GITHUB_ORG_URL),
]

/** The short Answer engine file at `/llms.txt`: what the Site is, where its pages, docs and source are. */
export const LLMS_TXT = renderLlms(dictionary.heroEyebrow, dictionary.description, [
	section("Site", SITE_LINES),
	section("Docs", DOCS_LINES),
	section("Source", SOURCE_LINES),
	section("License", [linkLine(openRetire.licence, LICENCE_URL)]),
])
