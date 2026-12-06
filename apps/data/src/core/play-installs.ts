import { isDateString } from "./rules"

/** The Android applicationId Play Console writes into its overview CSVs for OpenJot. */
export const OPENJOT_PACKAGE = "com.trajectonomics.openjot"

const DIGITS = /^\d+$/

/** One UTC day's Active Device Installs read from a Play Console overview CSV. */
export type PlayInstallsRow = { day: string; value: number }

/** Raised when a Play overview CSV is unreadable or violates the strict row contract. */
export class PlayInstallsError extends Error {}

function decodeUtf16(bytes: Uint8Array): string {
	if (bytes.length < 2) throw new PlayInstallsError("missing UTF-16 BOM")
	if (bytes[0] === 0xff && bytes[1] === 0xfe) {
		return new TextDecoder("utf-16le").decode(bytes.subarray(2))
	}
	if (bytes[0] === 0xfe && bytes[1] === 0xff) {
		return new TextDecoder("utf-16be").decode(bytes.subarray(2))
	}
	throw new PlayInstallsError("missing UTF-16 BOM")
}

function readQuoted(line: string, start: number): { value: string; next: number } {
	let value = ""
	let index = start + 1
	while (index < line.length) {
		if (line[index] !== '"') {
			value += line[index]
			index += 1
			continue
		}
		if (line[index + 1] === '"') {
			value += '"'
			index += 2
			continue
		}
		const next = index + 1
		if (next < line.length && line[next] !== ",") {
			throw new PlayInstallsError("malformed quoted CSV field")
		}
		return { value, next }
	}
	throw new PlayInstallsError("unterminated quoted CSV field")
}

function parseCsvLine(line: string): string[] {
	const cells: string[] = []
	let index = 0
	while (index <= line.length) {
		if (line[index] === '"') {
			const cell = readQuoted(line, index)
			cells.push(cell.value)
			if (cell.next === line.length) break
			index = cell.next + 1
			continue
		}
		const comma = line.indexOf(",", index)
		if (comma === -1) {
			cells.push(line.slice(index))
			break
		}
		cells.push(line.slice(index, comma))
		index = comma + 1
	}
	return cells
}

type Columns = { date: number; active: number; pkg: number }

function headerColumns(headerLine: string): Columns {
	const header = parseCsvLine(headerLine).map((cell) => cell.trim())
	const date = header.indexOf("Date")
	const active = header.indexOf("Active Device Installs")
	if (date === -1 || active === -1) throw new PlayInstallsError("missing required header column")
	return { date, active, pkg: header.indexOf("Package name") }
}

function parseRow(line: string, columns: Columns): PlayInstallsRow | null {
	const cells = parseCsvLine(line)
	if (columns.pkg !== -1 && cells[columns.pkg] !== OPENJOT_PACKAGE) return null
	const day = cells[columns.date]
	const raw = cells[columns.active]
	if (day === undefined || !isDateString(day)) throw new PlayInstallsError("malformed date")
	if (raw === undefined || !DIGITS.test(raw)) throw new PlayInstallsError("malformed count")
	const value = Number(raw)
	if (!Number.isSafeInteger(value)) throw new PlayInstallsError("malformed count")
	return { day, value }
}

/**
 * Decodes a UTF-16 Play Console installs overview CSV (BOM required) and returns every valid
 * OpenJot row up to `today`, oldest first. Header-only files return an empty list.
 */
export function parsePlayInstalls(bytes: Uint8Array, today: string): PlayInstallsRow[] {
	const lines = decodeUtf16(bytes)
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "")
	const header = lines[0]
	if (header === undefined) throw new PlayInstallsError("empty Play installs report")
	const columns = headerColumns(header)
	const byDay = new Map<string, number>()
	for (const line of lines.slice(1)) {
		const row = parseRow(line, columns)
		if (row !== null && row.day <= today) byDay.set(row.day, row.value)
	}
	return [...byDay.entries()]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([day, value]) => ({ day, value }))
}
