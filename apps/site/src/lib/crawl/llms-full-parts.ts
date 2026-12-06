import { ROOT_LANGUAGE } from "../language/language"
import { dictionaryFor } from "../language/languages"
import { FI_DEMO_COMMAND, FI_DEMO_OUTPUT, FI_DEMO_SETUP_COMMANDS } from "../site"

/** The OpenRetire page's words, in the root Language the full file is written in. */
const dictionary = dictionaryFor(ROOT_LANGUAGE)

/** The headline as one line, the accent run last in it as the page writes it. */
export const HEADLINE = `${dictionary.heroHeadingPrefix} ${dictionary.heroHeadingAccent}`

/** The pill's two runs: the licence and the release, both facts the page prints. */
export const RELEASE = `${dictionary.heroLicence} · ${dictionary.heroVersion}`

/**
 * The comment above each setup command, in order: what happens before it. This file is the only place
 * the setup is written out, because the page's install window shows the prompt alone. The template's
 * `--as-of` reads the ledger, so the balance is recorded first.
 */
const SETUP_NOTES: readonly string[] = [
	"# First-time setup:",
	"# Record your balance in the ledger first: an opening on or before the as-of date.",
	"# Fill base.json with your numbers, then apply it.",
]

/** The setup commands, each under the comment that says what comes before it. */
const SETUP_LINES = FI_DEMO_SETUP_COMMANDS.flatMap((command, at) => {
	const note = SETUP_NOTES[at]
	return note === undefined ? [command] : [note, command]
})

/** The line above the demo command: the question that command answers. */
const ASK_NOTE = "# Ask when you reach financial independence:"

/** The demo this file carries: the setup, the command an agent runs and the abridged JSON answer. */
const DEMO = [
	"```bash",
	...SETUP_LINES,
	"",
	ASK_NOTE,
	FI_DEMO_COMMAND,
	"```",
	"",
	"```json",
	...FI_DEMO_OUTPUT,
	"```",
]

/** A line of one transcript: the speaker, then what they say. */
const line = (speaker: string, said: string) => `- ${speaker}: ${said}`

/** The agent alone's exchange, in the order this file tells it. */
export const ALONE = [
	`**${dictionary.actionWithoutLabel}**`,
	"",
	line(dictionary.actionYou, dictionary.actionQuestion),
	line(dictionary.actionAgent, dictionary.actionGuesses[0] ?? ""),
	line(dictionary.actionYou, dictionary.actionReask),
	line(dictionary.actionAgent, dictionary.actionGuesses[1] ?? ""),
	line(dictionary.actionYou, dictionary.actionExplain),
	line(dictionary.actionAgent, dictionary.actionGuessReason),
	line(dictionary.actionYou, dictionary.actionSure),
	line(dictionary.actionAgent, dictionary.actionConfession),
]

/** The agent with traj's exchange: the guide question, the sheet, the figure it asks for, then the CLI. */
export const WITH_TRAJ = [
	`**${dictionary.actionWithLabel}**`,
	"",
	line(dictionary.actionYou, dictionary.actionQuestion),
	line(dictionary.actionAgent, dictionary.actionGuideQuestion),
	line(dictionary.actionYou, `${dictionary.actionAttach} (${dictionary.actionAttachName})`),
	line(dictionary.actionAgent, dictionary.actionNeedMore),
	line(dictionary.actionYou, dictionary.actionData),
	line(dictionary.actionAgent, dictionary.actionSkillLine),
	"",
	...DEMO,
	"",
	line(dictionary.actionAgent, `${dictionary.actionAnswer} (${dictionary.actionProvenance})`),
]

/** Every feature, its title and its sentence, in the order the page lists them. */
export const FEATURES = dictionary.featureTitles.map(
	(title, index) => `- **${title}**: ${dictionary.featureCopies[index] ?? ""}`,
)

/** The FAQ as the page shows it: each question in bold, then its answer. */
export const FAQ = dictionary.faqQuestions.flatMap((question, index) => [
	`- **${question}** ${dictionary.faqAnswers[index] ?? ""}`,
])
