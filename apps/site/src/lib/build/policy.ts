import type { BuiltFile } from "./built-files"
import { DEMO_HEADER_PATTERNS, HEADERS_FILE } from "./demo"
import type { BuildFailure } from "./failures"
import { buildFailure } from "./failures"
import { parseHeadersFile } from "./headers-file"

const CONTENT_SECURITY_POLICY = "content-security-policy"

/**
 * Whether a `_headers` file sets its policies only for the hosted Demo. The Demo may carry one; the
 * Site's own pages carry none yet (ADR 0031, ADR 0033).
 */
function demoOnlyPolicies(content: string): boolean {
	return parseHeadersFile(content).every(
		(block) =>
			!block.headers.has(CONTENT_SECURITY_POLICY) || DEMO_HEADER_PATTERNS.includes(block.pattern),
	)
}

/**
 * The Site sets no policy on its own pages, in HTML or in a headers file: nothing injects one any
 * more, but this change keeps the pages as they are (ADR 0033). The one policy the build may carry is
 * the hosted Demo's, scoped to `/demo/*` (ADR 0031).
 */
export function checkContentSecurityPolicy(files: readonly BuiltFile[]): readonly BuildFailure[] {
	return files
		.filter((file) => file.content.toLowerCase().includes(CONTENT_SECURITY_POLICY))
		.filter((file) => !(file.path === HEADERS_FILE && demoOnlyPolicies(file.content)))
		.map((file) =>
			buildFailure(
				"CONTENT_SECURITY_POLICY_PRESENT",
				file.path,
				`the Site sets no Content-Security-Policy on its own pages yet. Only ${DEMO_HEADER_PATTERNS.join(", ")} may carry one (ADR 0033, ADR 0039).`,
			),
		)
}
