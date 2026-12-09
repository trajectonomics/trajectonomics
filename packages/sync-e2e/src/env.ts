/**
 * The environment a child inherits: this process's, minus the relay's own settings (`RELAY_*`).
 * The harness sets those itself, so a stray `RELAY_TOKEN` in a developer's shell never reaches a run.
 */
export function inheritedEnv(
	parent: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
	const env: Record<string, string> = {}
	for (const [name, value] of Object.entries(parent)) {
		if (value !== undefined && !name.startsWith("RELAY_")) env[name] = value
	}
	return env
}
