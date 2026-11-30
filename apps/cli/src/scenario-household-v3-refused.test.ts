import { describe, expect, it } from "bun:test"
import { seedBase, setHousehold, shown } from "./scenario-household-support"
import { CHILD, V1, V2, V3 } from "./scenario-household-v3-support"
import { errorOf, scenarioHome } from "./scenario-test-support"

/** The pot entry the full household states, for a test that changes one field of it. */
const POT = { person: "me", amount: "15000.00", frequency: "monthly" } as const

/** A v3 household with one pot entry replaced. */
function withPot(entry: unknown): unknown {
	return { ...V3, pot: [entry] }
}

/** A v3 household whose third person, the child, states one v3 field. */
function childWith(field: "gender" | "work", value: string): unknown {
	return { ...V3, people: [...V3.people.slice(0, 2), { ...CHILD, [field]: value }] }
}

/** A version 1 or 2 household that states one version 3 key. */
function olderWith(version: 1 | 2, key: "gender" | "work" | "married" | "pot"): unknown {
	const base = version === 1 ? V1 : V2
	if (key === "married") return { ...base, married: true }
	if (key === "pot") return { ...base, pot: [POT] }
	const people = base.people.map((person, index) =>
		index === 0 ? { ...person, [key]: key === "gender" ? "woman" : "teacher" } : person,
	)
	return { ...base, people }
}

/** A version 1 or 2 household whose dependent states one version 3 field. */
function olderChildWith(version: 1 | 2, field: "gender" | "work"): unknown {
	const base = version === 1 ? V1 : V2
	const people = [
		...base.people.filter((person) => person.id !== CHILD.id),
		{ ...CHILD, [field]: field === "gender" ? "woman" : "teacher" },
	]
	return { ...base, people }
}

const REFUSED: [string, unknown, string, string][] = [
	["a dependent's gender", childWith("gender", "woman"), "document.people.2.gender", "dependent"],
	["a dependent's work", childWith("work", "teacher"), "document.people.2.work", "dependent"],
	[
		"married without a partner",
		{ ...V3, people: [V3.people[0]], married: true },
		"document.married",
		"no partner",
	],
	[
		"a pot entry for a dependent",
		withPot({ ...POT, person: "kid" }),
		"document.pot.0.person",
		"not the holder or the partner",
	],
	[
		"a pot entry for an unknown person",
		withPot({ ...POT, person: "nobody" }),
		"document.pot.0.person",
		"not the holder or the partner",
	],
	[
		"two pot entries for one adult",
		{ ...V3, pot: [POT, POT] },
		"document.pot.1.person",
		"already has a pot entry",
	],
	[
		"a negative pot amount",
		withPot({ ...POT, amount: "-1.00" }),
		"document.pot.0.amount",
		"0 or more",
	],
	[
		"a negative zero pot amount",
		withPot({ ...POT, amount: "-0.00" }),
		"document.pot.0.amount",
		"0 or more",
	],
	[
		"a pot amount with a trailing third place",
		withPot({ ...POT, amount: "1.500" }),
		"document.pot.0.amount",
		"two places",
	],
	[
		"a malformed pot amount",
		withPot({ ...POT, amount: "15,000" }),
		"document.pot.0.amount",
		"decimal",
	],
	[
		"a pot amount with more places than THB has",
		withPot({ ...POT, amount: "1.005" }),
		"document.pot.0.amount",
		"0 or more",
	],
	[
		"a pot frequency other than monthly",
		withPot({ ...POT, frequency: "yearly" }),
		"document.pot.0.frequency",
		"monthly",
	],
	["married false", { ...V3, married: false }, "document.married", "true"],
]

describe("scenario household, refused version 3 fields", () => {
	for (const [name, household, path, word] of REFUSED) {
		it(`refuses ${name} at ${path}, and writes nothing`, async () => {
			const home = scenarioHome()
			await seedBase(home)
			const res = await setHousehold(home, household)
			expect(res.code).toBe(2)
			const error = errorOf(res)
			expect(error.code).toBe("invalid_input")
			expect(error.path).toBe(path)
			expect(error.message.toLowerCase()).toContain(word.toLowerCase())
			expect((await shown(home)).household).toBeNull()
		})
	}

	for (const version of [1, 2] as const) {
		for (const key of ["gender", "work", "married", "pot"] as const) {
			it(`refuses ${key} in a version ${version} household with a hint to set version 3`, async () => {
				const home = scenarioHome()
				await seedBase(home)
				const res = await setHousehold(home, olderWith(version, key))
				expect(res.code).toBe(2)
				const error = errorOf(res)
				expect(error.code).toBe("invalid_input")
				expect(error.path).toBe(
					key === "gender" || key === "work" ? `document.people.0.${key}` : `document.${key}`,
				)
				expect(error.hint).toContain("schemaVersion")
				expect(error.hint).toContain("3")
				expect((await shown(home)).household).toBeNull()
			})
		}
	}

	for (const version of [1, 2] as const) {
		for (const field of ["gender", "work"] as const) {
			it(`refuses a dependent's ${field} in a version ${version} household with the dependent message`, async () => {
				const home = scenarioHome()
				await seedBase(home)
				const res = await setHousehold(home, olderChildWith(version, field))
				expect(res.code).toBe(2)
				const error = errorOf(res)
				expect(error.code).toBe("invalid_input")
				expect(error.path).toBe(`document.people.2.${field}`)
				expect(error.message.toLowerCase()).toContain("dependent")
				expect(error.hint).not.toContain("schemaVersion")
				expect((await shown(home)).household).toBeNull()
			})
		}
	}
})
