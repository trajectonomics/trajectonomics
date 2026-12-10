# @trajectonomics/money

Pure decimal scaling: major units to integer **Minor Units** and back, for any currency, with the currency precision supplied by the caller.

Zero dependencies, no I/O, no clock, no randomness. It ships no currency table and never touches `Intl`, so the same code serves a statutory tax engine that must stay locale-free and an accounting ledger that resolves ISO 4217 codes from the runtime.

## What this is not

- Not a currency authority: it does not validate or normalise currency codes, and it does not know how many digits a currency has. The caller supplies `digits`.
- Not money arithmetic: rounding, percentages, gross-ups, statutory caps and currency-tagged types belong to the packages that need them.
- Not signed-policy: whether a negative amount is acceptable is the caller's decision, expressed through `allowNegative`.

## Install

Not published. It ships inside the `traj` CLI through [`packages/core`](../README.md). Inside this
repository, following these steps in order reaches a working import:

1. Add `"@trajectonomics/core": "workspace:*"` to the caller workspace package's `package.json`
   dependencies.
2. Run `bun install` from the repository root.
3. Build `packages/core` once: `bun run build` in `packages/core` (from the root,
   `cd packages/core && bun run build`). Until that `dist/` exists, importing
   `@trajectonomics/core/money` fails with `Cannot find module`.
4. Import from `@trajectonomics/core/money`, as in the example below.

## Example

Save this as `example.mjs` in a consumer package that depends on `@trajectonomics/core`, after the
steps above, and run `bun example.mjs`:

```js
import { fromMinorUnits, toMinorUnits } from "@trajectonomics/core/money"

console.log(toMinorUnits(1.005, 2))
console.log(toMinorUnits(1234, 0))
console.log(toMinorUnits(1.234, 3))
console.log(toMinorUnits(-1.14, 2, "netTaxPayable", { allowNegative: true }))
console.log(fromMinorUnits(1055, 2))
console.log(fromMinorUnits(500, 0))
```

Output:

```text
101
1234
1234
-114
10.55
500
```

## API

The fence below imports `@trajectonomics/money`: that is the packed-tarball surface
`scripts/check-dist.ts` (run by `bun run check`) verifies under Node, not a name to import in this
repository — here, use `@trajectonomics/core/money` as in [Install](#install) and
[Example](#example) above.

```ts
import { fromMinorUnits, MoneyValidationError, toMinorUnits } from "@trajectonomics/money"

toMinorUnits(1.005, 2) // 101 - 101 cents, not 100: float noise never decides
toMinorUnits(1234, 0) // 1234 - JPY has no fractional digits
toMinorUnits(1.234, 3) // 1234 - KWD has three
toMinorUnits(-1.14, 2, "netTaxPayable", { allowNegative: true }) // -114
toMinorUnits(-1.14, 2, { allowNegative: true }) // -114

fromMinorUnits(1055, 2) // 10.55
fromMinorUnits(500, 0) // 500
```

Evaluate the fence line by line in a REPL or editor — its bare expressions print nothing when pasted
into a file as-is, so wrap each in `console.log(...)` to run it (see [Example](#example)).

`toMinorUnits(amount, digits, fieldOrOptions?, options?)` expands the amount's shortest decimal representation and rounds half away from zero, so the result never depends on binary floating-point multiplication. Scientific-notation input is expanded onto those same decimal digits and rounded the same way, rather than mis-parsed or scaled as a double. The third argument is either the diagnostic field name or, when it is a plain object, the validation options under the default field (`amount`); an explicit fourth argument then wins over an object in the third position.

| Before: float multiplication | After: `toMinorUnits` |
|---|---|
| `1.005 * 100` is `100.49999999999999` | expands the shortest decimal `1.005` and rounds half away from zero |
| `Math.round(1.005 * 100)` → `100` | `toMinorUnits(1.005, 2)` → `101` |
| one cent short, silently | `101` cents |

`fromMinorUnits(minorUnits, digits, fieldOrOptions?, options?)` produces the major-unit form and normalises `-0` to `+0`, with the same third-argument rule under its default field (`minorUnits`). It converts back through `toMinorUnits` for every safe integer when `digits` is 0, and when the absolute Minor Units value is at most 10^15 for `digits` from 1 through 15. That range is the precision the caller may already pass (0 for `JPY`, 2 for `THB` and `USD`, 3 for `KWD`). A larger result is still a number, and it is not a Canonical Amount.

| `digits` | A `fromMinorUnits` result converts back to the same Minor Units when |
|---|---|
| `0` | it is any safe integer |
| `1`–`15` | the absolute Minor Units value is at most 10^15 |
| Above that bound (`1`–`15`) | still a number, but not a Canonical Amount — carry the integer Minor Units |

Both throw `MoneyValidationError` - carrying `field`, `value` and `reason` - when the precision is not a safe integer in `0..15`, the amount is `NaN` or infinite, a negative amount arrives without `allowNegative`, an amount is not an integer where one is required, or a result leaves the safe integer range. A precision (`digits`) failure always reports field `digits`, whatever diagnostic field the caller supplied for the amount.

The package's `import` and `require` entry points expose the same `MoneyValidationError` class object, so `instanceof` holds whichever condition a process loaded, even a process that loads both.

## Crossing a package boundary

Convert **once**, at the boundary you own, and carry integer Minor Units from there:

- A Canonical Amount from `fromMinorUnits` converts back to the same integer Minor Units: every safe integer at precision 0, and an absolute value of at most 10^15 at precision 1 through 15. Carry the integer Minor Units when the value is larger.
- A refund is negative. Pass `{ allowNegative: true }` when converting a net figure that can be below zero.
- Convert once, at the boundary you own. A second conversion of a major-unit value above that bound can move the integer by one Minor Unit.

## Commands

- `bun run check`: lint, typecheck, tests with 100% line coverage, build, the packed tarball's entries and README examples under Node, `publint --strict` and `attw`.
- `bun run test`: tests plus the coverage threshold.
- `bun run build`: the CJS bundle and its ESM facade via `tsdown`.

## Releasing

This package is not published. It ships inside the `traj` CLI's binaries through
[`packages/core`](../README.md), so a change here reaches users in the next `cli-vX.Y.Z` release; see
[docs/runbooks/release.md](../../../docs/runbooks/release.md). `package.json` says
`0.0.0-development` on purpose and is never edited by hand.

## License

AGPL-3.0-only
