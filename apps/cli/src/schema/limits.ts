import { PROGRAM_NAME } from "../program-name" /**
 * What this version cannot do, published by `traj schema` so a plan is not built on it (#151). A
 * person asked for each of these and found only a refusal, or nothing at all: `traj schema` is the
 * one page a caller reads before writing anything, so the gaps belong there beside the commands.
 *
 * Each entry states the limit and the way around it, and nothing here promises work that is not in
 * this build. A gap that ships is deleted from this file, never left to rot.
 */
export type NotSupported = {
	/** The thing asked for, in the words a person would use for it. */
	feature: string
	/** What the build does instead, and how to get the effect today. */
	detail: string
}

export const NOT_SUPPORTED: readonly NotSupported[] = [
	{
		feature: "A currency other than THB",
		detail: `Every Account is in THB and \`${PROGRAM_NAME} account add\` refuses another code. A Scenario document may state another \`currency\`, and the projection then refuses it at \`scenario.currency\`.`,
	},
	{
		feature: "Return shocks and a safest-return stress",
		detail: `The chance of success ships: \`${PROGRAM_NAME} projection chance\` reports the share of seeded Market paths that hold to the Horizon, and \`${PROGRAM_NAME} projection path\` and \`${PROGRAM_NAME} projection model\` read the same Return model. What this build still lacks is a one-off return shock and a safest-return stress. \`${PROGRAM_NAME} fi\` still reports the survival date on one deterministic Projection, and no \`--method\` or \`--threshold\` flag sets a probability on that date.`,
	},
	{
		feature: 'A retirement date, as in "retire at 60"',
		detail:
			"No flag states one, and the Scenario document has no `retireAt`: state it with a Milestone. Add one whose `date` criterion is the retirement date (`scenario apply --add milestones=<json>`), then set each earned Flow's `endAt` to that Milestone's id, so the Flow lands only strictly before it. No flag sets `endAt` on a Flow that lacks it, so the key goes in an edited document, because `scenario fork --set` replaces a path that already exists and cannot add one.",
	},
]
