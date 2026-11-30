import { INSTALL_URL } from "../components/hosted/message"
import { ONE_PLAN_MVP } from "../lib/view/mvp"
import type { FocusButton, SetupAction } from "../lib/view/overview/focus-setup"
import { withBase } from "./links"

/**
 * The hosted Demo's setup action: with no plan, the setup's first step is a link under the base path; any other
 * setup case points at the install, the same target the demo notice's "Get traj" uses, since the Demo has no write path.
 */
export function setupButton(action: SetupAction = "plan"): FocusButton {
	if (action === "first") {
		// One-plan MVP: the setup's own first step, not the retired guided page (web ADR 0051, ADR 0053).
		return {
			label: "Set up a first plan",
			href: withBase(ONE_PLAN_MVP ? "/start/you/" : "/plans/new/"),
			external: false,
		}
	}
	return { label: "Start a plan", href: INSTALL_URL, external: true }
}
