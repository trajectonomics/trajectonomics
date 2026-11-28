import { goto } from "$app/navigation"
import { navigating } from "$app/state"
import { visibleAddress } from "./location.svelte.js"
import { paramOf, withParam } from "./query-string"

/**
 * One query parameter of the address bar as state, such as the Scenario a page shows. Read it in
 * markup or `$derived`. Route files only: a component receives the value as a prop.
 */
export function queryParam(name: string, fallback: string): string {
	return paramOf(visibleAddress().search, name, fallback)
}

/**
 * Sets one query parameter in the address bar. The entry is replaced rather than pushed, and no
 * load runs, so the page's state is a link a person can copy. The page keeps its focus and scroll.
 * Writes nothing while a navigation to another path is in flight: that page is being left (#1019).
 */
export function setQueryParam(name: string, value: string): Promise<void> {
	const address = visibleAddress()
	// A write for a page the person is leaving must not goto the old path and cancel that navigation.
	if (navigating.to !== null && navigating.to.url.pathname !== address.pathname)
		return Promise.resolve()
	const search = withParam(address.search, name, value)
	return goto(`${address.pathname}${search}`, { replace: true, reset: false, shallow: true })
}
