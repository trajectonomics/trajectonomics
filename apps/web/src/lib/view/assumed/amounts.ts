import type { ScenarioDocument } from "../../contract"
import { splitPath } from "../document-path"
import { change, keepOf, type Prefilled } from "./prefilled"
import type { AssumedGroup, AssumedLine, AssumedSubject } from "./types"

/** The group of the pre-filled amounts, each line changed on the page its Flow is edited on. */
export function amounts(
	items: readonly Prefilled[],
	doc: ScenarioDocument,
	search: string,
): AssumedGroup[] {
	const lines: (AssumedLine & { subject: AssumedSubject })[] = items.flatMap((item) => {
		const [section, id, field] = splitPath(item.path)
		if (section !== "flows" || id === undefined || field !== "amount") return []
		if (typeof item.value !== "string") return []
		const income = doc.flows.some((flow) => flow.id === id && flow.kind === "income")
		return [
			{
				key: item.path,
				subject: { kind: "flow" as const, id },
				amount: { value: item.value, currency: doc.currency },
				link: change(income === true ? "/income/" : "/expenses/", search),
				keep: keepOf(item),
			},
		]
	})
	const [first] = lines
	if (first === undefined) return []
	const why = "So the plan starts from your numbers."
	const sentence =
		lines.length === 1
			? { subject: first.subject, text: "Set the amount of {name}", why }
			: { subject: null, text: `Set the amounts of ${lines.length} incomes and expenses`, why }
	return [{ key: "amounts", sentence, lines, link: null }]
}
