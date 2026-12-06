import {
	base64url,
	GOOGLE_TOKEN_URL,
	jwtSigningInput,
	pemToPkcs8,
	serviceAccountKey,
} from "../core/google-jwt"
import { OPENJOT_PACKAGE, parsePlayInstalls } from "../core/play-installs"
import type { Env } from "../env"
import type { ProductFigure } from "./product-feeds"
import { SourceFailure } from "./source-value"

const STORAGE_BASE = "https://storage.googleapis.com/storage/v1/b"
const GRANT_TYPE = "urn:ietf:params:oauth:grant-type:jwt-bearer"
const TIMEOUT_MS = 10_000

function reportMonths(nowMs: number): [string, string] {
	const date = new Date(nowMs)
	const year = date.getUTCFullYear()
	const month = date.getUTCMonth() + 1
	const current = `${year}${String(month).padStart(2, "0")}`
	const prev = month === 1 ? `${year - 1}12` : `${year}${String(month - 1).padStart(2, "0")}`
	return [current, prev]
}

async function signAssertion(keyJson: string, nowMs: number): Promise<string> {
	const key = serviceAccountKey(keyJson)
	const input = jwtSigningInput(key, Math.floor(nowMs / 1000))
	const cryptoKey = await crypto.subtle.importKey(
		"pkcs8",
		pemToPkcs8(key.privateKeyPem),
		{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
		false,
		["sign"],
	)
	const signature = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		cryptoKey,
		new TextEncoder().encode(input),
	)
	return `${input}.${base64url(new Uint8Array(signature))}`
}

async function mintToken(keyJson: string, fetchFn: typeof fetch, nowMs: number): Promise<string> {
	const assertion = await signAssertion(keyJson, nowMs)
	const body = new URLSearchParams({ grant_type: GRANT_TYPE, assertion }).toString()
	const response = await fetchFn(GOOGLE_TOKEN_URL, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body,
		redirect: "manual",
		signal: AbortSignal.timeout(TIMEOUT_MS),
	})
	if (!response.ok) throw new SourceFailure(response.status)
	const parsed = (await response.json()) as unknown
	const token =
		typeof parsed === "object" && parsed !== null
			? (parsed as { access_token?: unknown }).access_token
			: undefined
	if (typeof token !== "string" || token.length === 0) throw new SourceFailure(response.status)
	return token
}

async function readMonth(
	bucket: string,
	ym: string,
	token: string,
	today: string,
	fetchFn: typeof fetch,
): Promise<ProductFigure[]> {
	const objectName = `stats/installs/installs_${OPENJOT_PACKAGE}_${ym}_overview.csv`
	const url = `${STORAGE_BASE}/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}?alt=media`
	const response = await fetchFn(url, {
		headers: { authorization: `Bearer ${token}` },
		redirect: "manual",
		signal: AbortSignal.timeout(TIMEOUT_MS),
	})
	if (response.status === 404) return []
	if (!response.ok) throw new SourceFailure(response.status)
	const bytes = new Uint8Array(await response.arrayBuffer())
	return parsePlayInstalls(bytes, today)
}

/**
 * Reads OpenJot's Active Device Installs from Play Console's monthly overview CSV in Cloud
 * Storage, falling back to the previous UTC month when the current month has no rows yet.
 */
export async function openjotInstalls(
	env: Env,
	fetchFn: typeof fetch,
	nowMs: number,
): Promise<ProductFigure[] | null> {
	const keyJson = env.PLAY_SA_KEY
	const bucket = env.PLAY_REPORTS_BUCKET
	if (keyJson === undefined || keyJson === "" || bucket === undefined || bucket === "") {
		console.warn("data: product metric openjot_installs skipped (no Play key or bucket)")
		return null
	}
	const token = await mintToken(keyJson, fetchFn, nowMs)
	const today = new Date(nowMs).toISOString().slice(0, 10)
	const [current, prev] = reportMonths(nowMs)
	const currentRows = await readMonth(bucket, current, token, today, fetchFn)
	if (currentRows.length > 0) return currentRows
	const prevRows = await readMonth(bucket, prev, token, today, fetchFn)
	if (prevRows.length > 0) return prevRows
	console.warn("data: product metric openjot_installs has no Play report yet")
	return null
}
