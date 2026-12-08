import { runReconcile } from "../billing/reconcile"
import { billingFrom } from "../billing/settings"
import { type Env, relayVarsOf } from "./env"

/** The daily reconcile, from the cron. Without `POLAR_TOKEN` it logs and returns (relay ADR 0002, decision 9). */
export async function reconcileFromEnv(env: Env): Promise<void> {
	const billing = billingFrom(relayVarsOf(env))
	if (!billing.ok) {
		console.error("relay: billing is misconfigured; the daily reconcile is skipped", billing.errors)
		return
	}
	const result = await runReconcile({
		db: env.BILLING,
		api: billing.settings.polarApi,
		token: env.POLAR_TOKEN,
		products: billing.settings.products,
		now: Date.now(),
	})
	if (result === "skipped")
		console.log("relay: POLAR_TOKEN is unset; the daily reconcile is skipped")
	else console.log(`relay: daily reconcile ${result}`)
}
