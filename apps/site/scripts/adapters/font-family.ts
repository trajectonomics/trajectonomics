/**
 * fontdb matches name id 16, else name id 1. Azeret's id 16 is "Azeret Mono Thin", so the meta
 * text falls back to Aleo until that record is rewritten to the family the SVG asks for.
 */

/** The name id fontdb prefers: the typographic family. */
const TYPOGRAPHIC_FAMILY = 16

/** The name id fontdb uses when a face declares no typographic family. */
const LEGACY_FAMILY = 1

/** Windows Unicode BMP: the platform the converted Brand Typeface names itself on. */
const WINDOWS_UNICODE = Object.freeze({ platform: 3, encoding: 1 })

/** One name record and where its string sits in the font. */
interface RegisteredName {
	readonly length: number
	readonly recordAt: number
	readonly stringAt: number
}

function viewOf(font: Uint8Array): DataView {
	return new DataView(font.buffer, font.byteOffset, font.byteLength)
}

function nameTableStart(font: Uint8Array): number | undefined {
	const view = viewOf(font)
	const count = view.getUint16(4)
	for (let index = 0; index < count; index += 1) {
		const at = 12 + index * 16
		const tag = String.fromCharCode(
			view.getUint8(at),
			view.getUint8(at + 1),
			view.getUint8(at + 2),
			view.getUint8(at + 3),
		)
		if (tag === "name") return view.getUint32(at + 8)
	}
	return undefined
}

function findRegisteredName(font: Uint8Array, table: number): RegisteredName | undefined {
	const view = viewOf(font)
	const count = view.getUint16(table + 2)
	const strings = table + view.getUint16(table + 4)
	let legacy: RegisteredName | undefined
	for (let index = 0; index < count; index += 1) {
		const at = table + 6 + index * 12
		const windows =
			view.getUint16(at) === WINDOWS_UNICODE.platform &&
			view.getUint16(at + 2) === WINDOWS_UNICODE.encoding
		if (!windows) continue
		const name = Object.freeze({
			length: view.getUint16(at + 8),
			recordAt: at,
			stringAt: strings + view.getUint16(at + 10),
		})
		const id = view.getUint16(at + 6)
		if (id === TYPOGRAPHIC_FAMILY) return name
		if (id === LEGACY_FAMILY) legacy = name
	}
	return legacy
}

function requireRegisteredName(font: Uint8Array): RegisteredName {
	const table = nameTableStart(font)
	if (table === undefined) throw new Error("share-fonts: the converted face has no name table.")
	const name = findRegisteredName(font, table)
	if (name === undefined) throw new Error("share-fonts: the converted face names no family.")
	return name
}

function decodeUtf16Be(font: Uint8Array, start: number, byteLength: number): string {
	const view = viewOf(font)
	let text = ""
	for (let offset = 0; offset < byteLength; offset += 2) {
		text += String.fromCharCode(view.getUint16(start + offset))
	}
	return text
}

function encodeUtf16Be(text: string): Uint8Array {
	const bytes = new Uint8Array(text.length * 2)
	const view = new DataView(bytes.buffer)
	for (let index = 0; index < text.length; index += 1) {
		view.setUint16(index * 2, text.charCodeAt(index))
	}
	return bytes
}

/** The family name resvg registers for `font`. */
export function registeredFamily(font: Uint8Array): string {
	const name = requireRegisteredName(font)
	return decodeUtf16Be(font, name.stringAt, name.length)
}

/**
 * A copy of `font` whose registered family is `family`. The new name has to fit the record the
 * face already has: a longer one would move every table after the name table.
 */
export function withRegisteredFamily(font: Uint8Array, family: string): Uint8Array {
	const name = requireRegisteredName(font)
	if (decodeUtf16Be(font, name.stringAt, name.length) === family) return font
	const encoded = encodeUtf16Be(family)
	if (encoded.byteLength > name.length) {
		throw new Error(`share-fonts: ${family} is longer than the family the face declares.`)
	}
	const out = new Uint8Array(font)
	new DataView(out.buffer).setUint16(name.recordAt + 8, encoded.byteLength)
	out.set(encoded, name.stringAt)
	return out
}
