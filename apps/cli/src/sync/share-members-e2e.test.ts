import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import type { SummaryDuty } from "./driver/plan-summary"
import type { SharedRow } from "./driver/shared-list"
import {
	type Env,
	exportOf,
	jsonOf,
	okOut,
	type Rig,
	relayCounts,
	setUpDevice,
	startRig,
	stopRig,
	traj,
} from "./share-rig.test-support"
import {
	askToJoin,
	type Created,
	type Invite,
	PRIVATE,
	requestOf,
	txAdd,
	waitingSpace,
} from "./share-steps.test-support"

let rig: Rig
beforeAll(async () => {
	rig = await startRig()
}, 120_000)
afterAll(async () => {
	await stopRig(rig)
})

type Admitted = { accountId: string }
type PullOut = { departed: { spaceId: string; reason: string }[] }
type PushOut = { duties: { summaries: SummaryDuty[] } }
type SharedOut = { shared: SharedRow[] }
type BalanceOut = { netWorth: { currency: string; amount: string }[] | null }
type SummariesOut = { spaceId: string; summaries: string[]; deleted: number }

/** Runs one command on one device, expecting exit 0. */
async function ok(env: Env, args: readonly string[], what: string): Promise<void> {
	okOut(await traj(rig, env, args), what)
}

/** Runs one command on one device, expecting exit 0 and parsing its JSON. */
async function js<T>(env: Env, args: readonly string[], what: string): Promise<T> {
	return jsonOf<T>(await traj(rig, env, args), what)
}

/** The one net-worth amount `balance` reports for a device today. */
async function balanceAmount(env: Env): Promise<string> {
	const today = new Date().toISOString().slice(0, 10)
	const balance = await js<BalanceOut>(env, ["balance", "--as-of", today, "--json"], "balance")
	const row = balance.netWorth?.[0]
	if (row === undefined) throw new Error("balance stated no net worth")
	return row.amount
}

/** The `sync space create` arguments for a space this account owns, with any extra flags. */
function createArgs(kind: string, name: string, ...extra: string[]): string[] {
	return [
		"sync",
		"space",
		"create",
		"--kind",
		kind,
		"--name",
		name,
		"--my-name",
		PRIVATE.alice,
		...extra,
		"--json",
	]
}

/** One member is invited, asks, the owner admits, and the member accepts: the space joins its device. */
async function joinMember(
	owner: Env,
	joiner: Env,
	space: Created,
	role: string,
	name: string,
): Promise<Admitted> {
	const invite = await inviteOf(owner, space.spaceId, role)
	await askToJoin(rig, joiner, invite.link, name)
	const request = await requestOf(rig, owner, invite.inviteId)
	const admitted = await js<Admitted>(
		owner,
		["sync", "admit", invite.inviteId, "--code", request.safetyCode, "--json"],
		"admit",
	)
	const waiting = await waitingSpace(rig, joiner, space.spaceId)
	await ok(
		joiner,
		["sync", "accept", space.spaceId, "--code", waiting.waiting?.inviterSafetyCode ?? "", "--json"],
		"accept",
	)
	return admitted
}

/** An invite to a space, for one role. */
async function inviteOf(env: Env, spaceId: string, role: string): Promise<Invite> {
	return js<Invite>(env, ["sync", "invite", "--space", spaceId, "--role", role, "--json"], "invite")
}

/** The owner removes one member from one space. */
async function remove(env: Env, spaceId: string, member: string): Promise<void> {
	await ok(env, ["sync", "remove", "--space", spaceId, "--member", member, "--json"], "remove")
}

/** The owner's `sync space summaries` run on one space, with the flags given. */
async function setSummaries(env: Env, spaceId: string, ...flags: string[]): Promise<SummariesOut> {
	return js<SummariesOut>(
		env,
		["sync", "space", "summaries", "--space", spaceId, ...flags, "--json"],
		"summaries",
	)
}

/** The one shared space a reader lists, after pulling. */
async function sharedRow(env: Env): Promise<SharedOut["shared"][number]> {
	await ok(env, ["sync", "pull", "--json"], "reader pull")
	const row = (await js<SharedOut>(env, ["sync", "shared", "--json"], "shared")).shared[0]
	if (row === undefined) throw new Error("sync shared listed no space")
	return row
}

describe("three accounts: a household writer, a summary reader, and the plan summary", () => {
	it("the summary follows the ledger, survives removals, and switching it off and on", async () => {
		const alice = await setUpDevice(rig, "alice")
		await ok(alice, ["account", "add", "Cash", "--type", "asset", "--currency", "THB"], "Cash")
		await ok(alice, ["account", "add", "Food", "--type", "expense", "--currency", "THB"], "Food")
		const home = await js<Created>(alice, createArgs("household", PRIVATE.home), "household create")
		const bob = await setUpDevice(rig, "bob")
		const bobAdmitted = await joinMember(alice, bob, home, "writer", PRIVATE.bob)
		await ok(bob, txAdd("Food", "Cash", "10.00", "2026-03-02", PRIVATE.bobMemo), "bob tx")
		await ok(bob, ["sync", "push", "--json"], "bob push")
		await ok(alice, ["sync", "pull", "--json"], "alice pull")

		const planArgs = createArgs("summary", PRIVATE.plan, "--summary", "openretire.plan-summary")
		const plan = await js<Created>(alice, planArgs, "summary create")
		const carol = await setUpDevice(rig, "carol")
		const carolAdmitted = await joinMember(alice, carol, plan, "reader", PRIVATE.carol)

		await ok(alice, txAdd("Food", "Cash", "111.11", "2026-03-03", PRIVATE.aliceMemo), "alice tx")
		const pushed = await js<PushOut>(alice, ["sync", "push", "--json"], "alice push")
		expect(pushed.duties.summaries).toContainEqual({
			spaceId: plan.spaceId,
			written: true,
			reason: null,
		})
		const first = await balanceAmount(alice)
		const shown = await sharedRow(carol)
		expect(shown.spaceId).toBe(plan.spaceId)
		expect(shown.owner.name).toBe(PRIVATE.alice)
		expect(shown.plan?.currency).toBe("THB")
		expect(shown.plan?.net_worth).toBe(first)

		await remove(alice, home.spaceId, bobAdmitted.accountId)
		await ok(
			alice,
			txAdd("Food", "Cash", "222.22", "2026-03-04", PRIVATE.aliceNewMemo),
			"alice new tx",
		)
		await ok(alice, ["sync", "push", "--json"], "alice second push")
		const second = await balanceAmount(alice)
		expect(second).not.toBe(first)
		expect((await sharedRow(carol)).plan?.net_worth).toBe(second)

		const bobPull = await js<PullOut>(bob, ["sync", "pull", "--json"], "bob pull")
		expect(bobPull.departed).toEqual([{ spaceId: home.spaceId, reason: "removed" }])
		expect(await exportOf(rig, bob, "bob-after")).not.toContain(PRIVATE.aliceNewMemo)

		expect(await setSummaries(alice, plan.spaceId, "--none")).toEqual({
			spaceId: plan.spaceId,
			summaries: [],
			deleted: 1,
		})
		expect((await sharedRow(carol)).plan).toBeNull()
		expect(
			(await setSummaries(alice, plan.spaceId, "--summary", "openretire.plan-summary")).summaries,
		).toEqual(["openretire.plan-summary"])
		expect((await sharedRow(carol)).plan?.net_worth).toBe(second)

		await remove(alice, plan.spaceId, carolAdmitted.accountId)
		const carolPull = await js<PullOut>(carol, ["sync", "pull", "--json"], "carol pull")
		expect(carolPull.departed).toEqual([{ spaceId: plan.spaceId, reason: "removed" }])
		expect(await js<SharedOut>(carol, ["sync", "shared", "--json"], "carol shared")).toEqual({
			shared: [],
		})

		expect(relayCounts(rig, [home.spaceId, plan.spaceId]).every((count) => count > 0)).toBe(true)
		const needles = [...Object.values(PRIVATE), first, second]
		expect(relayCounts(rig, needles)).toEqual(needles.map(() => 0))
	}, 300_000)
})
