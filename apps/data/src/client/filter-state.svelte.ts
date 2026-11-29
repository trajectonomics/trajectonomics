import { type ModelSelection, modelsFromSearch, modelsToSearch } from "../lib/model-selection"
import { type Selection, selectionFromSearch, selectionToSearch } from "../lib/plan-selection"

/** The Limits chart's drawn bars, filtered and unfiltered, for the count beside the menus. */
export type BarCount = { visible: number; total: number }

/** The browser state behind the three filter menus, mirrored into the address bar. */
export class FilterState {
	plans = $state<Selection>(null)
	models = $state<ModelSelection>(null)
	barCount = $state<BarCount>({ visible: 0, total: 0 })

	constructor(search: string) {
		this.plans = selectionFromSearch(search)
		this.models = modelsFromSearch(search)
	}

	get dirty(): boolean {
		return this.plans !== null || this.models !== null
	}

	setPlans = (next: Selection): void => {
		this.plans = next
		this.write()
	}

	setModels = (next: ModelSelection): void => {
		this.models = next
		this.write()
	}

	reset = (): void => {
		this.plans = null
		this.models = null
		this.write()
	}

	setBarCount = (count: BarCount): void => {
		this.barCount = count
	}

	/** Both parameters share one replaceState, so a reload restores both filters together. */
	private write(): void {
		const search = modelsToSearch(
			selectionToSearch(window.location.search, this.plans),
			this.models,
		)
		window.history.replaceState(
			null,
			"",
			`${window.location.pathname}${search}${window.location.hash}`,
		)
	}
}
