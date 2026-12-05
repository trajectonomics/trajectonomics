/**
 * The name a person reads for one sign-in method. Better Auth stores a provider id, so a provider
 * the page does not know keeps its raw id instead of disappearing from the list.
 */
export function signInMethodName(providerId: string, passwordName: string): string {
	switch (providerId) {
		case "google":
			return "Google"
		case "github":
			return "GitHub"
		case "credential":
			return passwordName
		default:
			return providerId.startsWith("line-") ? "LINE" : providerId
	}
}
