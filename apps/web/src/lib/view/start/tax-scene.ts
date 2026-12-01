/** The picture step Tax draws (design H §3): the echo before a save and the CLI's first full year after one. Pure:
 * the model's values, placed; no figure is ever added up. */
import { taxEcho } from "./tax-echo"
import type { TaxFigure } from "./tax-figure"
import type { TaxScene } from "./tax-scene-types"
import type { TaxModel } from "./tax-types"
import type { ScenePerson } from "./you-scene"

export type {
	TaxChips,
	TaxEcho,
	TaxIncomeEcho,
	TaxLine,
	TaxScene,
} from "./tax-scene-types"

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
			...echo.incomes.flatMap((one) => one.lines),
			...echo.chips.flatMap((one) => one.chips.map((chip) => `${one.name}: ${chip}`)),
			...(figure?.summary ?? []),
		],
	}
}
