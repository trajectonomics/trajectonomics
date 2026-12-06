import type { AppError } from "../errors"
import { fail } from "../errors"

/** The most characters a feedback message may hold after trimming. */
export const MESSAGE_MAX: number = 4000

/** The most bytes the JSON body may hold; the intake Worker refuses a larger one with 413. */
export const BODY_MAX_BYTES: number = 8 * 1024

/** An address with one @, a dotted domain and no name, group, comment or second address. */
const EMAIL_PATTERN = /^[^\s<>(),;:"\\[\]@]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/

/** Printable ASCII without the space: the reply address the Worker takes is ASCII only. */
const EMAIL_ASCII = /^[\x21-\x7e]+$/

/** One control character that is not a newline or a tab (C0, DEL and C1 all count). */
function forbiddenControl(text: string): boolean {
	for (const character of text) {
		if (character === "\n" || character === "\t") continue
		if (/\p{Cc}/u.test(character)) return true
	}
	return false
}

/**
 * The trimmed message, or the reason it cannot be sent. Trimming first means a message of only
 * spaces is empty, not a body the Worker would refuse.
 */
export function checkedMessage(raw: string): string | AppError {
	const message = raw.trim()
	if (message === "") {
		return fail("feedback_empty", {
			message: "The feedback is empty.",
			path: "message",
			hint: "Type the feedback as the message argument.",
		})
	}
	if (message.length > MESSAGE_MAX) {
		return fail("feedback_too_long", {
			message: `The feedback is ${message.length} characters; the service takes at most ${MESSAGE_MAX}.`,
			path: "message",
			hint: "Shorten the feedback and send the rest as another message.",
		})
	}
	if (forbiddenControl(message)) {
		return fail("feedback_control_chars", {
			message: "The feedback holds a control character.",
			path: "message",
			hint: "Only newlines and tabs are allowed; remove the other control characters.",
		})
	}
	return message
}

/** The reply address, or the reason the Worker would refuse it. */
export function checkedEmail(raw: string): string | AppError {
	const email = raw.trim()
	const usable =
		email.length > 0 && email.length <= 254 && EMAIL_ASCII.test(email) && EMAIL_PATTERN.test(email)
	if (!usable) {
		return fail("feedback_bad_email", {
			message: `The reply email is not a plain address: ${JSON.stringify(raw)}.`,
			path: "replyEmail",
			hint: "Use one ASCII address such as nok@example.com, with no name, group or second address.",
		})
	}
	return email
}
