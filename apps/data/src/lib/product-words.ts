/** The exact words the product page shows, beside the pure display logic that formats its figures. */

/** The two lines at the top of the page. */
export const PRODUCT_INTRO: readonly string[] = [
	"We are early and the numbers are small. This page shows them as they are.",
	"Breakdowns by command, version or operating system will appear once at least 10 people use traj every week.",
]

/** The people rule, in words, as the ADR and the HogQL query decide it. */
export const PEOPLE_RULE =
	"A person counts when their install ran traj on at least 2 different UTC days in the last 35 days, and at least once in the last 7 days. The owner's machines are left out. Why: package scanners and one-off sandboxes run it once on one day and are not people."

/** Why a jump needs checking before it is believed. */
export const PEOPLE_RULE_CAVEAT =
	"The count comes from anonymous events anyone could send, so a sudden jump would be checked before we believe it. An agent that runs a released traj on two days also counts."

/** The caveat directly under the people tile. */
export const PEOPLE_NOTE =
	"Counts only installs that leave usage counting on. Anyone who turned it off, CI runs and development builds are not counted, so the real number may be higher."

/** "What we collect": checked against apps/cli/src/telemetry/event.ts and ADR 0045. */
export const COLLECTED_FIELDS =
	"Each run that counts sends one traj_command_run event: the command name, exit code, error code when there is one, output format, version, OS and architecture, under a random id. The event goes to PostHog's EU servers, which see the request's IP address like any web request."

export const NEVER_COLLECTED =
	"It never sends the ledger, arguments, flag values, file paths, account names, amounts, the data directory or environment variables."

export const OPT_OUT = "Turn it off with traj telemetry off, or DO_NOT_TRACK=1."

/** The source of truth for the event's exact fields. */
export const TELEMETRY_SOURCE_URL =
	"https://github.com/trajectonomics/trajectonomics/blob/main/apps/cli/src/telemetry/event.ts"
