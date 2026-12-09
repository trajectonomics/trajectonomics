import type { Random } from "@trajectonomics/sync-core"

/** The runtime CSPRNG both adapters draw from: Bun and Workers both give the global Web Crypto. */
export const systemRandom: Random = (length) => crypto.getRandomValues(new Uint8Array(length))
