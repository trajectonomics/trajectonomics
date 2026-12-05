/** Printing for the owner's inbox: one submission per block, nothing account-shaped. */
export type Row = Record<string, unknown>

function text(row: Row, key: string): string {
	const value = row[key]
	return value === null || value === undefined ? "" : String(value)
}

function indent(value: string): string {
	return value
		.split("\n")
		.map((line) => `  ${line}`)
		.join("\n")
}

/** The first line names what the row is, without its message, its text or its image. */
export function head(row: Row): string {
	const platform = text(row, "platform")
	const image = text(row, "image_key") === "" ? "" : " [image]"
	return (
		`#${text(row, "rowid")} ${text(row, "kind")} ${text(row, "id")} ${text(row, "created_on")}..` +
		`${text(row, "expires_on")} ${text(row, "app")} ${text(row, "app_version")} ${text(row, "lang")}` +
		`${platform === "" ? "" : ` (${platform})`}${image}`
	)
}

function feedback(row: Row): void {
	const reply = text(row, "reply_email")
	if (reply !== "") console.log(`  reply: ${reply}`)
	if (Number(row["notified"]) === 0) console.log("  NOTICE NOT SENT")
	console.log(indent(text(row, "message")))
}

function donation(row: Row): void {
	const qr = text(row, "qr_bank_code")
	const album = text(row, "album_name")
	const extra = `${qr === "" ? "" : ` qr ${qr}`}${album === "" ? "" : ` album: ${album}`}`
	console.log(`  ${text(row, "guessed_bank")} -> ${text(row, "chosen_bank")}${extra}`)
	console.log(indent(text(row, "masked_text")))
}

/** Prints a row's body after its head. */
export function body(row: Row): void {
	if (text(row, "kind") === "feedback") feedback(row)
	else donation(row)
}
