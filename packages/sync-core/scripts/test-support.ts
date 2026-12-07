import { SyncError } from "../src/index"

/** The `code` a synchronous call throws, or `"none"` when it returns. Other errors report `"other"`. */
export function codeOf(call: () => unknown): string {
	try {
		call()
		return "none"
	} catch (error) {
		return error instanceof SyncError ? error.code : "other"
	}
}

/** The `code` an awaited promise rejects with, or `"none"` when it resolves. */
export async function codeOfAsync(promise: Promise<unknown>): Promise<string> {
	try {
		await promise
		return "none"
	} catch (error) {
		return error instanceof SyncError ? error.code : "other"
	}
}

/** A deterministic byte pattern: byte i is (7i + 3) mod 256, so tests are reproducible. */
export const counter = (length: number): Uint8Array =>
	Uint8Array.from({ length }, (_, i) => (i * 7 + 3) & 0xff)
