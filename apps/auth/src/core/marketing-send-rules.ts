/**
 * The product-update send rules: what a request may carry, who receives it, and the exact text one
 * email gets. Pure: rows, templates and the clock arrive as arguments (ADR 0009).
 *
 * The pieces live in siblings so each stays small; this module is the one import the endpoint and
 * its tests use.
 */

export type { RenderedEmail } from "./marketing-email"
export { escapeHtml, renderUpdateEmail } from "./marketing-email"
export type { ConsentJoinRow, RecipientSelection, SendRecipient } from "./marketing-recipients"
export {
	MAX_RECIPIENTS_PER_SEND,
	partitionOptedInRecipients,
	selectOptedInRecipients,
} from "./marketing-recipients"
export type { MarketingSendRequest } from "./marketing-send-request"
export { parseSendRequest } from "./marketing-send-request"

/** The one rule a request failed, so the endpoint can say which field to fix. */
export type MarketingSendRequestError =
	| "invalid_body"
	| "unknown_field"
	| "invalid_update_id"
	| "invalid_en"
	| "invalid_th"
	| "invalid_postal_address"
	| "invalid_from"
	| "invalid_reply_to"
	| "invalid_dry_run"
	| "invalid_test_to"
	| "invalid_test_language"
	| "test_to_with_dry_run"

/** The dedicated sending subdomain, so a complaint never touches transactional mail. */
export const DEFAULT_MARKETING_FROM = "Trajectonomics <release@updates.trajectonomics.com>"

/** Replies reach a person, never the no-reply sending address. */
export const DEFAULT_MARKETING_REPLY_TO = "hello@trajectonomics.com"

/** One language's email body, exactly as the operator wrote it. */
export type MarketingTemplate = {
	readonly subject: string
	readonly text: string
	readonly html: string
}
