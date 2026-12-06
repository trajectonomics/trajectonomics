/**
 * The OAuth before-hook must not touch LINE's two requests. In Better Auth 1.7.28 a generic provider
 * signs in through the shared social endpoint and returns through the shared callback route, so the
 * hook sees `/sign-in/social` and `/callback/line-th`; neither is one of the endpoints it gates. The
 * control proves the same hook still rejects a shape the gates exist for.
 */
import { describe, expect, it } from "bun:test"
import { oauthBeforeHook } from "../oauth-hooks"
import type { OAuthHookOptions } from "./request"

const OPTIONS: OAuthHookOptions = {
	absoluteLifetimeSeconds: 7_776_000,
	testClock: false,
	spikeHold: false,
	database: {} as OAuthHookOptions["database"],
}

const hook = oauthBeforeHook(OPTIONS)

/** The middleware is callable with a plain hook context; the library's type is the endpoint's. */
const runHook = hook as unknown as (ctx: Record<string, unknown>) => Promise<unknown>

describe("the OAuth hooks and LINE", () => {
	it("lets the LINE sign-in POST through with its provider and signed query", async () => {
		await expect(
			runHook({
				path: "/sign-in/social",
				method: "POST",
				body: { provider: "line-th", oauth_query: "client_id=openjot&state=x&sig=y" },
				query: {},
				headers: new Headers({ "content-type": "application/json" }),
				context: {},
			}),
		).resolves.toBeUndefined()
	})

	it("lets the LINE callback GET through", async () => {
		await expect(
			runHook({
				path: "/callback/line-th",
				method: "GET",
				body: undefined,
				query: { code: "synthetic-code", state: "synthetic-state" },
				headers: new Headers(),
				context: {},
			}),
		).resolves.toBeUndefined()
	})

	it("still rejects a POST to the authorization endpoint", async () => {
		await expect(
			runHook({
				path: "/oauth2/authorize",
				method: "POST",
				body: {},
				query: {},
				headers: new Headers({ "content-type": "application/json" }),
				request: new Request("https://platform.trajectonomics.com/api/auth/oauth2/authorize", {
					method: "POST",
				}),
				context: {},
			}),
		).rejects.toThrow()
	})
})
