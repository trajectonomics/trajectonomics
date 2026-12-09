/** A SQL text literal: the text in single quotes, with each quote inside it doubled. */
export function sqlText(text: string): string {
	return `'${text.replaceAll("'", "''")}'`
}

/** The values a journey chooses for the seed: the tag's name, and the record's note and amount. */
export type Seed = {
	readonly tag: string
	readonly note: string
	readonly amountSatang: number
}

/**
 * The seed `BOOKS` gives in `apps/openjot/src-tauri/src/sync/adapter/tests.rs`: an account, a category,
 * a tag, thirty tags of padding, and one record. The tag's name and the record's note and amount are
 * the journey's values.
 */
export function booksSql(recordId: string, seed: Seed): string {
	return [
		"INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)",
		"  VALUES ('bank_test', 'Test Bank', 'ธนาคารทดสอบ', 'bank', '999', '#111111', 1, 1);",
		"INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)",
		"  VALUES ('cat_test', 'Test cat', 'หมวดทดสอบ', 'spending', 'x', '#222222', 0, 3, 0);",
		`INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_test', ${sqlText(seed.tag)}, '#555555', 0, 0);`,
		recordSql(recordId, seed.note, seed.amountSatang),
		padding(),
	].join("\n")
}

/** An account and a category, by id. */
export type Books = { readonly account: string; readonly category: string }

/** The account and the category `booksSql` seeds. */
export const SEED_BOOKS: Books = { account: "bank_test", category: "cat_test" }

/** One record in the shape `BOOKS` uses, on the seed's account and category unless `on` names others. */
export function recordSql(
	id: string,
	note: string,
	amountSatang: number,
	on: Books = SEED_BOOKS,
): string {
	return [
		"INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,",
		"    payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)",
		`  VALUES (${sqlText(id)}, 'spending', ${amountSatang}, 'THB', '2026-01-02', '12:30', ${sqlText(on.account)}, ${sqlText(on.category)},`,
		`    'Shop', 'shop', ${sqlText(note)}, 'manual', 'ok', 1, 1, '2026-01-02T05:30:00.000Z', '2026-01-02T05:30:00.000Z');`,
	].join("\n")
}

/** An account and a category of a phone's own, with ids the seed does not use: a phone that brings books to a join. */
export function ownBooksSql(books: Books): string {
	return [
		"INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)",
		`  VALUES (${sqlText(books.account)}, 'Own Bank', 'Own Bank', 'bank', '888', '#333333', 1, 1);`,
		"INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)",
		`  VALUES (${sqlText(books.category)}, 'Own cat', 'Own cat', 'spending', 'y', '#444444', 0, 4, 0);`,
	].join("\n")
}

/** Thirty tags of their own, so one author's few changes stay under the hold rule (a fifth of a phone's records). */
function padding(): string {
	return Array.from(
		{ length: 30 },
		(_, index) =>
			`INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_p${String(index).padStart(2, "0")}', 'Pad ${index}', '#999999', 0, 0);`,
	).join("\n")
}
