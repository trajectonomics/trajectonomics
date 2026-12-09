import { type ModelChoice, modelsFromSearch, modelsToSearch } from "../lib/model-selection"
import { type Selection, selectionFromSearch, selectionToSearch } from "../lib/plan-selection"

/** The Limits chart's drawn bars, filtered and unfiltered, for the count beside the menus. */
export type BarCount = { visible: number; total: number }

/** The browser state behind the three filter menus, mirrored into the address bar. */
export class FilterState {
	plans = $state<Selection>(null)
	models = $state<ModelChoice>(null)
	/** Free-route models included in the usage read; the page hides them unless asked. */
	free = $state(false)
	barCount = $state<BarCount>({ visible: 0, total: 0 })

	constructor(search: string) {
		this.plans = selectionFromSearch(search)
		this.models = modelsFromSearch(search)
		this.free = new URLSearchParams(search).get("free") === "1"
	}

	setPlans = (next: Selection): void => {
		this.plans = next
		this.write()
	}

	setModels = (next: ModelChoice): void => {
		this.models = next
		this.write()
	}

	setFree = (next: boolean): void => {
		this.free = next
		this.write()
	}

	setBarCount = (count: BarCount): void => {
		this.barCount = count
	}

	/** Every filter parameter shares one replaceState, so a reload restores them together. */
	private write(): void {
		const params = new URLSearchParams(
			modelsToSearch(selectionToSearch(window.location.search, this.plans), this.models),
		)
		if (this.free) params.set("free", "1")
		else params.delete("free")
		const query = params.toString()
		const search = query === "" ? "" : `?${query}`
		window.history.replaceState(
			null,
			"",
			`${window.location.pathname}${search}${window.location.hash}`,
		)
	}
}
