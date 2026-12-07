/** One rule the built blog breaks; each rule has its own code. */
export type FailureCode =
	| "not-found-page-missing"
	| "page-title-missing"
	| "page-canonical-missing"
	| "page-canonical-unbuilt"
	| "page-alternate-unbuilt"
	| "page-image-missing"
	| "page-image-alt-missing"
	| "shell-home-link-missing"
	| "shell-blog-link-missing"
	| "shell-footer-missing"
	| "retired-tree-address"
	| "llms-txt-missing"
	| "post-structured-data-missing"
	| "redirects-missing"
	| "redirect-rule-missing"
	| "redirect-target-unbuilt"
	| "redirect-source-built"

/** A broken rule, the built file that breaks it, and a sentence a reader can act on. */
export interface Failure {
	readonly code: FailureCode
	readonly path: string
	readonly message: string
}

/** A file in the build output: its path under `dist/`, and its text when it is a page. */
export interface BuiltFile {
	readonly path: string
	readonly text?: string
}

/** A frozen failure. */
export function failure(code: FailureCode, path: string, message: string): Failure {
	return Object.freeze({ code, path, message })
}
