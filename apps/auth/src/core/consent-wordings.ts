/**
 * The sentences the marketing question has asked, by `wordingVersion`, in both interface languages.
 * The account page and the export quote the sentence the stored version names, never today's
 * wording, so a person can see exactly what they agreed to. A wording change is a new version and a
 * new row; the old sentence stays here.
 *
 * Pure: the table is data, and the lookup takes the version and the language as arguments. The
 * table lives in `src/core/` because `tsconfig.worker.json` does not include `src/lib`, and the
 * account export needs the sentence.
 */
import {
	CONSENT_WORDING_VERSION,
	type ConsentLanguage,
	isConsentLanguage,
} from "./marketing-consent-rules"

/** Every sentence the record has asked, keyed by `wordingVersion` and then language. */
export const CONSENT_WORDINGS: Readonly<Record<string, Readonly<Record<ConsentLanguage, string>>>> =
	Object.freeze({
		"2026-11-27": Object.freeze({
			en: "Email me product updates (about once a month). You can stop any time.",
			th: "ส่งข่าวผลิตภัณฑ์ให้ฉันทางอีเมล (ประมาณเดือนละครั้ง) ยกเลิกได้ทุกเมื่อ",
		}),
	})

/**
 * The sentence a stored answer stands for, in the language it was read in. An unknown version
 * falls back to the current wording, and an unknown language to English, so a reader never renders
 * `undefined` for a row a later deploy wrote.
 */
export function wordingForConsent(wordingVersion: unknown, language: unknown): string {
	const version = typeof wordingVersion === "string" ? wordingVersion : CONSENT_WORDING_VERSION
	const wording = CONSENT_WORDINGS[version] ?? CONSENT_WORDINGS[CONSENT_WORDING_VERSION]
	if (wording === undefined) throw new Error(`no consent wording for ${version}`)
	return wording[isConsentLanguage(language) ? language : "en"]
}
