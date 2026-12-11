import type { TaxResult, TaxSystem } from "../core/system"
import { calculateThTax } from "./calculate"
import type { ThBreakdown, ThTaxInput } from "./types"

/**
 * Thailand Tax System implementation for 2026.
 *
 * Implements TaxSystem contract for `@trajectonomics/tax/th`.
 * `taxYear` is the latest sourced year (2026 today): compare a requested year
 * against `th.taxYear` / `TH_2026_PARAMETERS.taxYear` before relying on a
 * result. `calculateThTax` rejects any other year; `emitThLevy` takes no
 * `taxYear` field and always emits the 2026 parameters.
 */
export const th: TaxSystem<ThTaxInput, "THB", ThBreakdown> = {
	jurisdiction: "TH",
	taxYear: 2026,
	currency: "THB",
	calculate(input: ThTaxInput = {}): TaxResult<"THB", ThBreakdown> {
		return calculateThTax(input)
	},
}
