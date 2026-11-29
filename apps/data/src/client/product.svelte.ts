import type { ProductPayload } from "../lib/product"
import { loadProduct } from "./api"

/** The product page's three states: reading, loaded, or a failed read. */
export type ProductStatus = "loading" | "ready" | "error"

/** The product page's browser state: one read at a time, and the newest answer wins. */
export class ProductState {
	status = $state<ProductStatus>("loading")
	payload = $state<ProductPayload | null>(null)
	#run = 0

	async load(): Promise<void> {
		const run = ++this.#run
		this.status = "loading"
		this.payload = null
		try {
			const result = await loadProduct()
			if (run !== this.#run) return
			this.payload = result
			this.status = "ready"
		} catch {
			if (run !== this.#run) return
			this.status = "error"
		}
	}
}
