import { z } from "zod"
import { type AppError, fail } from "../errors"

/** The base URL and header value one request needs. */
export type IntakeTarget = { baseUrl: string; client: string }

/** How long one request may take before it is reported as offline. */
export const REQUEST_TIMEOUT_MS: number = 20_000

/** The Worker's failure body; every error it documents is `{"error": code}`. */
const errorBody = z.object({ error: z.string().optional() })

function offline(): AppError {
	return fail("intake_offline", {
		message: "The intake service could not be reached.",
		hint: "Check the network. The request may still have reached the service, so a retry can send it twice.",
	})
}

function failed(status: number): AppError {
	return fail("intake_failed", {
		message: `The intake service failed to answer (HTTP ${status}).`,
		hint: "Retry later.",
	})
}

/** A server code is printed only when it is a plain code word, never arbitrary text. */
const SERVER_CODE = /^[a-z0-9_]{1,40}$/

function rejected(status: number, code: string | undefined): AppError {
	const shown = code !== undefined && SERVER_CODE.test(code) ? code : undefined
	const reason = shown === undefined ? `HTTP ${status}` : `${shown} (HTTP ${status})`
	return fail("intake_rejected", {
		message: `The intake service rejected the feedback: ${reason}.`,
		hint: "The reason is the service's own code; adjust the feedback and retry.",
	})
}

/** The server's own code from a failure body, or undefined when it did not state one. */
function serverCode(text: string): string | undefined {
	try {
		return errorBody.parse(JSON.parse(text)).error
	} catch {
		return undefined
	}
}

/** Reads the body as text, reporting a dropped connection as offline rather than throwing. */
async function textOf(response: Response): Promise<string | AppError> {
	try {
		return await response.text()
	} catch {
		return offline()
	}
}

/** Maps a non-success response to the code the command raises (intake ADR-0001). */
function failure(status: number, text: string): AppError {
	if (status === 429) {
		return fail("intake_rate_limited", {
			message: "The intake service is rate limiting feedback.",
			hint: "Wait a minute and retry; nothing was sent.",
		})
	}
	if (status === 503) {
		return fail("intake_busy", {
			message: "The intake service is not taking feedback right now.",
			hint: "Retry later; nothing was sent.",
		})
	}
	if (status >= 400 && status < 500) return rejected(status, serverCode(text))
	return failed(status)
}

/**
 * POSTs one JSON body and validates the answer. Every network outcome becomes a typed failure,
 * and no call carries an Origin header (intake ADR-0001).
 */
export async function postJson<T>(
	target: IntakeTarget,
	path: string,
	body: unknown,
	schema: z.ZodType<T>,
	fetcher: typeof fetch = fetch,
): Promise<T | AppError> {
	let response: Response
	try {
		response = await fetcher(`${target.baseUrl}${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", "X-Intake-Client": target.client },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			redirect: "manual",
		})
	} catch {
		return offline()
	}
	const text = await textOf(response)
	if (typeof text !== "string") return text
	if (response.status < 200 || response.status >= 300) return failure(response.status, text)
	let json: unknown
	try {
		json = JSON.parse(text)
	} catch {
		return failed(response.status)
	}
	const parsed = schema.safeParse(json)
	if (!parsed.success) {
		return fail("intake_failed", {
			message: "The intake service answered with a body this CLI does not understand.",
			hint: "Retry later; if it keeps happening, the service is newer than this CLI.",
		})
	}
	return parsed.data
}
