import type { Random } from "@trajectonomics/sync-core"

/**
 * The randomness the sync modules take as an argument (sync-core's `Random`): the platform's
 * cryptographic generator. Every sync module takes its randomness from its caller, so a test can
 * pass a fixed source and this file is the only place that reads the generator.
 */
export const cryptoRandom: Random = (length) => crypto.getRandomValues(new Uint8Array(length))
