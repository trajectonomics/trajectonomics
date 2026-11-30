import { describe, expect, test } from "bun:test"
import { emptyLedger, noLedger } from "./fixtures.test-support"
import { account, BLANK_NET_WORTH, withLedger } from "./ledger-fixtures.test-support"
import { doneSteps, startAccess, startRedirect, startRoute } from "./route"
import {
	flow,
	type LedgerAccount,
	type PlanParts,
	planLedger,
	setupHousehold,
} from "./route-fixtures.test-support"

const BANK = [account("a-bank", "Bank", "asset")]

/** The empty ledger's plan list, unread: no start screen may call it a plan the setup did not make. */
function unreadPlans() {
	const base = emptyLedger()
	return {
		...base,
		reads: {
			...base.reads,
			scenarios: {
				argv: ["scenario", "list", "--json"],
				ok: false as const,
				error: { code: "database_busy", exitCode: 2, message: "Busy." },
			},
		},
	}
}

/** The setup plan after its last step, which marks setup over. */
function finishedLedger() {
	return planLedger({
		...at("stop"),
		parts: { ...at("stop").parts, milestones: [{ id: "stop-work" }] },
	})
}

/** The parts of a setup plan that has finished the steps before the one named. */
interface SetupLedger {
	readonly accounts: readonly LedgerAccount[]
	readonly parts: PlanParts
}

/** A setup plan that has finished the steps before the one named. */
function at(step: "work" | "spending" | "have" | "tax" | "stop"): SetupLedger {
	const flows = [
		...(step === "work" ? [] : [flow("in-1", "income")]),
		...(step === "work" || step === "spending" ? [] : [flow("out-1", "expense")]),
	]
	return {
		accounts: step === "tax" || step === "stop" ? BANK : [],
		parts: { flows, taxed: step === "stop" },
	}
}

describe("startRoute", () => {
	test("is Welcome with no ledger", () => {
		expect(startRoute(noLedger())).toBe("/start/")
	})

	test("is You with a ledger that holds nothing", () => {
		expect(startRoute(emptyLedger())).toBe("/start/you/")
	})

	test("asks each step in turn", () => {
		expect(startRoute(planLedger(at("work")))).toBe("/start/work/")
		expect(startRoute(planLedger(at("spending")))).toBe("/start/spending/")
		expect(startRoute(planLedger(at("have")))).toBe("/start/have/")
		expect(startRoute(planLedger(at("tax")))).toBe("/start/tax/")
		expect(startRoute(planLedger(at("stop")))).toBe("/start/stop/")
	})

	test("counts tax as done with no income, and skips it", () => {
		const ledger = planLedger({
			accounts: BANK,
			parts: { household: setupHousehold({ work: "student" }), flows: [flow("out-1", "expense")] },
		})
		expect(startRoute(ledger)).toBe("/start/stop/")
	})

	test("is Overview once the stop-work Milestone exists", () => {
		expect(startRoute(finishedLedger())).toBe("/")
	})

	test("is Overview for a plan a CLI user made", () => {
		expect(startRoute(planLedger({ name: "base", parts: { household: null } }))).toBe("/")
	})

	test("is Overview for a ledger with accounts and no plan", () => {
		expect(startRoute(withLedger(noLedger(), BANK, [], BLANK_NET_WORTH))).toBe("/")
	})

	test("is Overview when a read it needs failed", () => {
		expect(startRoute(unreadPlans())).toBe("/")
	})
})

describe("startAccess", () => {
	test("is Welcome with no ledger, editable or not", () => {
		expect(startAccess(noLedger(), true)).toBe("welcome")
		expect(startAccess(noLedger(), false)).toBe("welcome")
	})

	test("is the setup with an empty ledger or a setup plan", () => {
		expect(startAccess(emptyLedger(), true)).toBe("setup")
		expect(startAccess(planLedger(), true)).toBe("setup")
	})

	test("draws the setup read-only where a page cannot write", () => {
		expect(startAccess(planLedger({ name: "base", parts: { household: null } }), false)).toBe(
			"setup",
		)
	})

	test("is the made-in-traj note for a plan setup did not make", () => {
		expect(startAccess(planLedger({ name: "base", parts: { household: null } }), true)).toBe(
			"blocked",
		)
	})

	test("is the setup for accounts with no plan, and lands that prompt on its first step", () => {
		const ledger = withLedger(noLedger(), BANK, [], BLANK_NET_WORTH)
		expect(startAccess(ledger, true)).toBe("setup")
		expect(redirect("/start/", { snapshot: ledger })).toBe("/start/you/")
	})

	test("is the setup, not the made-in-traj note, when the plan list could not be read", () => {
		expect(startAccess(unreadPlans(), true)).toBe("setup")
		expect(redirect("/start/", { snapshot: unreadPlans() })).toBe("/start/you/")
	})
})

describe("doneSteps", () => {
	test("is empty without a setup plan, and the steps before the resume one otherwise", () => {
		expect(doneSteps(emptyLedger())).toEqual([])
		expect(doneSteps(planLedger(at("spending")))).toEqual(["you", "work"])
		expect(doneSteps(finishedLedger())).toEqual(["you", "work", "spending", "have", "tax", "stop"])
	})

	test("greys Tax out of the done steps until the plan has income", () => {
		expect(doneSteps(planLedger(at("work")))).toEqual(["you"])
	})
})

function redirect(path: string, input: Partial<Parameters<typeof startRedirect>[0]> = {}) {
	return startRedirect({
		snapshot: emptyLedger(),
		path,
		editable: true,
		resumeSeen: false,
		...input,
	})
}

describe("startRedirect", () => {
	test("does nothing while the Snapshot is not ready", () => {
		expect(redirect("/", { snapshot: null })).toBeNull()
	})

	test("sends every route to Welcome with no ledger, editable or not", () => {
		for (const path of ["/", "/net-worth/", "/start/you/"]) {
			expect(redirect(path, { snapshot: noLedger() })).toBe("/start/")
			expect(redirect(path, { snapshot: noLedger(), editable: false })).toBe("/start/")
		}
		expect(redirect("/start/", { snapshot: noLedger() })).toBeNull()
	})

	test("does nothing where the page cannot write", () => {
		expect(redirect("/", { editable: false })).toBeNull()
		expect(redirect("/start/", { editable: false })).toBeNull()
	})

	test("continues Welcome to the empty ledger's first step", () => {
		expect(redirect("/start/")).toBe("/start/you/")
	})

	test("continues Welcome to a setup plan's first unfinished step, and home when it is over", () => {
		expect(redirect("/start/", { snapshot: planLedger(at("spending")) })).toBe("/start/spending/")
		expect(redirect("/start/", { snapshot: finishedLedger() })).toBe("/")
	})

	test("leaves Welcome on a plan made in traj, for its one sentence", () => {
		expect(
			redirect("/start/", { snapshot: planLedger({ name: "base", parts: { household: null } }) }),
		).toBeNull()
	})

	test("bounces Home to the resume screen once, and never without an editable page", () => {
		expect(redirect("/")).toBe("/start/you/")
		expect(redirect("/", { resumeSeen: true })).toBeNull()
		expect(redirect("/", { snapshot: planLedger(at("tax")) })).toBe("/start/tax/")
		expect(redirect("/", { snapshot: planLedger(at("tax")), resumeSeen: true })).toBeNull()
		expect(redirect("/", { editable: false })).toBeNull()
	})

	test("leaves Home for a CLI-made plan or a ledger with accounts and no plan", () => {
		expect(
			redirect("/", { snapshot: planLedger({ name: "base", parts: { household: null } }) }),
		).toBeNull()
		expect(
			redirect("/", { snapshot: withLedger(noLedger(), BANK, [], BLANK_NET_WORTH) }),
		).toBeNull()
	})

	test("leaves another page where it is", () => {
		expect(redirect("/net-worth/")).toBeNull()
	})
})

describe("a first save whose household was refused", () => {
	/** "My plan" written by the plan step, with no household and not yet main. */
	function halfMade(main = false) {
		const base = planLedger({ parts: { household: null } })
		const list = base.reads.scenarios
		if (!list.ok) throw new Error("the fixture's ledger is missing")
		list.data.scenarios = list.data.scenarios.map((row) => ({ ...row, main }))
		return base
	}

	test("keeps the setup reachable, resuming at You, so the next save completes it", () => {
		expect(startAccess(halfMade(), true)).toBe("setup")
		expect(startRoute(halfMade())).toBe("/start/you/")
		expect(
			startRedirect({ snapshot: halfMade(), path: "/", editable: true, resumeSeen: false }),
		).toBe("/start/you/")
	})

	test("is not a main plan of that name a CLI user made", () => {
		expect(startAccess(halfMade(true), true)).toBe("blocked")
		expect(startRoute(halfMade(true))).toBe("/")
	})
})
