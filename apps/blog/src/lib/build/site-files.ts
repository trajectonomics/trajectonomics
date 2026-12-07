import { type BuiltFile, type Failure, failure } from "./failures"

/** The blog's own Not-found Page, which the Worker's `404-page` handling finds for a miss. */
const NOT_FOUND_PAGE = "404.html"

/** The address the Thai tree had before ADR 0009 moved it; no built file may name it. */
const RETIRED_THAI_TREE = /\/blog\/th(?=[/"'\s)<>])/

/** The built text a reader or an answer engine reads: pages, the sitemap and llms.txt. */
const READ_FILE = /\.(html|xml|txt)$/

/** The build carries its Not-found Page, and no read file names the retired Thai address. */
export function checkSiteFiles(files: readonly BuiltFile[]): Failure[] {
	const built = new Set(files.map((file) => file.path))
	const retired = files
		.filter((file) => READ_FILE.test(file.path) && RETIRED_THAI_TREE.test(file.text ?? ""))
		.map((file) =>
			failure(
				"retired-tree-address",
				file.path,
				"names the retired /blog/th/ address, not /th/blog/",
			),
		)
	const notFound = built.has(NOT_FOUND_PAGE)
		? []
		: [failure("not-found-page-missing", NOT_FOUND_PAGE, "is missing, so a miss is bare")]
	return [...retired, ...notFound]
}
