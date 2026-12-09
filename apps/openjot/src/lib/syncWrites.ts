// Which commands are local writes: a successful one tells Sync that a run is worth starting a few
// seconds later. Reads and Sync's own commands are not. No imports, so api.ts and the unit tests
// load it in plain Node.

/** The window event a successful local write raises. The Sync runner listens for it. */
export const LOCAL_WRITE_EVENT = "openjot:local-write";

const READ_PREFIXES = ["get_", "list_", "export_", "suggest_", "sync_"] as const;

/**
 * Commands that are not named as reads but change nothing the relay should hear about: a donation
 * or a receipt sent to the service, a search, a price feed, or a note that a scan happened.
 */
const NOT_LOCAL_WRITES: ReadonlySet<string> = new Set([
  "donation_candidates",
  "donation_image",
  "intake_receipts",
  "intake_receipts_status",
  "delete_intake_receipt",
  "send_donation",
  "send_feedback",
  "price_feed_instruments",
  "reconcile_guess",
  "search_records",
  "photo_paths_in_use",
  "slip_feedback_prompt",
  "slip_reread_preview",
  "remember_scanned_media",
  "remember_scanned_months",
]);

/**
 * Whether a command changes the records or settings. A new command counts as a write, because an
 * extra run costs one empty pull.
 */
export function isLocalWrite(command: string): boolean {
  if (READ_PREFIXES.some((prefix) => command.startsWith(prefix))) return false;
  return !NOT_LOCAL_WRITES.has(command);
}
