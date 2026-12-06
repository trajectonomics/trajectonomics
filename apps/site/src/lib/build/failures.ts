import type { CrawlerFailureCode } from "./crawler-failure-codes"
import type { HeadFailureCode } from "./head-failure-codes"
import type { OrgFooterFailureCode } from "./org-footer-failure-codes"
import type { ShareFailureCode } from "./share-failure-codes"

/** Stable codes for every way the built Site can fail verification. One code per rule. */
export type BuildFailureCode =
	| HeadFailureCode
	| "NOT_FOUND_PAGE_MISSING"
	| "HEAD_NOT_SINGLE"
	| "BODY_NOT_SINGLE"
	| "PAGE_H1_COUNT"
	| "PAGE_MAIN_COUNT"
	| "PAGE_NAV_COUNT"
	| "HEADING_H2_OUTSIDE_MAIN"
	| "HEADING_TOO_DEEP"
	| "LANGUAGE_CODE_DIRECTORY_PRESENT"
	| "RESERVED_PRELOAD_PATH_BUILT"
	| "RESERVED_MOUNT_PATH_BUILT"
	| "CONTENT_SECURITY_POLICY_PRESENT"
	| "DEMO_HOME_MISSING"
	| "DEMO_LINK_OUTSIDE"
	| "DEMO_HEADERS_MISSING"
	| "DEMO_HEADERS_CSP_MISSING"
	| "DEMO_HEADERS_CSP_WRONG"
	| "EXTERNAL_ASSET"
	| "PAGE_DOCS_LINK_MISSING"
	| "PAGE_DEMO_LINK_MISSING"
	| "HEADER_MISSING"
	| "HERO_MISSING"
	| "FOOTER_MISSING"
	| "THEME_ATTRIBUTE_MISSING"
	| "THEME_ATTRIBUTE_NOT_PUBLISHED"
	| "THEME_ATTRIBUTE_NOT_SHIPPED"
	| "THEME_STYLESHEET_MISSING"
	| "THEME_CSS_NOT_BUILT"
	| "THEME_COLOUR_SCHEME_MISSING"
	| "THEME_DEVICE_SCHEME_PRESENT"
	| "LANDMARK_COLOUR_NOT_WIRED"
	| "LANDMARK_TEXT_ROLE_MISMATCH"
	| "TEXT_CONTRAST_TOO_LOW"
	| "TEXT_COLOUR_UNRESOLVED"
	| "TEXT_COLOUR_UNREADABLE"
	| "LANGUAGE_PAGE_MISSING"
	| "LANGUAGE_NOT_DECLARED"
	| "OPENRETIRE_PAGE_MISSING"
	| "OPENJOT_PAGE_MISSING"
	| "SYNC_PAGE_MISSING"
	| "PLATFORM_PAGE_MISSING"
	| "THAI_TEXT_LANGUAGE_WRONG"
	| "OWNER_PLACEHOLDER_IN_PRODUCTION"
	| "SCRIPT_DETECTS_LANGUAGE"
	| "SWITCHER_MISSING"
	| "SWITCHER_TEXT_WRONG"
	| "FONT_BUDGET_OVER"
	| "FONT_FILE_MISSING"
	| "REMOTE_FONT_URL_PRESENT"
	| "FONT_FROM_ANOTHER_ORIGIN"
	| "DATA_FONT_URL_PRESENT"
	| "PAGE_WEIGHT_OVER_BUDGET"
	| "PAGE_JAVASCRIPT_OVER_BUDGET"
	| "STYLESHEET_MISSING"
	| "SCRIPT_MISSING"
	| "SWITCHER_CURRENT_MISSING"
	| "SWITCHER_CURRENT_LABEL_WRONG"
	| "SWITCHER_CLAIMS_HREFLANG"
	| "PAGE_FACTS_MISSING"
	| "FACT_NOT_STATED"
	| "PAGE_FACTS_NOT_IN_FOOTER"
	| "INSTALL_COMMAND_RETURNED"
	| "FORBIDDEN_NPX_TRAJ"
	| "DICTIONARY_KEY_MISSING"
	| "DICTIONARY_SHAPE"
	| "WORDMARK_MISSING"
	| "WORDMARK_HREF_MISMATCH"
	| "LINK_MISSING"
	| "LINK_HREF_MISMATCH"
	| "HEADLINE_NOT_RENDERED"
	| "SUBLINE_NOT_RENDERED"
	| "DISCLAIMER_NOT_RENDERED"
	| OrgFooterFailureCode
	| ShareFailureCode
	| CrawlerFailureCode

/** One failed build check: the rule's code, the file it concerns and a line a maintainer can act on. */
export interface BuildFailure {
	readonly code: BuildFailureCode
	readonly path: string
	readonly message: string
}

/** A frozen failure, so a caller cannot edit a check's verdict. */
export function buildFailure(code: BuildFailureCode, path: string, message: string): BuildFailure {
	return Object.freeze({ code, path, message })
}
