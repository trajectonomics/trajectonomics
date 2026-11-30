import type { Language } from "./languages"

/**
 * The Language a request gets when no Visitor signal chooses. Thai is the owner's default
 * (2026-11-30); this constant is the one place to change it.
 */
export const DEFAULT_LANGUAGE: Language = "th"

/**
 * The Language a visitor abroad gets when their browser names no Language at all, so a crawler that
 * sends no `Accept-Language` still reads English. This constant is the one place to change it.
 */
export const NO_BROWSER_LANGUAGE_ABROAD: Language = "en"
