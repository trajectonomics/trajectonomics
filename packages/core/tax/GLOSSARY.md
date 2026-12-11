# Tax Core

A pure, deterministic, multi-jurisdiction individual income tax calculation domain covering statutory rules across jurisdictions (Thailand Revenue Code and United States Federal, FICA/SECA, and State tax systems).

## Core Concepts

**Source Manifest**:
The tracked table (`references/th/SOURCES.md`, `references/SOURCES.md`) recording, for each statutory figure a jurisdiction applies, the parameter path, the figure as its document prints it, the citation naming the section and the instrument that sets it, the document URL and anchor, the date it was read, and the result: the figure matched the engine, was derived by hand from documented figures, rests on a secondary source only, or is unsourced.
_Avoid_: Bibliography, citation list, audit log

**Transcribed Corpus**:
Test cases whose expected figures come from a source document, or from hand arithmetic over documented figures written into the test, and never from the package under test, so a failure means the engine diverged from the statute rather than from itself.
_Avoid_: Golden corpus, snapshot, fixture dump

**Jurisdiction**:
A sovereign country (identified by ISO 3166-1 alpha-2 code, such as `TH` or `US`) whose statutory tax code governs a tax calculation.
_Avoid_: Locale, country code, region

**Tax System**:
A self-contained statutory ruleset for a specific Jurisdiction across supported Tax Years, accepting a jurisdiction-specific filing input and returning a standardized Tax Result.
_Avoid_: Calculator, plugin, engine instance

**Tax Year**:
The statutory calendar period (e.g., `2026`) whose brackets, caps, exemptions, and rates govern a filing. On the `th` system, `taxYear` names the latest sourced year — 2026 today, said by `th.taxYear` and `TH_2026_PARAMETERS.taxYear` — so a requested year is compared against that value before it is relied on. `calculateThTax` accepts only that year; a year with no sourced parameters of its own has none yet and uses the latest sourced year's rules (ADR 0011).
_Avoid_: Fiscal year, current year

**Minor Unit**:
The smallest indivisible integer subunit of an ISO 4217 currency (such as `satang` for `THB` or `cent` for `USD`) in which all internal monetary arithmetic is performed. Amounts enter in major units and are rounded to the nearest minor unit, half away from zero, so sub-satang (or sub-cent) input is silently rounded rather than rejected.
_Avoid_: Float, decimal amount

**Statutory Cap**:
The maximum allowable monetary amount or percentage permitted by law for an expense deduction, allowance, or credit, above which any requested input is clamped rather than rejected.
_Avoid_: Hard validation limit, maximum input

**Tax Result**:
The standardized output envelope produced by any Tax System, containing top-level summary figures (gross income, total deductions, taxable income, total tax, net tax payable or refund, effective rate, marginal rate, currency) and a jurisdiction-specific Breakdown.
_Avoid_: Tax response, calculation summary

**Bracket Walk**:
Where a Thai net taxable income sits in the Section 48(1) schedule (`thBracketWalk`): one slice per bracket with the income inside it and its tax, the marginal rate and the income left before the next bracket. Units: satang in, satang out, so convert a Tax Result's major-unit figures first. Its marginal rate is the rate of the bracket the last satang of the income falls in, so an income exactly on a bracket's upper edge is in the bracket the edge closes, with nothing left. This differs from the marginal rate of a Tax Result, which is the rate of the next unit (income plus one) and so is the next bracket's rate on an edge.
_Avoid_: Marginal rate, bracket evaluation

**Breakdown**:
The itemized audit trail inside a Tax Result showing requested versus allowed deductions, bracket-by-bracket slices, special regime computations, and credits.
_Avoid_: Debug log, trace

## Thailand (`TH`)

**Assessable Income**:
Gross income categorized under Thailand Revenue Code Section 40(1) through Section 40(8) before expense deductions or allowances.
_Avoid_: Gross salary, total earnings

**Expense Deduction**:
The statutory reduction subtracted directly from each Section 40(1)–40(8) Assessable Income category (either via a standard statutory percentage or actual substantiated expenses) before allowances are applied.
_Avoid_: Allowance, write-off

**Allowance**:
A statutory personal, family, insurance, social security, housing, retirement fund, or donation reduction (ค่าลดหย่อน) subtracted after Expense Deductions to arrive at Net Taxable Income.
_Avoid_: Expense deduction, credit

**Retirement Cluster**:
The group of Thai long-term retirement allowances (RMF, SSF, PVD, GPF, National Savings Fund, and pension life insurance) that are subject to both individual statutory limits and a combined 500,000 THB ceiling. SSF allows nothing from the 2025 tax year (ADR 0007), so it takes no room in the ceiling.
_Avoid_: Investment deduction

**Separate Sheet**:
The optional Section 48(5) computation (`ใบแนบ ภ.ง.ด.90/91`) that taxes one-time severance and retirement lump sums independently from regular Assessable Income. Labour-law severance (the default payment type) is first exempted up to the lesser of 400 days of last wage and 600,000 THB at any length of service; retirement payments get no exemption. With 5+ years of service the remainder takes 7,000 THB per year plus 50% expense and the schedule without a 0% tier; under 5 years only the non-exempt remainder joins Section 40(1).
_Avoid_: Bonus calculation

**Final Withholding Election**:
A taxpayer's statutory option under Section 40(4) or Section 48 to let source-withheld tax on interest, dividends, or property transfers stand as final rather than including the income in regular progressive brackets.
_Avoid_: Tax exemption

**Real Estate Transfer**:
The Section 48(4) separate computation for inherited, gifted, or sold property, applied to the official appraised value (ราคาประเมินทุนทรัพย์), not the sale price. Expense is a flat 50% for inheritance or gift, or the holding-year table for commercial acquisitions (92% at 1 year down to 50% at 8+), never both. Holding years above 10 count as 10. The net gain is averaged over the holding years, taxed on the schedule without a 0% tier (5% from the first baht), multiplied back by the holding years, and clamped at 20% of the gross transfer value.
_Avoid_: Capital gains tax

**Dividend Tax Credit**:
The Section 47 bis gross-up and tax credit granted when a taxpayer elects to include dividends from Thai corporate entities in regular progressive calculation to recover underlying corporate income tax. The grossed-up amount (dividend + credit) stays in Section 40(4) assessable income and the credit offsets tax payable.
_Avoid_: Dividend deduction

**Return**:
One income tax computation filed by one taxpayer, or by a married couple filing jointly under Section 57 sexies (ภ.ง.ด. 90/91). One Thai Levy models one Return. A couple who file separately have two Returns, and so two Levies.
_Avoid_: Filing, tax form, declaration

**Filer**:
A person whose income a Return holds, named by an id the caller chooses (`[a-z0-9-]{1,32}`, never `shared`). A joint Return has one or two Filers; a single or separate Return has one (ADR 0009).
_Avoid_: Taxpayer id, spouse slot, owner

**Filer label**:
A Tally label scoped to one Filer, written `<label>@<filer>`, such as `income.section40_1@partner`, and built only with `thFilerLabel`. A Levy with no Filers reads bare labels, as before ADR 0009.
_Avoid_: Person label, namespaced label, suffix

**Shared income**:
Income a couple cannot attribute to either spouse, which Section 57 sexies para 2 counts as half each. It is tallied under the reserved Filer `shared`. A separate Return reads half of it, rounded down. A joint Return of one Filer reads all of it. A joint Return of two Filers gives half to each Filer, the odd satang to the second, so the halves add up to the whole.
_Avoid_: Joint income, common income

**Filer expense ceiling**:
The 100,000 THB ceiling of the Section 42 bis (and 42 ter) standard expense, which each spouse has for their own Section 40(1)–(2) income even on a joint Return. A joint Levy of two Filers computes that expense once per Filer, each on the Filer's own income plus half of the shared income, and adds the two. Everything after it, the bracket walk included, runs once on the sums. An elected actual expense is one figure for the Return and is not repeated per Filer.
_Avoid_: Joint ceiling, couple's cap

**Own parents**:
The Filer's father and mother, the only parents a separate Return claims (Section 47(1)(ญ), RD FAQ). A joint Return, like a no-income-spouse Return, may also claim the spouse's parents (`spouseFather`, `spouseMother` in the object form of `parents`). A separate Return that names a spouse slot is refused at `allowance.parents.spouse`, not silently left without it (ADR 0010).
_Avoid_: Own-side parents, taxpayer's parents (the object form's `taxpayer*` slots are the Filer's own)

**Separate claim problem**:
One rule a pair of separate Returns breaks that only the two together can show, returned by `thSeparateClaimProblems` with a `ThSeparateClaimCode`: `OWN_PARENTS_OVER_TWO` (a Return claims more than its own two parents) and `MORTGAGE_OVER_CEILING` (with `sharedMortgage`, both Returns' interest on one co-borrowed loan adds up to more than 100,000). It does not check which parent or which disabled dependant each Return claims, because a count cannot show that; the caller states those claims (ADR 0010).
_Avoid_: Cross-Return validation, split check

**Minimum Gross Tax**:
The Section 48(2) alternative calculation equal to 0.5% of gross Assessable Income under Sections 40(2)–40(8) when such income is at least 120,000 THB, payable only if it exceeds 5,000 THB and exceeds progressive bracket tax.
_Avoid_: Alternative minimum tax

## United States (`US`)

**Adjusted Gross Income (AGI)**:
Total gross income minus statutory Schedule 1 Above-the-Line Adjustments, serving as the baseline for deduction floors, phase-outs, and state tax starting points.
_Avoid_: Net income

**Above-the-Line Adjustment**:
A statutory Schedule 1 reduction (such as traditional IRA, HSA, student loan interest, or 50% of Self-Employment Tax) subtracted from gross income to compute AGI regardless of whether the taxpayer itemizes.
_Avoid_: Itemized deduction

**Standard vs. Itemized Election**:
The choice between the fixed statutory Standard Deduction (adjusted for filing status, age 65+, and blindness) and the sum of Schedule A Itemized Deductions (subject to AGI floors and the SALT cap).
_Avoid_: Personal allowance

**Preferential Stacking**:
The statutory method that stacks Long-Term Capital Gains and Qualified Dividends on top of ordinary taxable income so they are taxed at preferential 0%, 15%, or 20% thresholds rather than ordinary brackets.
_Avoid_: Flat capital gains tax

**Alternative Minimum Tax (AMT)**:
The parallel federal tax calculation (Form 6251) that adds back preference items (such as SALT deductions and ISO bargain elements), applies the AMT exemption with phase-out, and taxes the remainder at 26% or 28%.
_Avoid_: Minimum gross tax

**Payroll & Self-Employment Tax (FICA / SECA)**:
Mandatory federal Social Security, Medicare, and Additional Medicare taxes levied on W-2 earned wages (FICA) and net self-employment earnings (Schedule SE / SECA) independently of income tax brackets.
_Avoid_: Withholding tax

**State Income Tax**:
The optional layer that applies one of the 50 state individual income tax systems or the District of Columbia to a federal adjusted gross income starting point, using that state's own standard deduction, personal/dependent exemptions or credits, and statutory bracket table. Nine states impose no wage income tax; the remaining states use either a single flat rate or a graduated schedule, with high-income surtaxes where enacted.
_Avoid_: Local tax, municipal tax

**State Parameter Verification**:
The per-state record (`UsStateVerification`) of how far a state's 2026 rates, brackets, deductions and exemptions have been checked against an official document: `official`, `partial`, `reported` or `unconfirmed`, mirrored row by row in `references/SOURCES.md` so a library consumer can see what to trust.
_Avoid_: Confidence score, accuracy flag

**South Carolina Income Adjusted Deduction (SCIAD)**:
The post-2025 South Carolina deduction (15,000 USD single and separate, 22,500 USD head of household, 30,000 USD joint) that replaced the federal standard deduction, reduced linearly as federal AGI rises above its start and floored to the next lowest 10 USD.
_Avoid_: Standard deduction, personal exemption

**State Surtax**:
An additional statutory rate applied above a state taxable-income threshold on top of the regular state bracket tax, such as the Massachusetts 4% millionaire surtax or the California 1% mental health services surtax.
_Avoid_: Marginal rate, bracket rate
