import type { CliSetup } from "../../src/cli"
import type { PhoneSetup } from "../../src/finish"
import type { SyncStatus } from "../../src/phone-types"
import { isIdle } from "./steps-sync"

/** `sync status` when set up, as far as settling takes it (`apps/cli/src/sync/output/status.ts`). */
export type CliStatusOutput = {
	readonly setUp: boolean
	readonly unpushed?: {
		readonly count: number
		readonly records: readonly { readonly type: string; readonly id: string }[]
	}
	readonly held?: { readonly count: number }
	readonly quarantined?: { readonly count: number }
	readonly waiting?: { readonly count: number }
	readonly review?: readonly unknown[]
}

/**
 * Phone and CLI in turns until both hold nothing back: the phone syncs, then the CLI pulls and
 * pushes, at most three rounds. It stops early only when the phone ends `idle` and the CLI's
 * status shows nothing unpushed but `sync.*` bookkeeping (such as `sync.device`).
 */
export async function settleCli(a: PhoneSetup, c: CliSetup): Promise<void> {
	let phone: SyncStatus | undefined
	let cli: CliStatusOutput | undefined
	for (let round = 0; round < 3; round++) {
		phone = await a.phone.sync()
		await c.cli.json(["sync", "pull"])
		await c.cli.json(["sync", "push"])
		cli = await c.cli.json<CliStatusOutput>(["sync", "status"])
		if (isIdle(phone) && isSettled(cli)) break
	}
	assertPhoneClean(a, phone)
	assertCliClean(c, cli)
}

/** Whether nothing but `sync.*` bookkeeping is unpushed, and nothing is held, quarantined or in review. */
function isSettled(status: CliStatusOutput | undefined): boolean {
	if (status === undefined || status.setUp !== true) return false
	const records = status.unpushed?.records ?? []
	return (
		records.every((record) => record.type.startsWith("sync.")) &&
		(status.held?.count ?? 0) === 0 &&
		(status.quarantined?.count ?? 0) === 0 &&
		(status.waiting?.count ?? 0) === 0 &&
		(status.review ?? []).length === 0
	)
}

/** Fails unless the phone's last run ended `idle`, with nothing held, quarantined or in review. */
function assertPhoneClean(a: PhoneSetup, status: SyncStatus | undefined): void {
	if (status === undefined) throw new Error(`phone ${a.name} never synced in the settle`)
	if (!isIdle(status))
		throw new Error(
			`phone ${a.name} does not end idle: state ${status.state}, problem ${status.problem ?? "none"}, held ${status.held.length}`,
		)
	if (status.quarantined > 0 || status.reviewFlags > 0)
		throw new Error(
			`phone ${a.name} holds ${status.quarantined} quarantined and ${status.reviewFlags} in review`,
		)
}

/** Fails unless the CLI holds nothing back but `sync.*` bookkeeping. */
function assertCliClean(c: CliSetup, status: CliStatusOutput | undefined): void {
	if (status === undefined || status.setUp !== true)
		throw new Error(`cli ${c.name} reports sync is not set up after the settle`)
	const problems = cliProblems(status)
	if (problems.length > 0) throw new Error(`cli ${c.name} is not settled: ${problems.join("; ")}`)
}

/** What still holds the CLI back, each holding named with its count or its records. */
function cliProblems(status: CliStatusOutput): string[] {
	const heldBack = (status.unpushed?.records ?? []).filter(
		(record) => !record.type.startsWith("sync."),
	)
	const checks = [
		{
			label: `unpushed ${heldBack.map((r) => `${r.type} ${r.id}`).join(", ")}`,
			count: heldBack.length,
		},
		{ label: `held ${status.held?.count ?? 0}`, count: status.held?.count ?? 0 },
		{
			label: `quarantined ${status.quarantined?.count ?? 0}`,
			count: status.quarantined?.count ?? 0,
		},
		{ label: `waiting ${status.waiting?.count ?? 0}`, count: status.waiting?.count ?? 0 },
		{ label: `in review ${(status.review ?? []).length}`, count: (status.review ?? []).length },
	]
	return checks.filter((check) => check.count > 0).map((check) => check.label)
}
