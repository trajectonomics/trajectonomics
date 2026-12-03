import { ROOT_LANGUAGE } from "../language/language"
import { ABSOLUTE_CLEAN_URL, dictionaryFor } from "../language/languages"
import { openJotDictionaryFor } from "../language/openjot-dictionary"
import { orgDictionaryFor } from "../language/org-dictionary"
import {
	DOCS_CLI_INSTALL_URL,
	DOCS_CLI_URL,
	DOCS_URL,
	GITHUB_CLI_URL,
	GITHUB_SKILLS_URL,
	INSTALL_PROMPT,
	ONBOARDING_SKILL_URL,
	SKILLS_LICENCE_URL,
} from "../site"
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

/** The Docs Portal's pages, under the footer's own words for them. The file states them in full. */
const DOCS_LINES = [
	linkLine(openRetire.footerDocsLink, DOCS_URL),
	linkLine(openRetire.footerCliDocsLink, DOCS_CLI_URL),
	linkLine(openRetire.footerInstallLink, DOCS_CLI_INSTALL_URL),
]

/** The two repositories that hold traj and the skills that operate it. */
const SOURCE_LINES = [
	linkLine(openRetire.footerCliRepo, GITHUB_CLI_URL),
	linkLine(openRetire.footerSkillsRepo, GITHUB_SKILLS_URL),
]

/** The Onboarding skill, and the one sentence the Site prints for a coding agent to follow. */
const INSTALL_LINES = [linkLine("traj-onboarding", ONBOARDING_SKILL_URL), "", INSTALL_PROMPT]

/**
 * The short Answer engine file at `/llms.txt`: what the Site is, where its pages and sources are,
 * and how an agent installs traj. Every word and URL is a constant the pages already state.
 */
export const LLMS_TXT = renderLlms(dictionary.heroEyebrow, dictionary.description, [
	section("Site", SITE_LINES),
	section("Docs", DOCS_LINES),
	section("Source", SOURCE_LINES),
	section("Install", INSTALL_LINES),
	section("License", [linkLine(openRetire.licence, SKILLS_LICENCE_URL)]),
])
