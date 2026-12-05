import type { Env } from "../command"
import { type AppError, fail } from "../errors"

/** The intake service this CLI posts to when TRAJ_INTAKE_URL does not name another one. */
export const DEFAULT_INTAKE_URL: string = "https://intake.trajectonomics.com"

/** The `X-Intake-Client` header and body app the intake Worker accepts (intake ADR-0001). */
const CLIENT_PATTERN = /^(openjot|traj|desktop)\/[0-9A-Za-z.+-]{1,32}$/

/** Apps this command line may name: the protocol's stable `traj`, or the desktop app's `desktop`. */
const CLI_APPS = new Set(["traj", "desktop"])

/** The most platform text the intake body carries. */
export const PLATFORM_MAX: number = 40

/** The app and version a feedback body and its header name. */
export type IntakeClient = {
	app: "traj" | "desktop"
	appVersion: string
	/** The exact `X-Intake-Client` value: `<app>/<version>`. */
	header: string
}

function invalidClient(value: string): AppError {
	return fail("intake_client_invalid", {
		message: `TRAJ_INTAKE_CLIENT is not an app name and version: ${JSON.stringify(value)}.`,
		hint: "Set it to traj/<version> or desktop/<version>, or unset it.",
	})
}

/**
 * The client identity: `traj/<version>` by default, or TRAJ_INTAKE_CLIENT when the desktop app
 * sets it, such as `desktop/0.3.0`. The variable sets both the header and the body's app and
 * version, and an unusable value is refused rather than ignored (cli ADR-0093).
 */
export function intakeClient(env: Env, version: string): IntakeClient | AppError {
	const raw = env["TRAJ_INTAKE_CLIENT"]
	if (raw === undefined) {
		return { app: "traj", appVersion: version, header: `traj/${version}` }
	}
	const match = CLIENT_PATTERN.exec(raw)
	if (match === null) return invalidClient(raw)
	const app = match[1] ?? ""
	if (!CLI_APPS.has(app)) return invalidClient(raw)
	return {
		app: app as IntakeClient["app"],
		appVersion: raw.slice(app.length + 1),
		header: raw,
	}
}

function invalidUrl(value: string): AppError {
	return fail("intake_url_invalid", {
		message: `TRAJ_INTAKE_URL is not a URL this CLI accepts: ${JSON.stringify(value)}.`,
		hint: "Use https://…, or http://127.0.0.1:<port> or http://localhost:<port> for a local stub.",
	})
}

/** True for the two loopback forms a test stub uses: plain http on 127.0.0.1 or localhost, with a port. */
function isLoopback(url: URL): boolean {
	if (url.protocol !== "http:") return false
	if (url.port === "") return false
	return url.hostname === "127.0.0.1" || url.hostname === "localhost"
}

/**
 * The base URL every request is appended to: TRAJ_INTAKE_URL when set, otherwise the production
 * service. A value is accepted only when it is an https URL or a loopback http URL with a port,
 * so a typo cannot send feedback somewhere plaintext (cli ADR-0093).
 */
export function intakeBaseUrl(env: Env): string | AppError {
	const raw = env["TRAJ_INTAKE_URL"]
	if (raw === undefined) return DEFAULT_INTAKE_URL
	let url: URL
	try {
		url = new URL(raw)
	} catch {
		return invalidUrl(raw)
	}
	const secure = url.protocol === "https:" && url.hostname !== ""
	if (!secure && !isLoopback(url)) return invalidUrl(raw)
	if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
		return invalidUrl(raw)
	}
	const path = url.pathname.replace(/\/+$/, "")
	return `${url.origin}${path === "/" ? "" : path}`
}

/** `${platform} ${arch}`, reduced to printable ASCII and cut to 40 characters; null when empty. */
export function platformText(
	platform: string = process.platform,
	arch: string = process.arch,
): string | null {
	const text = `${platform} ${arch}`
		.replace(/[^\x20-\x7e]/g, "")
		.slice(0, PLATFORM_MAX)
		.trim()
	return text === "" ? null : text
}
