/**
 * The most a reply may hold. A pull page of 200 changes of the 64 KiB maximum is about 18 MB in
 * base64url, so a relay that sends more is answering out of protocol, and a hostile one could
 * otherwise fill memory within the timeout.
 */
export const MAX_REPLY_BYTES: number = 32 * 1024 * 1024

/** Reads a reply's text, giving up (as an unreachable relay) once it passes `MAX_REPLY_BYTES`. */
export async function boundedText(response: Response): Promise<string> {
	if (response.body === null) return ""
	const reader = response.body.getReader()
	const chunks: Uint8Array[] = []
	let total = 0
	for (;;) {
		const { done, value } = await reader.read()
		if (done) break
		total += value.byteLength
		if (total > MAX_REPLY_BYTES) {
			await reader.cancel()
			throw new Error("the relay's reply is larger than this CLI reads")
		}
		chunks.push(value)
	}
	return new TextDecoder().decode(Buffer.concat(chunks))
}
