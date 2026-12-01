/**
 * The field shapes of the `save-setup` body (design C and E): the people, the shared pot, the income and cost rows,
 * and the Accounts an owner is stated for. Pure; the body itself and its rules are `setup-edit.ts`.
 */
import { z } from "zod"
import { accountId } from "./close-account"

/** A birth month, as a household states it. */
const monthText = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "a month as YYYY-MM")

/** The gender an adult may state (cli ADR 0089); absent means not said. */
const genderText = z.enum(["woman", "man"])

/** The closed list of work an adult may state (cli ADR 0089). */
const workText = z.enum([
	"office",
	"government",
	"teacher",
	"health",
	"tech",
	"business",
	"freelance",
	"student",
	"homemaker",
	"retired",
	"other",
])

/** Who an income, a cost or an Account belongs to: the holder, the partner, or both. */
const ownerText = z.enum(["me", "partner", "shared"])

/** A plain amount, with no grouping: what `traj` reads in its decimal form. */
const amountText = z.string().regex(/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/, "a plain amount")

/** The CLI's own limit: `MAX = BigInt(Number.MAX_SAFE_INTEGER)` minor units, in `apps/cli/src/store/money.ts`,
 * read at the two places the setup's THB template states. */
const MAX_AMOUNT = BigInt(Number.MAX_SAFE_INTEGER)

/** An amount the CLI stores: no more minor units than a safe integer, at the setup's two places. The `BigInt` runs
 * only on the string `amountText` accepted; a malformed one is refused before it is read. */
const storedAmount = amountText.pipe(
	z.string().refine((text) => {
		const [whole = "0", fraction = ""] = text.split(".")
		return BigInt(whole + fraction.padEnd(2, "0")) <= MAX_AMOUNT
	}, "an amount the CLI stores"),
)

/** An income or a cost: above zero, because a total of 0 is no answer. */
const positiveAmount = storedAmount.refine(
	(text) => !/^0(?:\.0{1,2})?$/.test(text),
	"an amount above zero",
)

/** An age a household may state, or a stop age. */
export const age = z.number().int().min(0).max(150)

const flowFrequency = z.enum(["monthly", "annual"])
const inId = z.string().regex(/^in-\d+$/, "an income id such as in-1")
const outId = z.string().regex(/^out-\d+$/, "a cost id such as out-2")
const dependentId = z.string().regex(/^dep-\d+$/, "a dependent id such as dep-1")
const personBase = { name: z.string().max(80), born: monthText, lifeExpectancy: age }

const holder = z.strictObject({
	...personBase,
	id: z.literal("me"),
	role: z.literal("holder"),
	gender: genderText.optional(),
	work: workText.optional(),
})
const partner = z.strictObject({
	...personBase,
	id: z.literal("partner"),
	role: z.literal("partner"),
	gender: genderText.optional(),
	work: workText.optional(),
})
const dependent = z.strictObject({
	...personBase,
	id: dependentId,
	role: z.literal("dependent"),
	relation: z.enum(["child", "parent", "other"]),
})

/** One person the setup asks about: the holder, at most one partner, and any dependents. */
export const setupPerson = z.discriminatedUnion("role", [holder, partner, dependent])

/** One adult's monthly amount toward the household's one pot. */
export const setupPot = z.strictObject({ person: z.string().min(1), amount: storedAmount })

/** One income row. */
export const setupIncome = z.strictObject({
	id: inId,
	label: z.string().min(1).max(80),
	amount: positiveAmount,
	frequency: flowFrequency,
	earned: z.boolean(),
	owner: ownerText,
})

const until = z.union([
	z.strictObject({ person: z.string().min(1), age }),
	z.strictObject({ person: z.string().min(1), at: z.literal("lifeEnd") }),
])

/** One cost row, and the dependent's age or life end it stops at; with no `until` it runs to the plan's end. */
export const setupCost = z.strictObject({
	id: outId,
	label: z.string().min(1).max(80),
	amount: positiveAmount,
	frequency: flowFrequency,
	owner: ownerText,
	until: until.optional(),
})

/** One Account the ledger holds, and the person who owns it. */
export const setupAccountOwner = z.strictObject({ account: accountId, person: ownerText })
