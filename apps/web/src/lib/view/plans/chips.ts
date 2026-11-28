import type { Fi, ProjectionChance, Read } from "../../contract"
import { formatMonth, formatShare, trimPercent } from "../../format"
import { agesText } from "../household/model"
import type { PersonNames } from "../item-names"

/** The FI answer of a card: the month and the ages on it, or that the plan does not reach it. */
export type CardFi =
	| {
			readonly reachable: true
			readonly month: string
			readonly ages: string | null
			/** The chip's tone: the CLI states an FI date, so the card says it is reachable. */
			readonly tone: "success"
	  }
	| { readonly reachable: false; readonly tone: "neutral" }

/** The chance of success of a card, when the Snapshot holds the read. */
export interface CardChance {
	readonly share: string
	/** The Market paths the CLI ran. */
	readonly paths: number
	/** The Market paths that held, as the CLI states the count. */
	readonly succeeded: number
	/** "success" only when every path held; otherwise neutral, as on the Plan page: a path that ran out is told on Chance, not flagged here. */
	readonly tone: "success" | "neutral"
}

/** The ages a reachable FI answer states: "age 54", or each person's when the household has several. */
function agesOf(
	ages: Extract<Fi["fi"], { reachable: true }>["ages"],
	people: PersonNames,
): string | null {
	if (ages.length === 0) return null
	const [only] = ages
	if (ages.length === 1 && only !== undefined) return `age ${only.age}`
	return agesText(ages, people)
}

/** A card's FI answer and its chip's tone, from the CLI's `fi` read. Null without the read. */
export function fiOf(read: Read<Fi> | undefined, people: PersonNames): CardFi | null {
	if (read === undefined || !read.ok) return null
	const result = read.data.fi
	if (!result.reachable) return { reachable: false, tone: "neutral" }
	return {
		reachable: true,
		month: formatMonth(result.fiDate),
		ages: agesOf(result.ages, people),
		tone: "success",
	}
}

/** A card's chance of success and its chip's tone. Every path held only when the CLI's counts are equal. */
export function chanceOf(read: Read<ProjectionChance> | undefined): CardChance | null {
	if (read === undefined || !read.ok) return null
	const { succeeded, paths, successBps } = read.data
	return {
		share: trimPercent(formatShare(successBps)),
		paths,
		succeeded,
		tone: succeeded === paths ? "success" : "neutral",
	}
}
