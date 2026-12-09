/** A child's stdout, read as lines. `next` resolves to `undefined` once the stream has ended. */
export type Lines = {
	readonly next: () => Promise<string | undefined>
	readonly close: () => void
}

/** Moves the complete lines of `text` into `lines`, and returns the text after its last newline. */
function takeLines(text: string, lines: string[]): string {
	const parts = text.split("\n")
	lines.push(...parts.slice(0, -1))
	return parts[parts.length - 1] ?? ""
}

/** Reads a child's stdout as lines: a line is complete at its newline, and the last one may lack it. */
export function linesOf(stream: ReadableStream<Uint8Array>): Lines {
	const reader = stream.getReader()
	const decoder = new TextDecoder()
	const complete: string[] = []
	let partial = ""
	let ended = false
	const pump = async (): Promise<void> => {
		const chunk = await reader.read()
		if (chunk.done) {
			ended = true
			// Flushes a multi-byte character the decoder still holds, then the last line, which may lack its newline.
			partial = takeLines(partial + decoder.decode(), complete)
			if (partial !== "") complete.push(partial)
			partial = ""
			return
		}
		partial = takeLines(partial + decoder.decode(chunk.value, { stream: true }), complete)
	}
	return {
		next: async () => {
			while (complete.length === 0 && !ended) await pump()
			return complete.shift()
		},
		close: () => {
			reader.cancel().catch(() => undefined)
		},
	}
}
