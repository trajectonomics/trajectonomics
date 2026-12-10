import { useStaticSearch } from "fumadocs-core/search/client"
import {
	SearchDialog,
	SearchDialogClose,
	SearchDialogContent,
	SearchDialogHeader,
	SearchDialogInput,
	SearchDialogList,
	SearchDialogOverlay,
	type SharedProps,
	useSearch,
} from "fumadocs-ui/components/dialog/search"
import { DOCS_BASE_PATH, SEARCH_INDEX_PATH } from "../lib/tabs"
import { Icon } from "./Icon"

/** The dialog's magnifier: Fumadocs' own, redrawn from the brand (ADR 0007). */
function BrandSearchIcon() {
	const { isLoading } = useSearch()
	return (
		<Icon
			name="search"
			className={`size-5 text-fd-muted-foreground${isLoading ? " animate-pulse duration-400" : ""}`}
		/>
	)
}

/** No search results: say what to try next, with the Quickstart one click away. */
function SearchEmpty() {
	return (
		<div role="status" className="py-12 text-center text-sm text-fd-muted-foreground">
			No results found. Try “install”, or browse the{" "}
			<a className="text-fd-foreground underline" href={`${DOCS_BASE_PATH}/cli/`}>
				Quickstart
			</a>
			.
		</div>
	)
}

/** Search dialog backed by the static index served from this site; no third-party call. */
export default function DocsSearchDialog(props: SharedProps) {
	const search = useStaticSearch({ from: SEARCH_INDEX_PATH })

	return (
		<SearchDialog {...search} {...props}>
			<SearchDialogOverlay />
			<SearchDialogContent>
				<SearchDialogHeader>
					<BrandSearchIcon />
					<SearchDialogInput />
					<SearchDialogClose>
						<span className="inline-flex items-center gap-1">
							<Icon name="x" className="size-3.5" />
							ESC
						</span>
					</SearchDialogClose>
				</SearchDialogHeader>
				<SearchDialogList Empty={SearchEmpty} />
			</SearchDialogContent>
		</SearchDialog>
	)
}
