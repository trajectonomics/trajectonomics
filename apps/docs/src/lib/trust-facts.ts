/**
 * The three trust facts under the Docs Portal's hero (ADR 0021). Each one is a fact the Portal already
 * states elsewhere, so the strip adds no claim. Pure data, so the page and the browser spec read one list.
 */
export const TRUST_FACTS = [
	"Data stays on your machine",
	"Licensed AGPL-3.0-only",
	"Thai and US tax",
] as const
