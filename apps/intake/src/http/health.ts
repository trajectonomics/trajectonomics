import { json } from "./responses"

/** `GET /health`: the Worker and its routes are up. */
export function handleHealth(): Response {
	return json({ ok: true })
}
