/** The picture step Tax draws (design H §3): the married ring and filing tag, each adult's claim chips, one dashed
 * wedge per Return before a save, and the CLI's first full year after one. Pure: no figure is ever added up. */

import type { TaxFigure } from "./tax-figure"
import type { TaxModel, TaxReturnView } from "./tax-types"
import { TAX_WORDS, taxChildChip, taxParentChip, taxSocialSecurityChip } from "./tax-words"
import type { ScenePerson } from "./you-scene"

/** One adult's claim chips, drawn under their avatar. */
export interface TaxChips {
	readonly person: string
	readonly name: string
	readonly chips: readonly string[]
}

/** One Return's dashed wedge before a save: fixed size, and no figure. */
export interface TaxWedge {
	readonly key: string
	readonly person: string
	readonly name: string
	readonly text: string
}

/** The echo before a save: the ring, the filing tag, the claim chips and one wedge per Return. */
export interface TaxEcho {
	readonly ring: boolean
	readonly tag: string | null
	readonly chips: readonly TaxChips[]
	readonly wedges: readonly TaxWedge[]
}

/** The whole picture: its echo, the after-save figure, and the summary a screen reader reads. */
export interface TaxScene {
	readonly echo: TaxEcho
	readonly figure: TaxFigure | null
	readonly people: readonly ScenePerson[]
	readonly summary: readonly string[]
}

/** The claim chips one Return draws: its social security, its children and its parents, when each is above zero. */
function chipsOf(ret: TaxReturnView): readonly string[] {
	const chips: string[] = []
	const social = ret.claims["socialSecurity"]
	if (ret.showSocialSecurity && social !== undefined && Number(social) > 0)
		chips.push(taxSocialSecurityChip(social))
	const children = Number(ret.claims["children"] ?? 0)
	if (children > 0) chips.push(taxChildChip(children))
	const parents = Number(ret.claims["parents"] ?? 0)
	if (parents > 0) chips.push(taxParentChip(parents))
	return chips
}

/** The filing tag the picture states: the filing choice, or "Separate returns" for an unmarried pair. */
function tagOf(model: TaxModel): string | null {
	if (model.ownReturns) return TAX_WORDS.taxSeparateReturns
	if (!model.showFiling) return null
	return model.filing === "joint" ? TAX_WORDS.taxTagTogether : TAX_WORDS.taxTagSeparate
}

/** The echo: a joint Return's chips sit under both adults, and every Return has its own wedge. */
export function taxEcho(model: TaxModel, people: readonly ScenePerson[]): TaxEcho {
	const adults = people.filter((person) => person.role !== "dependent")
	const chips = model.returns.flatMap((ret) => {
		const ids = ret.joint ? adults.map((person) => person.id) : [ret.person]
		return ids.map((id) => ({
			person: id,
			name: adults.find((person) => person.id === id)?.name ?? ret.name,
			chips: chipsOf(ret),
		}))
	})
	return {
		ring: model.married && model.hasPartner,
		tag: tagOf(model),
		chips,
		wedges: model.returns.map((ret) => ({
			key: ret.person,
			person: ret.person,
			name: ret.name,
			text: TAX_WORDS.taxAfterNext,
		})),
	}
}

/** The picture's echo, its after-save figure, and its screen-reader summary. */
export function taxScene(
	model: TaxModel,
	people: readonly ScenePerson[],
	figure: TaxFigure | null,
): TaxScene {
	const echo = taxEcho(model, people)
	return {
		echo,
		figure,
		people,
		summary: [
			...(echo.ring ? ["Married"] : []),
			...(echo.tag === null ? [] : [echo.tag]),
			...echo.chips.flatMap((one) => one.chips.map((chip) => `${one.name}: ${chip}`)),
			...(figure?.summary ?? []),
		],
	}
}
