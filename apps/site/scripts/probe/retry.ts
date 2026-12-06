/** The error `wrangler dev` prints when another process already holds the port it asks for. */
const PORT_IN_USE = "Address already in use"

/**
 * Whether to start `wrangler dev` again. Only a first attempt retries, and only for a port that was
 * already taken: any other early exit fails, and so does a second clash.
 */
export function shouldRetry(stderr: string, attempt: number): boolean {
	return attempt === 1 && stderr.includes(PORT_IN_USE)
}
