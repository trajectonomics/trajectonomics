import { describe, expect, test } from "bun:test"
import { OPENJOT_PACKAGE, PlayInstallsError, parsePlayInstalls } from "./play-installs"

const HEADER =
	"Date,Package name,Daily Device Installs,Daily Device Uninstalls,Daily Device Upgrades,Total User Installs,Daily User Installs,Daily User Uninstalls,Active Device Installs,Install events,Update events,Uninstall events"

const TODAY = "2026-12-06"

function encodeUtf16Le(text: string): Uint8Array {
	const out = new Uint8Array(2 + text.length * 2)
	out[0] = 0xff
	out[1] = 0xfe
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index)
		out[2 + index * 2] = code & 0xff
		out[3 + index * 2] = code >> 8
	}
	return out
}

function encodeUtf16Be(text: string): Uint8Array {
	const out = new Uint8Array(2 + text.length * 2)
	out[0] = 0xfe
	out[1] = 0xff
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index)
		out[2 + index * 2] = code >> 8
		out[3 + index * 2] = code & 0xff
	}
	return out
}

function row(day: string, active: string, pkg = OPENJOT_PACKAGE): string {
	return `${day},${pkg},0,0,0,0,0,0,${active},0,0,0`
}

describe("parsePlayInstalls", () => {
	test("returns rows oldest first and keeps the last occurrence of a repeated day", () => {
		const csv = [
			HEADER,
			row("2026-12-03", "7"),
			row("2026-12-01", "3"),
			row("2026-12-02", "5"),
			row("2026-12-02", "6"),
		].join("\n")
		expect(parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toEqual([
			{ day: "2026-12-01", value: 3 },
			{ day: "2026-12-02", value: 6 },
			{ day: "2026-12-03", value: 7 },
		])
	})

	test("reads columns by header name even when reordered or quoted", () => {
		const csv = [
			' Active Device Installs , "Package ""name""" , "Package name" , Date ',
			`"5","ignored ""note""","${OPENJOT_PACKAGE}","2026-12-02"`,
			`3,plain,${OPENJOT_PACKAGE},2026-12-01`,
		].join("\n")
		expect(parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toEqual([
			{ day: "2026-12-01", value: 3 },
			{ day: "2026-12-02", value: 5 },
		])
	})

	test("throws when Active Device Installs is missing from the header", () => {
		const csv = ["Date,Package name,Total User Installs", `2026-12-01,${OPENJOT_PACKAGE},3`].join(
			"\n",
		)
		expect(() => parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toThrow(PlayInstallsError)
	})

	test("throws when Date is missing from the header", () => {
		const csv = ["Package name,Active Device Installs", `${OPENJOT_PACKAGE},3`].join("\n")
		expect(() => parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toThrow(PlayInstallsError)
	})

	test("returns an empty array for a header-only report", () => {
		expect(parsePlayInstalls(encodeUtf16Le(`${HEADER}\n`), TODAY)).toEqual([])
	})

	test("ignores rows for another package", () => {
		const csv = [
			HEADER,
			row("2026-12-01", "9", "com.example.other"),
			row("2026-12-02", "5", OPENJOT_PACKAGE),
		].join("\n")
		expect(parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toEqual([{ day: "2026-12-02", value: 5 }])
	})

	test("throws on a non-integer or negative Active Device Installs value", () => {
		for (const bad of ["3.5", "-1", "abc", ""]) {
			const csv = [HEADER, row("2026-12-01", bad)].join("\n")
			expect(() => parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toThrow(PlayInstallsError)
		}
	})

	test("drops a row dated after today", () => {
		const csv = [HEADER, row("2026-12-05", "5"), row("2026-12-07", "9")].join("\n")
		expect(parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toEqual([{ day: "2026-12-05", value: 5 }])
	})

	test("throws when the UTF-16 BOM is missing", () => {
		const utf8 = new TextEncoder().encode(`${HEADER}\n${row("2026-12-01", "3")}`)
		expect(() => parsePlayInstalls(utf8, TODAY)).toThrow(PlayInstallsError)
	})

	test("parses UTF-16 BE with an FE FF BOM", () => {
		const csv = [HEADER, row("2026-12-01", "3"), row("2026-12-02", "7")].join("\n")
		expect(parsePlayInstalls(encodeUtf16Be(csv), TODAY)).toEqual([
			{ day: "2026-12-01", value: 3 },
			{ day: "2026-12-02", value: 7 },
		])
	})

	test("parses CRLF line endings", () => {
		const csv = `${HEADER}\r\n${row("2026-12-01", "3")}\r\n${row("2026-12-02", "5")}\r\n`
		expect(parsePlayInstalls(encodeUtf16Le(csv), TODAY)).toEqual([
			{ day: "2026-12-01", value: 3 },
			{ day: "2026-12-02", value: 5 },
		])
	})
})
