# @trajectonomics/tax

Pure, deterministic statutory tax calculation engine with subpaths for Thailand (`@trajectonomics/core/tax/th`) and the United States (`@trajectonomics/core/tax/us`), covering 2026 federal tax plus all 50 state income tax systems and the District of Columbia.

## Install

Not published. It ships inside the `traj` CLI through [`packages/core`](../README.md); inside this
repository, depend on `@trajectonomics/core` with `workspace:*` and import its `tax` subpaths.

## Quick start

Thailand, from `@trajectonomics/core/tax/th`:

```ts
import { calculateThTax } from "@trajectonomics/tax/th"

const { currency, taxableIncome, totalTax } = calculateThTax({
	filingStatus: "single",
	income: { section40_1: 800_000 },
})

console.log(currency, taxableIncome, totalTax)
```

```text
THB 640000 48500
```

`thBracketWalk` takes integer satang, while `calculateThTax` returns THB major units: convert with `toMinorUnits` first (`progressiveTax` is then in satang).

```ts
import { toMinorUnits } from "@trajectonomics/tax"
import { calculateThTax, thBracketWalk } from "@trajectonomics/tax/th"

const r = calculateThTax({
	filingStatus: "single",
	income: { section40_1: 800_000 },
})

console.log(thBracketWalk(toMinorUnits(r.taxableIncome, "THB")).progressiveTax)
```

```text
4850000
```

The United States, from `@trajectonomics/core/tax/us`, with the optional state layer:

```ts
import { calculateUsTax } from "@trajectonomics/tax/us"

const { currency, taxableIncome, totalTax } = calculateUsTax({
	filingStatus: "single",
	income: { w2Wages: 85_000 },
	state: "CA",
})

console.log(currency, taxableIncome, totalTax)
```

```text
USD 68900 19888.36
```

Each call returns a Tax Result; its `breakdown` carries the itemized audit trail (allowances, bracket slices, credits) behind the summary figures above.

`calculateThTax` also returns `assumptions`: the statutory figures the computation used whose source is not yet confirmed (`reported` when only a secondary source states the figure, `unsourced` when none was read), each as `{ path, value, status, note }`. It is empty when every figure used is confirmed, and it never changes a tax figure. `thLevyAssumptions` reads the same list from an emitted Levy and one period's Measure values.

## United States State Tax

`calculateUsTax` accepts an optional `state` code (`AL` through `WY` plus `DC`). When present, the result includes `breakdown.state` with state taxable income, bracket slices, personal/dependent credits, state withholding, and net state tax, and the state liability is folded into the top-level `totalTax` and `netTaxPayable`.

- Nine no-income-tax states (`AK`, `FL`, `NV`, `NH`, `SD`, `TN`, `TX`, `WA`, `WY`) return zero state tax and zero state rates.
- Sixteen flat-rate states (including `LA` and `OH`, which are single-rate in 2026) and twenty-five graduated-rate states plus `DC` use their 2026 standard deductions, personal/dependent exemptions, and statutory bracket tables.
- `MA` includes the 4% millionaire surtax, `CA` includes the 1% mental health services surtax, and `ME` includes the 2% high-income surcharge.
- State inputs also include `stateDependents`, `stateWithholding`, and `stateCredits` (`nonRefundable` / `refundable`).
- State calculations start from federal AGI and apply the state standard deduction, personal/dependent exemptions or credits, and the state bracket table. Top-level `marginalRate` is the federal ordinary rate plus the state marginal rate. Head-of-household uses the state's joint schedule in `NJ`, `OR`, and `OK` and the single schedule elsewhere unless a dedicated table is encoded (`CA`, `MN`, `NY`, `ME`); head-of-household and separate-filer standard deductions outside the federal-conforming states are derived (1.5x single, joint/2). Top-level `withholding` is federal-only: `breakdown.state.withholding` carries state withholding, and `netTaxPayable` subtracts both. `stateDependents`, `stateWithholding`, and `stateCredits` require a `state` code and throw otherwise. Separate filers use half the joint thresholds in `MN` and `WI`; `MO` joint returns use doubled single thresholds (each spouse taxed on half). Known gaps: Utah's credit phase-out, Connecticut/Illinois/Maryland/Oregon/Rhode Island/Wisconsin income-tested phase-outs, and the Maryland capital-gains and Minnesota net-investment-income surtaxes are not modeled; New York uses the 2025 return rate schedule; Nebraska head-of-household uses the single schedule; head-of-household brackets outside the states listed in the parameter tables fall back to the single schedule. Local/city income taxes, state itemized deductions, and income-tested phase-outs not encoded in the parameter tables are out of scope.

## Thailand Levy for sim-core

`@trajectonomics/core/tax/th` exports `emitThLevy(profile)`, which freezes one TH 2026 taxpayer profile into a [sim-core](https://github.com/trajectonomics/trajectonomics/tree/main/packages/core/sim) `Levy`. The emitted graph uses only `const`, `tally`, `add`, `sub`, `min`, `max`, `scale`, and `pick`, so sim-core evaluates it in exact integer satang without importing this package. The dependency points this way only: the package takes a dev-dependency on `@trajectonomics/sim` for its golden corpus. That dependency pins `0.2.0-alpha.4`, the first published version that exports `evaluateMeasures` (the stable `0.1.0` predates it); nothing in the built package imports it.

The profile fixes the filing status, the fixed allowances (personal, spouse, children, parents, disabled care, social security, life/health insurance, parent health insurance, spouse life insurance, mortgage interest, and donation requests), the standard-versus-actual expense elections, the Section 40(4) final-withholding elections with the Section 47 bis corporate rate, and the Levy identity (`id` defaults to `th-2026-pit`, period to 1 January, settlement to 31 March). Income, expense, and contribution amounts are not in the profile: they arrive as Flow tallies under the labels below.

`Levy.due` is the audited `tax.net_payable` Measure: regular tax (the larger of the progressive brackets and the Section 48(2) minimum gross tax) plus final withholding tax, less the final withholding and Section 47 bis credits. It equals `calculateThTax(...).netTaxPayable` when the input carries no Section 48(5) separate sheet, no Section 48(4) real estate transfer, and no other withholding. Payroll withholding is out of scope: the caller puts `prepaymentBps` on its Flows and the Settlement corrects it.

Audited Measure ids are exported as `ThLevyMeasureId` (`assessable.total`, `expenses.total`, `allowances.total`, `taxable.income`, `tax.progressive`, `tax.minimum`, `tax.regular`, `tax.final_withholding`, `credit.dividend`, `tax.total`, `tax.net_payable`).

```ts
import { emitThLevy, ThLevyIncomeLabel } from "@trajectonomics/tax/th"

const levy = emitThLevy({ filingStatus: "single", allowances: { children: { totalCount: 1 } } })
// Label income Flows with ThLevyIncomeLabel values and contribution Flows with
// ThLevyContributionLabel values; sim-core tallies them and settles `levy.due`.
```

### Income tally labels (`gross` basis)

| Label | Income class |
| --- | --- |
| `income.section40_1` | Section 40(1) employment |
| `income.section40_2` | Section 40(2) service and hire of work |
| `income.section40_3` | Section 40(3) royalties, goodwill, copyright |
| `income.section40_4` | Section 40(4) income with no source election |
| `income.section40_4.interest` | Section 40(4) interest |
| `income.section40_4.dividends` | Section 40(4) dividends |
| `income.section40_4.digitalAssets` | Section 40(4) digital asset income |
| `income.section40_5.building` | Section 40(5) building rental |
| `income.section40_5.agriculturalLand` | Section 40(5) agricultural land rental |
| `income.section40_5.nonAgriculturalLand` | Section 40(5) non-agricultural land rental |
| `income.section40_5.vehicles` | Section 40(5) vehicle rental |
| `income.section40_5.other` | Section 40(5) other rental |
| `income.section40_6.medical` | Section 40(6) medical profession |
| `income.section40_6.law` | Section 40(6) law profession |
| `income.section40_6.engineering` | Section 40(6) engineering profession |
| `income.section40_6.architecture` | Section 40(6) architecture profession |
| `income.section40_6.accounting` | Section 40(6) accounting profession |
| `income.section40_6.fineArts` | Section 40(6) fine arts profession |
| `income.section40_6.other` | Section 40(6) other liberal profession |
| `income.section40_7` | Section 40(7) contracting with materials |
| `income.section40_8.general` | Section 40(8) general business and commerce |
| `income.section40_8.entertainer` | Section 40(8) entertainer (tiered expense) |

Section 40(4) is split into four labels because each source carries its own final-withholding election; every other class is one label per Section 40 input field, so no income is pooled across different statutory expense rates.

### Contribution tally labels (`funded` basis)

| Label | Allowance |
| --- | --- |
| `allowance.retirement.rmf` | RMF contribution |
| `allowance.retirement.ssf` | SSF contribution; allows nothing for 2026, the deduction ended with income received on 31 December 2024 (ADR 0007) |
| `allowance.retirement.pvd` | PVD contribution |
| `allowance.retirement.gpf` | GPF contribution |
| `allowance.retirement.nsf` | National Savings Fund contribution |
| `allowance.retirement.pension_life` | Pension life insurance premium |
| `allowance.thai_esg` | ThaiESG contribution |

The golden corpus in `src/th/tests/levy-golden.test.ts` generates over 3,000 deterministic cases — every bracket boundary, every expense and allowance ceiling on both sides, the minimum gross tax thresholds, and half-satang ties in the brackets, the minimum gross tax, and the Section 47 bis credit — and asserts that eleven audited Measures match `calculateThTax` to the satang for each one.

## Commands

- `bun run check`: Complete verification suite (`lint`, `check:th-sources`, `typecheck`, `test` with 100% coverage, `build`, `check:readme`, `lint:package`).
- `bun run check:readme`: Check this README against the built package. Every `ts` fence is a complete module: it is typechecked against the built declarations, run against the built runtime, and, when a `text` fence follows it, its stdout must equal that fence exactly. Every backticked name shaped like the public API must be exported by an entry point.
- `bun run build`: Build ESM and CJS bundles via `tsdown`.
- `bun test`: Run test suite with 100% coverage enforcement.
- `bun run typecheck`: Run strict TypeScript compiler checks.
- `bun run lint`: Lint with Biome (zero warnings allowed).
- `bun run format`: Auto-format and organize imports with Biome.
- `bun run lint:package`: Validate package manifests and type exports with `publint` and `@arethetypeswrong/cli`.

## Releasing

This package is not published. It ships inside the `traj` CLI's binaries through
[`packages/core`](../README.md), so a change here reaches users in the next `cli-vX.Y.Z` release; see
[docs/runbooks/release.md](../../../docs/runbooks/release.md). `package.json` says
`0.0.0-development` on purpose and is never edited by hand.

## License

AGPL-3.0-only
