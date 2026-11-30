import { EDIT_TOKEN_HEADER, refuseEdit } from "../src/lib/edit/guard"
import type { EditGate } from "./edit-gate"
import { refused } from "./serve-edit-answer"

/** Runs one request after the guards, read and set before the first await, so a second is refused while this runs. */
export type Admit = (
	request: Request,
	port: number,
	work: () => Promise<Response>,
) => Promise<Response>

/** Makes the function that checks a request's guards and then runs its work under the one-at-a-time gate. */
export function createAdmit(deps: { gate: EditGate; token: string; ready: () => boolean }): Admit {
	return (request, port, work) => {
		const refusal = refuseEdit({
			method: request.method,
			host: request.headers.get("host"),
			origin: request.headers.get("origin"),
			token: request.headers.get(EDIT_TOKEN_HEADER),
			contentType: request.headers.get("content-type"),
			expectedToken: deps.token,
			ready: deps.ready(),
			busy: deps.gate.busy,
			port,
		})
		if (refusal) return Promise.resolve(refused(refusal.status, refusal.code, refusal.message))
		return deps.gate.run(work)
	}
}
