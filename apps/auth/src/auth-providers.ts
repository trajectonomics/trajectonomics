/** Google and GitHub are configured only when both halves of a pair exist. */
export type SocialProvider = {
	clientId: string
	clientSecret: string
}

export type SocialProviders = {
	google?: SocialProvider
	github?: SocialProvider
}

/** LINE's Thai Login channel: its provider id names the channel, so another country gets its own. */
export const LINE_TH_PROVIDER_ID = "line-th"

export type LineProvider = SocialProvider & { providerId: typeof LINE_TH_PROVIDER_ID }

export function buildSocialProviders(input: {
	googleClientId: string | undefined
	googleClientSecret: string | undefined
	githubClientId: string | undefined
	githubClientSecret: string | undefined
}): SocialProviders {
	const providers: SocialProviders = {}
	if (present(input.googleClientId) && present(input.googleClientSecret)) {
		providers.google = {
			clientId: input.googleClientId,
			clientSecret: input.googleClientSecret,
		}
	}
	if (present(input.githubClientId) && present(input.githubClientSecret)) {
		providers.github = {
			clientId: input.githubClientId,
			clientSecret: input.githubClientSecret,
		}
	}
	return providers
}

/**
 * The Thai LINE Login channel, or `undefined` when either secret is missing. The plugin list adds
 * `genericOAuth` only for a configured channel, so a deployment without the secrets never offers a
 * provider that cannot finish (ADR 0007).
 */
export function buildLineProvider(input: {
	clientId: string | undefined
	clientSecret: string | undefined
}): LineProvider | undefined {
	if (!present(input.clientId) || !present(input.clientSecret)) return undefined
	return {
		providerId: LINE_TH_PROVIDER_ID,
		clientId: input.clientId,
		clientSecret: input.clientSecret,
	}
}

function present(value: string | undefined): value is string {
	return value !== undefined && value.trim() !== ""
}
