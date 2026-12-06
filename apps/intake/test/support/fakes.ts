/** A Map-backed R2 bucket that records what is stored and when it is deleted. */
export class FakeImages {
	objects = new Map<string, { bytes: Uint8Array; type: string }>()
	failDelete = false
	onDelete: ((keys: string[]) => void) | null = null

	async put(
		key: string,
		bytes: Uint8Array,
		options?: { httpMetadata?: { contentType?: string } },
	): Promise<object> {
		this.objects.set(key, { bytes, type: options?.httpMetadata?.contentType ?? "" })
		return {}
	}

	async delete(keys: string | string[]): Promise<void> {
		const list = typeof keys === "string" ? [keys] : keys
		if (this.failDelete) throw new Error("synthetic R2 failure")
		this.onDelete?.(list)
		for (const key of list) this.objects.delete(key)
	}
}

export type SentMail = {
	from: string
	to: string
	subject: string
	text: string
	replyTo?: string
}

/** A send_email binding that records each attempt and can fail on demand. */
export class FakeNotify {
	attempts = 0
	sent: SentMail[] = []
	fail = false

	async send(message: SentMail): Promise<{ success: boolean }> {
		this.attempts += 1
		if (this.fail) throw new Error("synthetic email failure")
		this.sent.push(message)
		return { success: true }
	}
}

/** A rate limiter whose answer a test decides. */
export class FakeLimit {
	success = true
	calls: string[] = []

	async limit(options: { key: string }): Promise<{ success: boolean }> {
		this.calls.push(options.key)
		return { success: this.success }
	}
}
