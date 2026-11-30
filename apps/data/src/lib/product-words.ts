/** The exact words the product page shows, beside the pure display logic that formats its figures. */

/** The reading states and the section names around the numbers. */
export const PRODUCT_LOADING = "Loading numbers…"
export const PRODUCT_LOAD_ERROR = "Could not load the numbers"
export const PRODUCT_RETRY = "Retry"
export const COUNTING_HEADING = "How we count"
export const COLLECT_HEADING = "What traj collects"
export const SENT_HEADING = "Sent"
export const NEVER_HEADING = "Never sent"

/** The one line at the top of the page. */
export const PRODUCT_LEDE = "Early days. Small numbers, shown as they are."

/** Why there are no breakdowns yet, behind the masthead's InfoTip. */
export const BREAKDOWN_NOTE =
	"Breakdowns by command, version or operating system will appear once at least 10 people use traj every week."

export const BREAKDOWN_LABEL = "Why there are no breakdowns yet"

/** The people rule, in words, as the ADR and the HogQL query decide it. */
export const PEOPLE_RULE =
	"A person counts when their install ran traj on at least 2 different UTC days in the last 35 days, and at least once in the last 7 days. The owner's machines are left out. Why: package scanners and one-off sandboxes run it once on one day and are not people."

/** Why a jump needs checking before it is believed. */
export const PEOPLE_RULE_CAVEAT =
	"The count comes from anonymous events anyone could send, so a sudden jump would be checked before we believe it. An agent that runs a released traj on two days also counts."

/** The caveat in the people tile's InfoTip. */
export const PEOPLE_NOTE =
	"Counts only installs that leave usage counting on. Anyone who turned it off, CI runs and development builds are not counted, so the real number may be higher."

export const PEOPLE_LABEL = "Who the people count leaves out"
export const COUNTING_LABEL = "How a weekly person is counted"

/** The three-step rule as a strip, after its first sentence. */
export const COUNT_STEPS: readonly string[] = [
	"2+ days in 35",
	"1+ in the last 7",
	"Our machines left out",
]

/** "What traj collects": checked against apps/cli/src/telemetry/event.ts and ADR 0045. */
export const COLLECT_SENT: readonly string[] = [
	"command name",
	"exit code",
	"error code",
	"output format",
	"version",
	"OS",
	"architecture",
	"random id",
]

export const COLLECT_NEVER: readonly string[] = [
	"ledger",
	"arguments",
	"flag values",
	"file paths",
	"account names",
	"amounts",
	"data directory",
	"environment variables",
]

/** Where the counted event goes, and the one disclosure its InfoTip carries. */
export const SENT_DESTINATION = "To PostHog, EU"
export const SENT_LABEL = "What PostHog sees"
export const SENT_TIP =
	"PostHog sees the request's IP address like any web request. One traj_command_run event is sent per counted run, with the error code only when there is one."

/** How to turn counting off, and the event's exact fields. */
export const OPT_OUT_LABEL = "Turn it off"
export const OPT_OUT_COMMANDS: readonly string[] = ["traj telemetry off", "DO_NOT_TRACK=1"]
export const EVENT_SOURCE_LABEL = "Event source"

/** The source of truth for the event's exact fields. */
export const TELEMETRY_SOURCE_URL =
	"https://github.com/trajectonomics/trajectonomics/blob/main/apps/cli/src/telemetry/event.ts"

/** How the page-view figure is counted, as the three surfaces' analytics code decides it. */
export const VIEWS_TIP =
	"Counted by our own page script on the main site (OpenJot included), the docs and the blog, not on this data site. These are page views, not people: without the cookie, every view looks like a new person. Browsers sending Do Not Track or Global Privacy Control are not counted. Our own visits and some bots are included, and anyone could send these events, so a sudden jump would be checked before we believe it. Days are UTC."

export const VIEWS_LABEL = "How website page views are counted"
