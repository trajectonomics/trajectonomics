import type { DeviceSpace } from "./device-types"
import { modelOf } from "./model-seam"
import { storeOf } from "./relay"
import type { Sim } from "./sim-types"

/**
 * Gives a copy the epochs of the envelopes the relay holds for its account in this space, as a log
 * read would leave it. Test-only: the production paths hold epochs from log-read answers and from
 * a device's own appends (`device-logread.ts`, `device-member.ts`).
 */
export function grantEpochs(sim: Sim, space: DeviceSpace): void {
	const holder = sim.devices.find((device) =>
		[...modelOf(sim, device.index).spaces.values()].includes(space),
	)
	const account = holder === undefined ? undefined : sim.world.accounts[holder.account]
	if (account === undefined) throw new Error("grantEpochs: the copy belongs to no device")
	const stored = storeOf(sim.relay, space.index).envelopesOf(
		account.id,
		-1,
		Number.MAX_SAFE_INTEGER,
	)
	for (const envelope of stored) space.epochs.add(envelope.epoch)
}
