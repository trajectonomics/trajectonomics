/**
 * Whether a redirect URL leaves the web: any scheme other than http or https, such as an app's
 * private-use scheme that hands the browser back to a native app. The browser will not open such
 * a URL from a script without a tap, so a page shows a link for it instead of only assigning it.
 */
export function leavesTheWeb(url: string): boolean {
	try {
		const { protocol } = new URL(url)
		return protocol !== "http:" && protocol !== "https:"
	} catch {
		return false
	}
}
