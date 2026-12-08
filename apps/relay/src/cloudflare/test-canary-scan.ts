import { join } from "node:path"
import { drawBytes, entryHash, signChange, toBase64url } from "@trajectonomics/sync-core"
import type { Space } from "../bun/test-sync"
import type { Person } from "./test-relay-people"
import { startWranglerDev, type WranglerDev } from "./test-wrangler-dev"
import { configWithVars } from "./test-wrangler-spawn"

/** The helpers of `canary-scan-worker.test.ts`: the pair of workers under `wrangler dev`, one scan request, and a change. */

export const CANARY = "traj-sync-canary"
export const OTHER = "traj-sync-other"
/** Only the canary's plaintext holds this. Records are ciphertext, so no storage holds it. */
export const MARKER = "TRAJCANARY-SCAN-TEST-0001"
/** Plain text in a change's ciphertext bytes: a positive control, so the scan's byte search is shown to read BLOBs. */
export const BLOB_CONTROL = "TRAJCANARY-BLOB-CONTROL-0003"

const AUDIENCE = "https://sync.test"
const RELAY_CONFIG = join(import.meta.dir, "..", "..", "wrangler.jsonc")
const CALLER_CONFIG = join(import.meta.dir, "test-scan-caller.jsonc")

export type Configured = {
	readonly configured: true
	readonly objects: number
	readonly tables: number
	readonly rows: number
	readonly hits: number[]
}
type Counts = { readonly configured: false } | Configured

/** The relay's variables for a run: its own issuer, the two test accounts allowed, and the canary's account. */
export function relayVars(issuerUrl: string, canary: string): Record<string, string> {
	return {
		RELAY_ISSUER: issuerUrl,
		RELAY_AUDIENCE: AUDIENCE,
		RELAY_STAGE: "allow-list",
		RELAY_ALLOWED_ACCOUNTS: `${CANARY},${OTHER}`,
		RELAY_CANARY_ACCOUNT: canary,
	}
}

/** The caller and the relay under one `wrangler dev`, with the relay's variables taken from a copy of its config. */
export function startCanaryDev(vars: Record<string, string>): Promise<WranglerDev> {
	return startWranglerDev({
		config: CALLER_CONFIG,
		extraConfigs: [configWithVars(RELAY_CONFIG, vars)],
		ready: async (url) => (await fetch(`${url}/healthz`)).ok,
	})
}

/** One `POST /scan` with `needles` (any value, so a bad one can be sent): its status and its body as text. */
export async function scanAt(
	base: string,
	needles: unknown,
): Promise<{ status: number; text: string }> {
	const response = await fetch(`${base}/scan`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ needles }),
	})
	return { status: response.status, text: await response.text() }
}

/** The body of a scan that must be configured: throws, with the body, when it is not. */
export function configuredOf(text: string): Configured {
	const counts: Counts = JSON.parse(text)
	if (!counts.configured) throw new Error(`the scan is not configured: ${text}`)
	return counts
}

/**
 * A change whose ciphertext is `bytes`, signed as a device signs one. The relay stores ciphertext without reading it, so
 * the bytes reach a BLOB column unchanged.
 */
export function rawChange(space: Space, canary: Person, bytes: Uint8Array, baseSeq: number) {
	const blindId = drawBytes(canary.random, 16)
	const logHead = entryHash(space.genesis)
	const signature = signChange({
		ed25519Seed: canary.identity.ed25519Seed,
		spaceId: space.bytes,
		author: canary.account,
		epoch: 1,
		logHead,
		blindId,
		ciphertext: bytes,
		cause: undefined,
	})
	return {
		blind_id: toBase64url(blindId),
		base_seq: baseSeq,
		epoch: 1,
		log_head: toBase64url(logHead),
		ciphertext: toBase64url(bytes),
		signature: toBase64url(signature),
	}
}
