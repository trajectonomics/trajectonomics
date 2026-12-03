// Step Have & owe against the real openretire (design): a couple save You and Work, then two new Accounts join the ledger,
// the save-setup states their Owners by ledger id, the plan declares them, and the Snapshot's net worth is the CLI's.
import { afterAll, describe, expect, test } from "bun:test"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { accountsView } from "../src/lib/view/start/accounts"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import type { HaveAnswers, HaveRow } from "../src/lib/view/start/have"
import { addAccountsOf, bodyWithAccountOwners, ownersOf } from "../src/lib/view/start/have-body"
import { bodyWithWork } from "../src/lib/view/start/work-body"
import { SLOW_MS } from "./edit-fixture.test-support"
import { editRequest, PORT } from "./edit-request.test-support"
import {
	type Answer,
	AS_OF,
	disposeLedgers,
	openLedger,
	planOf,
	save,
	show,
	traj,
} from "./setup-ledger.test-support"

/** Step You's save: a couple and their child, with no income, cost, Account, tax or pot. */
const STEP_YOU = setupEditSchema.parse(
	coupleBody({ incomes: [], costs: [], accountOwners: [], pot: [], tax: null }),
)

/** Step Work's save: one salary. */
const INCOMES: SetupEdit["incomes"] = [
	{ id: "in-1", label: "Salary", amount: "30000", frequency: "monthly", earned: true, owner: "me" },
]

/** The two new Accounts: a bank Account owned by the partner, and a shared car loan. */
const ROWS: readonly HaveRow[] = [
	{ key: "have-1", tile: "bank", name: "Bangkok Bank", value: "120000", owner: "partner" },
	{ key: "have-2", tile: "loan", name: "Car loan", value: "300000", owner: "shared" },
]

/** The two ledger Accounts' ids, by the name `account list` states. */
async function idsOf(): Promise<Map<string, string>> {
	const list = JSON.parse(await traj(["account", "list", "--json"])) as {
		accounts: { id: string; name: string }[]
	}
	return new Map(list.accounts.map((one) => [one.name, one.id]))
}

/** One `add-accounts` Edit as the page sends it, answered with the Snapshot it re-read. */
async function addAccounts(
	editor: Awaited<ReturnType<typeof openLedger>>,
	rows: readonly HaveRow[],
): Promise<Answer> {
	const response = await editor.edit(
		editRequest({}, JSON.stringify(addAccountsOf(rows, AS_OF))),
		PORT,
	)
	return (await response.json()) as Answer
}

afterAll(disposeLedgers)

describe("a Have & owe save on a real ledger", () => {
	test(
		"saves two Accounts, their Owners by ledger id, and draws the CLI's net worth",
		async () => {
			const editor = await openLedger()
			const you = await save(editor, STEP_YOU)
			if (!you.ok) throw new Error(you.error.message)
			const work = setupAnswersOf(you.snapshot)
			const worked = await save(
				editor,
				setupEditSchema.parse(
					bodyWithWork(work, { people: work.people, incomes: INCOMES, pot: null }),
				),
			)
			if (!worked.ok) throw new Error(worked.error.message)

			const added = await addAccounts(editor, ROWS)
			if (!added.ok || added.snapshot === undefined) throw new Error("the add was refused")
			const ids = await idsOf()
			const answers: HaveAnswers = { listed: [], rows: ROWS }
			const body = bodyWithAccountOwners(setupAnswersOf(added.snapshot), ownersOf(answers, ids))
			const saved = await save(editor, setupEditSchema.parse(body))
			if (!saved.ok) throw new Error(saved.error.message)

			const accounts = JSON.parse(await traj(["account", "list", "--json"])) as {
				accounts: { id: string; name: string; type: string; archivedAt: string | null }[]
			}
			const open = accounts.accounts.filter((one) => one.archivedAt === null)
			expect(open.map((one) => [one.name, one.type])).toEqual(
				expect.arrayContaining([
					["Bangkok Bank", "asset"],
					["Car loan", "liability"],
				]),
			)

			const shown = await show()
			const owners = new Map((shown.household?.owners ?? []).map((one) => [one.path, one.person]))
			expect(owners.get(`accounts.${ids.get("Bangkok Bank")}`)).toBe("partner")
			expect(owners.get(`accounts.${ids.get("Car loan")}`)).toBe("shared")
			expect(shown.document.accounts.map((account) => account.id)).toEqual(
				expect.arrayContaining([ids.get("Bangkok Bank"), ids.get("Car loan")]),
			)

			const netWorth = JSON.parse(
				await traj(["report", "networth", "--as-of", AS_OF, "--json"]),
			) as { rows: { account: { name: string }; amount: string }[]; totals: { amount: string }[] }
			expect(netWorth.rows.find((row) => row.account.name === "Bangkok Bank")?.amount).toBe(
				"120000.00",
			)
			expect(netWorth.rows.find((row) => row.account.name === "Car loan")?.amount).toBe(
				"-300000.00",
			)
			expect(accountsView(saved.snapshot).total?.amount).toBe(netWorth.totals[0]?.amount)
			console.log(
				`openretire report networth --as-of ${AS_OF} --json: ${netWorth.totals[0]?.amount}; Snapshot: ${accountsView(saved.snapshot).total?.amount}`,
			)
			expect(planOf(saved).document.accounts.length).toBeGreaterThan(0)
		},
		SLOW_MS,
	)
})
