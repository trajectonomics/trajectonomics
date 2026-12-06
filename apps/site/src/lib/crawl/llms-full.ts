import { ROOT_LANGUAGE } from "../language/language"
import { dictionaryFor } from "../language/languages"
import { openJotDictionaryFor } from "../language/openjot-dictionary"
import { orgDictionaryFor } from "../language/org-dictionary"
import { INSTALL_PROMPT, SKILLS_LICENCE_URL } from "../site"
import { ABSOLUTE_OPENJOT_URL } from "../site/openjot"
import { ABSOLUTE_OPENRETIRE_URL } from "../site/openretire"
import { ALONE, FAQ, FEATURES, HEADLINE, RELEASE, WITH_TRAJ } from "./llms-full-parts"
import { linkLine, renderLlms, section } from "./llms-markdown"

/** The full Answer engine file's built path, relative to the Worker's assets root. */
export const LLMS_FULL_FILE = "llms-full.txt"

/** The organisation home's words: the file opens with the goal and both products (ADR 0045). */
const organization = orgDictionaryFor(ROOT_LANGUAGE)

/** The OpenRetire page's words, in the same root Language. */
const dictionary = dictionaryFor(ROOT_LANGUAGE)

/** The OpenJot page's words, in the same root Language. */
const openJot = openJotDictionaryFor(ROOT_LANGUAGE)

/** The Site's one address, named in full because the file is read away from the Site. */
const ADDRESS_LINES = [
	linkLine(organization.documentTitle, "https://trajectonomics.com/"),
	linkLine(dictionary.documentTitle, ABSOLUTE_OPENRETIRE_URL),
]

/** The OpenJot page: its address, its summary and the app it describes. */
const OPENJOT_LINES = [
	linkLine(openJot.documentTitle, ABSOLUTE_OPENJOT_URL),
	"",
	openJot.description,
]

/**
 * The full Answer engine file at `/llms-full.txt`: the organisation's goal, then OpenRetire's words
 * in the root Language, rendered as Markdown. It carries the two demo transcripts, which the page no
 * longer shows, so it says more than the page: the exchanges, the setup and the JSON answer are only
 * here. Every line of that copy is still the owner's own Dictionary text (ADR 0045).
 */
export const LLMS_FULL_TXT = renderLlms(organization.documentTitle, organization.description, [
	section("Address", ADDRESS_LINES),
	section("OpenRetire", [
		linkLine(dictionary.documentTitle, ABSOLUTE_OPENRETIRE_URL),
		"",
		dictionary.description,
	]),
	section(HEADLINE, [dictionary.heroSubline, "", RELEASE]),
	section(dictionary.actionHeading, [
		dictionary.actionLede,
		"",
		...ALONE,
		"",
		...WITH_TRAJ,
		"",
		dictionary.featureShotAlts.join("\n\n"),
	]),
	section(dictionary.featuresHeading, FEATURES),
	section(dictionary.faqHeading, FAQ),
	section("OpenJot", OPENJOT_LINES),
	section("Install", [INSTALL_PROMPT]),
	section("License", [linkLine(dictionary.licence, SKILLS_LICENCE_URL)]),
])
