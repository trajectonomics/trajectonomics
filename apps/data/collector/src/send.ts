import { dropUnknownPlans, type IngestRow, isQuotaRow, parseIngestLines } from "./rows"
import { type FetchLike, sendRows as postRows, type SendReport } from "./send/client"
import { isFreeModel } from "./usage-filter"

export { MAX_BATCH_BYTES, MAX_BATCH_ROWS } from "./send/batch"
export type { FetchLike, SendReport } from "./send/client"

/** The data Worker's ingest endpoint on the apex host. */
export const DEFAULT_INGEST_URL = "https://trajectonomics.com/data/ingest"

/** Where and how one send runs; the bearer is never logged. */
export type SendConfig = {
	url: string
	bearer: string
	fetch: FetchLike
	log: (line: string) => void
}

/** Sends rows that are already parsed, leaving free-route model rows out. */
export function sendRows(rows: readonly IngestRow[], config: SendConfig): Promise<SendReport> {
	const kept = rows.filter((row) => isQuotaRow(row) || !isFreeModel(row.model))
	return postRows(kept, config)
}

/** Parses JSON lines, drops unknown plans and free models, then sends the rows. */
export async function sendText(text: string, config: SendConfig): Promise<SendReport> {
	const parsed = parseIngestLines(text).filter((row) => isQuotaRow(row) || !isFreeModel(row.model))
	const { rows, dropped } = dropUnknownPlans(parsed)
	if (dropped > 0) config.log(`send: dropped ${dropped} row(s) with plan unknown`)
	return postRows(rows, config)
}
