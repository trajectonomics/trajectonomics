import { ROOT_LANGUAGE } from "../language/language"
import { dictionaryFor } from "../language/languages"

/** The OpenRetire page's words, in the root Language the full file is written in. */
const dictionary = dictionaryFor(ROOT_LANGUAGE)

/** The headline as one line, the accent run last in it as the page writes it. */
export const HEADLINE = `${dictionary.heroHeadingPrefix} ${dictionary.heroHeadingAccent}`

/** Every feature, its title and its sentence, in the order the page lists them. */
export const FEATURES = dictionary.featureTitles.map(
	(title, index) => `- **${title}**: ${dictionary.featureCopies[index] ?? ""}`,
)

/** The FAQ as the page shows it: each question in bold, then its answer. */
export const FAQ = dictionary.faqQuestions.flatMap((question, index) => [
	`- **${question}** ${dictionary.faqAnswers[index] ?? ""}`,
])
