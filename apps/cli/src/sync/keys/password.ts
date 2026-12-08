import { zxcvbn, zxcvbnOptions } from "@zxcvbn-ts/core"
import { adjacencyGraphs, dictionary } from "@zxcvbn-ts/language-common"

/** The fewest characters a sync password may have (openretire ADR-0095 §2; root ADR 0003, decision 7). */
export const MIN_PASSWORD_CHARACTERS = 12

/** The zxcvbn score a sync password must reach, out of 4 (root ADR 0003, decision 7). */
export const MIN_PASSWORD_SCORE = 4

/** The longest password scored: zxcvbn's time grows with length, so a pasted megabyte would hang a run. */
export const MAX_PASSWORD_CHARACTERS = 1024

// The dictionaries and keyboard graphs load once, when this module is first imported.
zxcvbnOptions.setOptions({ dictionary, graphs: adjacencyGraphs })

export type PasswordCheck =
	| { readonly ok: true }
	| { readonly ok: false; readonly code: "sync_password_weak"; readonly reason: string }

/**
 * Checks a sync password the person typed. It is Unicode-normalised to NFC first, so a Thai password
 * typed on two keyboards is measured as one. It needs at least 12 characters and a zxcvbn score of 4.
 * The reason never repeats the password or zxcvbn's own warnings, which can quote a part of it.
 */
export function checkPassword(text: string): PasswordCheck {
	const password = text.normalize("NFC")
	if (hasLoneSurrogate(password)) return refused("it is not valid Unicode text")
	const characters = Array.from(password).length
	if (characters < MIN_PASSWORD_CHARACTERS) {
		return refused(`it has ${characters} characters, and it needs ${MIN_PASSWORD_CHARACTERS}`)
	}
	if (characters > MAX_PASSWORD_CHARACTERS) {
		return refused(
			`it has ${characters} characters, and the most this CLI takes is ${MAX_PASSWORD_CHARACTERS}`,
		)
	}
	const { score } = zxcvbn(password)
	if (score < MIN_PASSWORD_SCORE) {
		return refused(`it scores ${score} out of 4 on the strength estimate, and it needs 4`)
	}
	return { ok: true }
}

function refused(reason: string): PasswordCheck {
	return {
		ok: false,
		code: "sync_password_weak",
		reason: `The sync password is too weak: ${reason}.`,
	}
}

/** A string with a surrogate that has no pair has no UTF-8 form, so it can't be a password. */
function hasLoneSurrogate(text: string): boolean {
	return Array.from(text).some((character) => {
		if (character.length !== 1) return false
		const code = character.charCodeAt(0)
		return code >= 0xd800 && code <= 0xdfff
	})
}
