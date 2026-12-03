import type { FeedbackForNotice } from "./types"

/** What the owner's email notice says; the message goes only in the text body. */
export type Notice = {
	subject: string
	text: string
	replyTo: string | null
}

/** The notice for one stored feedback. Built from validated fields only. */
export function buildNotice(feedback: FeedbackForNotice): Notice {
	const subject = `New feedback from ${feedback.app} ${feedback.appVersion} (${feedback.lang})`
	const lines = [
		`Received ${feedback.createdOn}.`,
		`App: ${feedback.app} ${feedback.appVersion}`,
		`Platform: ${feedback.platform ?? "not given"}`,
		`Language: ${feedback.lang}`,
		`Reply email: ${feedback.replyEmail ?? "not given"}`,
		"",
		feedback.message,
	]
	return { subject, text: lines.join("\n"), replyTo: feedback.replyEmail }
}
