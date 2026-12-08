import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { type DeletionNotice, type RecordState, toBase64url } from "@trajectonomics/sync-core"
import { signedChange } from "./signed"
import { startEngine } from "./start"
import { FUTURE_CLOCK, LATER, NOW_MS, pageOf, run, UNSEEN_HEAD } from "./support"
import { baseStart } from "./vector-start.test-helper"

// A change Ana signs that the relay sends with an author the log does not write: it waits (ADR-0095 §8).
const ZED = "acc-zed"
const DAY_MS = 86_400_000
const TXN_T1 = JSON.stringify(["transaction", "t1"])
const TXN_T3 = JSON.stringify(["transaction", "t3"])
const TXN_T9 = JSON.stringify(["transaction", "t9"])
const scenarios = fileURLToPath(
	new URL("../../../../../packages/sync-core/vectors/scenarios/", import.meta.url),
)

const memo = (id: string, text: string, clock = LATER): RecordState => ({
	type: "transaction",
	id,
	fields: { memo: [text, clock] },
})

/** The first step of a shared scenario vector, as the relay sent it. */
function firstStepOf(name: string): Record<string, unknown> {
	const file = JSON.parse(readFileSync(`${scenarios}${name}`, "utf8")) as {
		steps: Record<string, unknown>[]
	}
	return file.steps[0] ?? {}
}

describe("waiting changes", () => {
	test("a change waiting on its epoch's envelope is released by recheck once the envelope arrives", async () => {
		const base = baseStart()
		const unkeyed = startEngine({ ...base, keys: [] })
		const coffee: RecordState = {
			type: "transaction",
			id: "t3",
			fields: { amount: [700, LATER], memo: ["coffee", LATER] },
		}
		const wire = signedChange({
			seq: 5,
			record: coffee,
			start: base,
			logHead: unkeyed.logState.head,
		})
		const [waiting, page] = await run(unkeyed, { relay: "pull", response: pageOf([wire]) })
		expect(page.verdicts).toEqual([{ verdict: "refused", seq: 5, problem: "unknown-epoch" }])
		expect(waiting.waiting.map((item) => item.seq)).toEqual([5])
		expect(waiting.quarantined).toEqual([])

		const envelope = firstStepOf("t5-envelope-key-not-committed.json")["envelope"]
		const [keyed, opened] = await run(waiting, { relay: "envelope", epoch: 1, envelope })
		expect(opened.verdicts).toEqual([{ verdict: "applied" }])
		const [released, out] = await run(keyed, { client: "recheck" })
		expect(out.verdicts).toEqual([{ verdict: "applied", seq: 5 }])
		expect(released.waiting).toEqual([])
		expect(released.records.has(TXN_T3)).toBe(true)
	})

	test("a recheck leaves a change that still waits where it is, with no verdict", async () => {
		const base = baseStart()
		const state = startEngine(base)
		const wire = {
			...signedChange({ seq: 5, record: memo("t2", "x"), start: base, logHead: UNSEEN_HEAD }),
			author: ZED,
		}
		const [waiting] = await run(state, { relay: "pull", response: pageOf([wire]) })
		const [still, out] = await run(waiting, { client: "recheck" })
		expect(out.verdicts).toEqual([])
		expect(still.waiting.map((item) => item.seq)).toEqual([5])
	})

	test("a waiting change blocks the push of its record, and a refusal for good does not", async () => {
		const base = baseStart()
		const state = startEngine({
			...base,
			dirty: [
				{ type: "transaction", id: "t1" },
				{ type: "transaction", id: "t2" },
			],
		})
		const logHead = state.logState.head
		const waitingOnT1 = {
			...signedChange({ seq: 5, record: memo("t1", "x"), start: base, logHead: UNSEEN_HEAD }),
			author: ZED,
		}
		const forgedOnT2 = {
			...signedChange({ seq: 6, record: memo("t2", "y"), start: base, logHead }),
			signature: toBase64url(new Uint8Array(64)),
		}
		const [after, page] = await run(state, {
			relay: "pull",
			response: pageOf([waitingOnT1, forgedOnT2]),
		})
		expect(page.verdicts).toEqual([
			{ verdict: "refused", seq: 5, problem: "not-a-writer" },
			{ verdict: "refused", seq: 6, problem: "bad-signature" },
		])
		expect(after.waiting.map((item) => item.seq)).toEqual([5])
		const [, prepared] = await run(after, { client: "prepare-push" })
		expect(prepared.push?.keys).toEqual([{ type: "transaction", id: "t2" }])
	})

	test("a non-writer at a head this device knows is refused for good and never parks its record", async () => {
		const base = baseStart()
		const state = startEngine({ ...base, dirty: [{ type: "transaction", id: "t1" }] })
		const removed = {
			...signedChange({
				seq: 5,
				record: memo("t1", "x"),
				start: base,
				logHead: state.logState.head,
			}),
			author: ZED,
		}
		const [after, page] = await run(state, { relay: "pull", response: pageOf([removed]) })
		expect(page.verdicts).toEqual([{ verdict: "refused", seq: 5, problem: "not-a-writer" }])
		expect(after.waiting).toEqual([])
		const [, prepared] = await run(after, { client: "prepare-push" })
		expect(prepared.push?.keys).toEqual([{ type: "transaction", id: "t1" }])
	})

	test("a local edit drops the record's quarantined change, so no recheck releases it over the edit", async () => {
		const base = baseStart()
		const state = startEngine(base)
		const future: RecordState = {
			type: "transaction",
			id: "t9",
			fields: { amount: [900, FUTURE_CLOCK], memo: ["late", FUTURE_CLOCK] },
		}
		const wire = signedChange({ seq: 5, record: future, start: base, logHead: state.logState.head })
		const [held, page] = await run(state, { relay: "pull", response: pageOf([wire]) })
		expect(page.verdicts).toEqual([{ verdict: "refused", seq: 5, problem: "clock-ahead" }])
		const [edited, verdict] = await run(held, {
			client: "edit",
			type: "transaction",
			id: "t9",
			field: "memo",
			value: "mine",
		})
		expect(verdict.verdicts).toEqual([{ verdict: "applied" }])
		expect(edited.quarantined).toEqual([])
		const [late, out] = await run(edited, { client: "recheck" }, NOW_MS + 2 * DAY_MS)
		expect(out.verdicts).toEqual([])
		expect(late.records.get(TXN_T9)?.fields["memo"]?.[0]).toBe("mine")
	})

	test("an accepted push drops the quarantined change for the blind id it sent", async () => {
		const base = baseStart()
		const state = startEngine({ ...base, dirty: [{ type: "transaction", id: "t1" }] })
		const ahead: RecordState = {
			type: "transaction",
			id: "t1",
			fields: { memo: ["late", FUTURE_CLOCK] },
		}
		const wire = signedChange({ seq: 5, record: ahead, start: base, logHead: state.logState.head })
		const [held, page] = await run(state, { relay: "pull", response: pageOf([wire]) })
		expect(page.verdicts).toEqual([{ verdict: "refused", seq: 5, problem: "clock-ahead" }])
		expect(held.quarantined.length).toBe(1)
		const [prepared, sent] = await run(held, { client: "prepare-push" })
		expect(sent.push?.keys).toEqual([{ type: "transaction", id: "t1" }])
		const [accepted] = await run(prepared, { relay: "push-accepted", seqs: [6] })
		expect(accepted.quarantined).toEqual([])
		const [late, out] = await run(accepted, { client: "recheck" }, NOW_MS + 2 * DAY_MS)
		expect(out.verdicts).toEqual([])
		expect(late.records.get(TXN_T1)?.fields["memo"]?.[0]).toBe("rice")
	})

	test("an owner's deletion notice clears the waiting changes with the records", async () => {
		const base = baseStart()
		const state = startEngine(base)
		const wire = {
			...signedChange({
				seq: 5,
				record: memo("t2", "x"),
				start: base,
				logHead: UNSEEN_HEAD,
			}),
			author: ZED,
		}
		const [waiting] = await run(state, { relay: "pull", response: pageOf([wire]) })
		expect(waiting.waiting.length).toBe(1)
		const notice = firstStepOf("t2-deletion-notice-from-owner.json")["notice"] as DeletionNotice
		const [cleared, out] = await run(waiting, { relay: "deletion", notice })
		expect(out.verdicts).toEqual([{ verdict: "applied" }])
		expect(cleared.waiting).toEqual([])
	})
})
