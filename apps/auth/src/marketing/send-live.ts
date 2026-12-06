/** The test and live paths a prepared marketing send takes (ADR 0009). */
import { MAX_RECIPIENTS_PER_SEND, partitionOptedInRecipients } from "../core/marketing-send-rules"
import type { Env } from "../env"
import { logSendFailure } from "./address"
import { deliverUpdate, sendTestMail } from "./deliver"
import type { Prepared } from "./send-request"
import { finishSend, json, languageCounts, recipientRows, removeSend, startSend } from "./store"

/** A test send reaches one address and touches neither D1 nor the ledger. */
export async function handleTest(prepared: Prepared, to: string, env: Env): Promise<Response> {
	const email = env.EMAIL
	if (email === undefined) return json({ error: "email_unavailable" }, 503)
	try {
		await sendTestMail({
			email,
			address: prepared,
			update: prepared.update,
			to,
			issuedAt: Date.parse(prepared.now),
		})
	} catch (error) {
		logSendFailure(prepared.update.updateId, "test-recipient", error)
		return json({ error: "test_send_failed" }, 502)
	}
	return json({ mode: "test", to, sent: 1 }, 200)
}

/** The live path: claim the update, send it, and record or release the claim. */
export async function handleLive(prepared: Prepared, env: Env): Promise<Response> {
	const { recipients, eligibleCount } = partitionOptedInRecipients(
		await recipientRows(env.DB),
		MAX_RECIPIENTS_PER_SEND,
	)
	if (prepared.update.dryRun) {
		return json(
			{
				mode: "dry-run",
				updateId: prepared.update.updateId,
				recipientCount: recipients.length,
				eligibleCount,
				maxRecipients: MAX_RECIPIENTS_PER_SEND,
				languages: languageCounts(recipients),
			},
			200,
		)
	}
	if (eligibleCount > MAX_RECIPIENTS_PER_SEND) {
		return json(
			{
				error: "too_many_recipients",
				eligibleCount,
				maxRecipients: MAX_RECIPIENTS_PER_SEND,
			},
			400,
		)
	}
	const email = env.EMAIL
	if (email === undefined) return json({ error: "email_unavailable" }, 503)
	const started = await startSend(env.DB, prepared.update.updateId, prepared.now, recipients.length)
	if (started === "conflict") return json({ error: "update_already_sent" }, 409)
	if (started === "failed") return json({ error: "send_not_recorded" }, 500)
	const { sentCount, failedCount } = await deliverUpdate({
		email,
		address: prepared,
		update: prepared.update,
		recipients,
		issuedAt: Date.parse(prepared.now),
	})
	if (recipients.length > 0 && sentCount === 0) {
		// Nothing reached anyone, so the ledger row would block the retry it is meant to protect.
		await removeSend(env.DB, prepared.update.updateId)
		return json({ error: "send_failed", updateId: prepared.update.updateId }, 502)
	}
	await finishSend(
		env.DB,
		prepared.update.updateId,
		sentCount,
		failedCount,
		new Date().toISOString(),
	)
	return json(
		{
			mode: "live",
			updateId: prepared.update.updateId,
			recipientCount: recipients.length,
			sentCount,
			failedCount,
		},
		200,
	)
}
