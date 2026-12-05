import type { R2Bucket, RateLimit, SendEmail } from "@cloudflare/workers-types"
import type { Env, RequestContext } from "../../src/env"
import { type TestDb, testDb } from "./d1"
import { FakeImages, FakeLimit, FakeNotify } from "./fakes"

export const NOW_MS = Date.UTC(2026, 11, 3, 5, 0, 0)
export const TODAY = "2026-12-03"
export const EXPIRES = "2027-05-31"

export type TestContext = RequestContext & {
	pending: Promise<unknown>[]
	flush: () => Promise<void>
}

/** A context whose waitUntil promises a test flushes explicitly. */
export function testContext(nowMs = NOW_MS): TestContext {
	const pending: Promise<unknown>[] = []
	return {
		nowMs,
		randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
		waitUntil: (promise) => {
			pending.push(promise)
		},
		pending,
		flush: async () => {
			await Promise.all(pending)
			pending.length = 0
		},
	}
}

export type Harness = {
	env: Env
	db: TestDb
	images: FakeImages
	notify: FakeNotify
	submitLimit: FakeLimit
	receiptLimit: FakeLimit
	context: TestContext
}

export type HarnessOptions = {
	notify?: boolean
	notifyTo?: string | null
	nowMs?: number
}

/** A full Env over an in-memory D1, a Map R2, a recording email binding and fake rate limits. */
export function harness(options: HarnessOptions = {}): Harness {
	const db = testDb()
	const images = new FakeImages()
	const notify = new FakeNotify()
	const submitLimit = new FakeLimit()
	const receiptLimit = new FakeLimit()
	const env: Env = {
		DB: db.db,
		IMAGES: images as unknown as R2Bucket,
		NOTIFY_FROM: "intake@example.test",
		SUBMIT_LIMIT: submitLimit as unknown as RateLimit,
		RECEIPT_LIMIT: receiptLimit as unknown as RateLimit,
	}
	if (options.notify !== false) env.NOTIFY = notify as unknown as SendEmail
	if (options.notifyTo !== null) env.NOTIFY_TO = options.notifyTo ?? "owner@example.test"
	return {
		env,
		db,
		images,
		notify,
		submitLimit,
		receiptLimit,
		context: testContext(options.nowMs),
	}
}
