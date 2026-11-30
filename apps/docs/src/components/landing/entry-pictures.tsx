import type { IconName } from "@trajectonomics/brand/current/icons.mjs"
import { Fragment } from "react"
import {
	QUICKSTART_AS_OF,
	QUICKSTART_CURRENCY,
	QUICKSTART_NET_WORTH,
} from "../../lib/quickstart-figure"
import { Icon } from "../Icon"

/**
 * The audience entries' pictures: each is decoration for the eye only (aria-hidden), because the
 * card's link and description already carry the meaning to a screen reader.
 */

/** The label above a picture's content. */
function PictureLabel({ children }: { readonly children: string }) {
	return (
		<p className="font-mono text-xs uppercase tracking-widest text-fd-muted-foreground">
			{children}
		</p>
	)
}

/** The Operator entry's picture: a balance command and its answer. */
export function TerminalPicture() {
	return (
		<div
			aria-hidden="true"
			className="rounded-md border bg-fd-secondary p-3 font-mono text-xs text-fd-muted-foreground"
		>
			<p>$ traj balance --as-of {QUICKSTART_AS_OF}</p>
			<p className="mt-1 text-fd-foreground">
				{QUICKSTART_NET_WORTH} {QUICKSTART_CURRENCY}
			</p>
		</div>
	)
}

/** The three steps a contributor takes, each with a small brand glyph. */
const CONTRIBUTION_STEPS: readonly { readonly label: string; readonly icon: IconName }[] = [
	{ label: "Report", icon: "file-text" },
	{ label: "Change", icon: "pen-line" },
	{ label: "Check", icon: "check" },
]

/** The Contributor entry's picture: Report, Change, Check. */
export function ContributionPicture() {
	return (
		<div
			aria-hidden="true"
			className="flex items-center gap-2 rounded-md border bg-fd-secondary p-3 text-xs text-fd-secondary-foreground"
		>
			{CONTRIBUTION_STEPS.map((step, at) => (
				<Fragment key={step.label}>
					<span className="flex items-center gap-1.5">
						<Icon name={step.icon} className="size-3.5 shrink-0" />
						{step.label}
					</span>
					{at < CONTRIBUTION_STEPS.length - 1 ? (
						<span className="text-fd-muted-foreground">→</span>
					) : null}
				</Fragment>
			))}
		</div>
	)
}

/** The Agent routes' source: one docs page, read as Markdown. */
export function DocsPagePicture() {
	return (
		<div className="agent-source flex flex-col gap-1 rounded-md border bg-fd-card p-5">
			<PictureLabel>Source</PictureLabel>
			<p className="text-base font-semibold">Any docs page</p>
			<p className="text-xs text-fd-muted-foreground">as Markdown</p>
		</div>
	)
}
