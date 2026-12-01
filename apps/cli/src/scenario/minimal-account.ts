import type { AssetRule } from "@trajectonomics/core/sim"

/**
 * The minimal template's one Account, also declared by an as-of template whose Ledger has no open
 * asset, so a plan always has somewhere to land its surplus (cli ADR-0044, ADR-0033).
 */
export const CASH_ACCOUNT: AssetRule = { id: "cash", kind: "asset", rate: 0 }
