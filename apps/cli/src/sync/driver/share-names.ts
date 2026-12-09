import { isShareName, normalizeShareName } from "@trajectonomics/sync-core"

/** A name as the wire takes it: normalised, or undefined when it is not a name (ADR-0010, decision 3). */
export function nameOf(text: string): string | undefined {
	const normal = normalizeShareName(text)
	return isShareName(normal) ? normal : undefined
}

/** The summary type a summary space switches on when the person names none (ADR-0010, decision 8). */
export const DEFAULT_SUMMARY = "openretire.plan-summary"
