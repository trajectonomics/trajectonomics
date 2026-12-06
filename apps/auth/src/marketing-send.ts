/**
 * The product-update send ledger. A row says "this update started at this time, to this many
 * recipients, and delivered this many". `id` is the operator's `updateId`, and the primary key is
 * what makes a send idempotent: inserting a duplicate fails before any email goes out.
 *
 * The schema is a Better Auth plugin table only so `bun run schema` generates its migration like
 * every other table. The endpoint is `src/marketing/send.ts`, dispatched before Better Auth.
 */
import { marketingSendSchema } from "./marketing-send-schema"

export function marketingSend() {
	return {
		id: "marketing-send",
		schema: marketingSendSchema(),
	}
}
