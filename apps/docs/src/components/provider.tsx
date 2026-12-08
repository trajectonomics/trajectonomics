import { navigate } from "astro:transitions/client"
import { RootProvider } from "fumadocs-ui/provider/astro"
import type { ComponentProps, ReactNode } from "react"
import { withPortalSlash } from "../lib/docs-links"
import SearchDialog from "./search"

export interface ProviderProps {
	/** `Astro.url.pathname` */
	pathname: string
	/** `Astro.params` */
	params: Record<string, string | undefined>
	children?: ReactNode
}

/** The props Fumadocs gives a framework link: an anchor plus its static-site prefetch hint. */
type PortalLinkProps = ComponentProps<"a"> & { readonly prefetch?: boolean }

/**
 * The one link component every internal link Fumadocs draws goes through, so the sidebar, the
 * folder cards, the previous/next pages and the search results all end with the slash the Portal
 * serves a page under and a click costs no 307 redirect (trajectonomics#46). The page tree keeps
 * Fumadocs' slashless URLs, which its own path matching needs; only the rendered link gains the
 * slash.
 */
function PortalLink({ href, prefetch: _prefetch, ...props }: PortalLinkProps) {
	return <a href={href === undefined ? undefined : withPortalSlash(href)} {...props} />
}

/**
 * Navigation Fumadocs starts itself, such as choosing a search result, with the same slash, so that
 * click costs no 307 either: the search index keeps Fumadocs' slashless page URLs.
 */
function portalNavigate(url: string): ReturnType<typeof navigate> {
	return navigate(withPortalSlash(url))
}

/** Fumadocs root provider wired to the local static search dialog. */
export function Provider({ pathname, params, children }: ProviderProps) {
	return (
		<RootProvider
			pathname={pathname}
			params={params}
			navigate={portalNavigate}
			components={{ Link: PortalLink }}
			search={{ SearchDialog }}
			// next-themes writes both attributes, so the design-system Theme CSS (scoped to
			// [data-theme]) and Fumadocs' class follow the one Theme. The Docs Portal ships the light
			// Theme only (ADR 0020): `forcedTheme` is applied before any stored preference and the
			// device's scheme are read, so both lose, and `hotKey` off leaves no shortcut to a switch.
			theme={{
				attribute: ["class", "data-theme"],
				forcedTheme: "light",
				enableSystem: false,
				hotKey: false,
			}}
		>
			{children}
		</RootProvider>
	)
}
