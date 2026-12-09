import { Cli, type CliSetup } from "./cli"
import type { PhoneSetup, WorldState } from "./finish"
import { Phone } from "./phone"
import { startProxy } from "./proxy"
import { makeTempDir } from "./temp"

/** A new phone behind its own recording proxy, holding its directory, proxy and relay address. */
export function phoneDevice(state: WorldState, name: string, phoneBin: string): PhoneSetup {
	const dir = makeTempDir(`phone-${name}`)
	const proxy = startProxy(state.relay.url)
	const setup: PhoneSetup = {
		name,
		phone: new Phone(dir, phoneBin, state.sink.url),
		proxy,
		relayUrl: proxy.url,
	}
	state.phones.push(setup)
	return setup
}

/**
 * A new `openretire` CLI behind its own recording proxy: a scratch `HOME` and `TRAJ_HOME`, each made
 * by `makeTempDir`. Throws when the world has no CLI binary, so a CLI journey fails plainly instead
 * of holding a half-made device.
 */
export function cliDevice(state: WorldState, name: string, cliBin: string | undefined): CliSetup {
	if (cliBin === undefined || cliBin === "")
		throw new Error(
			"world.cli() needs the openretire binary: run the journeys with `bun run e2e` (it sets OPENRETIRE_BIN)",
		)
	const home = makeTempDir(`cli-home-${name}`)
	const trajHome = makeTempDir(`cli-traj-${name}`)
	const proxy = startProxy(state.relay.url)
	const setup: CliSetup = {
		name,
		cli: new Cli({ home, trajHome }, cliBin, state.sink.url, () =>
			state.needles.map((needle) => needle.text),
		),
		proxy,
		relayUrl: proxy.url,
	}
	state.clis.push(setup)
	return setup
}
