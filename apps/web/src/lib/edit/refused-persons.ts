/** The people a `traj` refusal names (design H §2): detail `persons`, or the `<person>=` of the flag value it quotes,
 * so a partner's claim lands on the partner's card. Pure: the error envelope in, the ids out. */
import type { ErrorBody } from "../contract"

/** The people a refusal names, in the CLI's order. */
export function refusedPersons(failure: ErrorBody | null): readonly string[] {
	if (failure === null) return []
	const details = failure.details as { persons?: unknown } | null | undefined
	const named = Array.isArray(details?.persons)
		? details.persons.filter((one): one is string => typeof one === "string")
		: []
	if (named.length > 0) return named
	const text = `${failure.message} ${failure.hint ?? ""}`
	return [...text.matchAll(/(?:^|[\s"':])([A-Za-z0-9_-]+)=/g)]
		.map((found) => found[1] ?? "")
		.filter((person) => person !== "" && person !== "shared")
}
