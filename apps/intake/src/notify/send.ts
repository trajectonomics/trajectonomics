import { NOTICE_DAILY_CAP } from "../core/limits"
import { buildNotice } from "../core/notice"
import type { FeedbackForNotice } from "../core/types"
import { countNotices, markNotified } from "../db/submissions"
import type { Env } from "../env"

/**
 * Sends one email notice for a stored feedback, at most 50 a UTC day. Skips when the binding or
 * the destination secret is missing; a failed send is not retried, so the inbox shows it unread.
 */
export async function sendNotice(env: Env, feedback: FeedbackForNotice): Promise<void> {
	if (env.NOTIFY === undefined || env.NOTIFY_TO === undefined) return
	if ((await countNotices(env.DB, feedback.createdOn)) >= NOTICE_DAILY_CAP) return
	const notice = buildNotice(feedback)
	const replyTo = notice.replyTo === null ? {} : { replyTo: notice.replyTo }
	try {
		await env.NOTIFY.send({
			from: env.NOTIFY_FROM,
			to: env.NOTIFY_TO,
			subject: notice.subject,
			text: notice.text,
			...replyTo,
		})
	} catch {
		return
	}
	await markNotified(env.DB, feedback.id)
}
