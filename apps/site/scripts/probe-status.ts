import { checkProbeResponses } from "../src/lib/probe/check-probe"
import { PROBES, type Probe, type ProbeResponse } from "../src/lib/probe/probes"
import {
	type DevServer,
	signalGroup,
	startDevServer,
	stop,
	waitUntilServing,
} from "./probe/dev-server"
import { freePorts } from "./probe/ports"
import { shouldRetry } from "./probe/retry"
import { reportFailures } from "./report-failures"

const REQUEST_TIMEOUT_MS = 10_000
const HARD_TIMEOUT_MS = 90_000

/** The headers one probe sends: the Visitor signals and the Language choice the request carries. */
function headersOf(probe: Probe): Record<string, string> {
	const headers: Record<string, string> = {}
	if (probe.acceptLanguage !== null) headers["Accept-Language"] = probe.acceptLanguage
	if (probe.country !== null) headers["CF-IPCountry"] = probe.country
	if (probe.cookie !== null) headers["Cookie"] = probe.cookie
	if (probe.secGpc !== null) headers["Sec-GPC"] = probe.secGpc
	return headers
}

async function readResponses(baseUrl: string): Promise<readonly ProbeResponse[]> {
	const responses: ProbeResponse[] = []
	for (const probe of PROBES) {
		const response = await fetch(`${baseUrl}${probe.path}`, {
			redirect: "manual",
			headers: headersOf(probe),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		})
		const html = await response.text()
		responses.push({
			probe,
			status: response.status,
			location: response.headers.get("location"),
			setCookies: response.headers.getSetCookie(),
			vary: response.headers.get("vary"),
			cacheControl: response.headers.get("cache-control"),
			etag: response.headers.get("etag"),
			contentSecurityPolicy: response.headers.get("content-security-policy"),
			contentType: response.headers.get("content-type"),
			html,
		})
	}
	return responses
}

/** Probe a local Worker after the build, returning the process exit code. */
export async function main(): Promise<number> {
	let running: DevServer | undefined
	const hardStop = setTimeout(() => {
		if (running !== undefined) signalGroup(running, "SIGKILL")
		console.error(`probe:status: no answer within ${HARD_TIMEOUT_MS / 1000}s`)
		process.exit(1)
	}, HARD_TIMEOUT_MS)
	try {
		for (let attempt = 1; ; attempt++) {
			const [port, inspectorPort] = await freePorts(2)
			if (port === undefined || inspectorPort === undefined) {
				console.error("probe:status: could not take two free ports")
				return 1
			}
			const baseUrl = `http://127.0.0.1:${port}`
			const proc = startDevServer(port, inspectorPort)
			running = proc
			if (await waitUntilServing(baseUrl, proc)) {
				return reportFailures("probe:status", checkProbeResponses(await readResponses(baseUrl)))
			}
			const stderr = await new Response(proc.stderr).text()
			await stop(proc)
			running = undefined
			if (!shouldRetry(stderr, attempt)) {
				console.error("probe:status: wrangler dev exited before it answered")
				console.error(stderr)
				return 1
			}
			console.error("probe:status: wrangler dev found its port in use, retrying on fresh ports")
		}
	} finally {
		clearTimeout(hardStop)
		if (running !== undefined) await stop(running)
	}
}

if (import.meta.main) {
	process.exitCode = await main()
}
