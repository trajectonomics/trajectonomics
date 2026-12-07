/** A command or a start the relay refuses, with the reason for the operator. The CLI exits 1 on it. */
export class RefusedError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "RefusedError"
	}
}
