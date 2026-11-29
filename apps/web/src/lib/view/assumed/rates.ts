/** The groups of the pre-filled rates: inflation, what Accounts grow at and what debts charge. Pure. */
import { formatBps } from "../../format/bps"
import { percentWords } from "../../format/percent"
import { splitPath } from "../document-path"
import { change, keepOf, type Prefilled } from "./prefilled"
import type { AssumedGroup, AssumedSubject } from "./types"

/** One pre-filled rate: its item, its Account and the percent as a sentence reads it. */
export interface Rate {
	readonly item: Prefilled
	readonly subject: AssumedSubject
	readonly percent: string
}

const percentOf = (bps: number): string => percentWords(formatBps(bps))

export function inflation(items: readonly Prefilled[], search: string): AssumedGroup[] {
	return items.flatMap((item) => {
		if (item.path !== "economy.inflation" || typeof item.value !== "number") return []
		const percent = percentOf(item.value)
		const line = { key: item.path, text: `Inflation: ${percent}% a year`, keep: keepOf(item) }
		return [
			{
				key: "inflation" as const,
				sentence: {
					subject: null,
					text: "Set the inflation rate this plan uses",
					why: "So the plan starts from your numbers.",
				},
				lines: [line],
				link: change("/settings/assumptions/", search),
			},
		]
	})
}

/** The pre-filled rates of the Accounts, in the CLI's order. */
export function ratesOf(items: readonly Prefilled[]): Rate[] {
	return items.flatMap((item) => {
		const [section, id, field] = splitPath(item.path)
		if (section !== "accounts" || id === undefined || field !== "rate") return []
		if (typeof item.value !== "number") return []
		return [{ item, subject: { kind: "account" as const, id }, percent: percentOf(item.value) }]
	})
}

/** The action of one side's rates: what to set for one Account, for several alike, and when they differ. */
const WORDS = {
	"account-rates": {
		one: "Set the growth rate for {name}",
		same: (n: number) => `Set the growth rate for ${n} accounts`,
		differ: (n: number) => `Set the growth rates for ${n} accounts`,
		line: (percent: string) => `${percent}% a year`,
		why: "So the plan starts from your numbers.",
		href: "/settings/assumptions/",
	},
	"debt-rates": {
		one: "Set the interest rate {name} charges",
		same: (n: number) => `Set the interest rate ${n} debts charge`,
		differ: (n: number) => `Set the interest rates ${n} debts charge`,
		line: (percent: string) => `${percent}% interest`,
		why: "So the plan starts from your numbers.",
		href: "/assets-and-debts/",
	},
}

export function rateGroup(
	key: keyof typeof WORDS,
	rates: readonly Rate[],
	search: string,
): AssumedGroup[] {
	const [first] = rates
	if (first === undefined) return []
	const words = WORDS[key]
	const alike = rates.every((rate) => rate.percent === first.percent)
	const sentence =
		rates.length === 1
			? { subject: first.subject, text: words.one, why: words.why }
			: {
					subject: null,
					text: alike ? words.same(rates.length) : words.differ(rates.length),
					why: words.why,
				}
	const lines = rates.map(({ item, subject, percent }) => ({
		key: item.path,
		subject,
		text: words.line(percent),
		keep: keepOf(item),
	}))
	return [{ key, sentence, lines, link: change(words.href, search) }]
}
