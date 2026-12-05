<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount, tick } from "svelte"
import { consentHistory, listGrants, listPasskeys, listSignInMethods } from "../client/account"
import { getConsent, signOut } from "../client/auth"
import { ensureConsent, ensureSignedIn } from "../client/guard"
import type { Grant, MarketingConsent, Passkey, SessionUser, SignInMethod } from "../lib/api-types"
import { dictionaryFor, type Language, pagePath } from "../lib/language"
import AccountIdentity from "./AccountIdentity.svelte"
import ConsentHistory from "./ConsentHistory.svelte"
import DeleteAccount from "./DeleteAccount.svelte"
import DownloadData from "./DownloadData.svelte"
import EmailUpdates from "./EmailUpdates.svelte"
import Grants from "./Grants.svelte"
import LoadFailure from "./LoadFailure.svelte"
import Loading from "./Loading.svelte"
import Passkeys from "./Passkeys.svelte"
import SignInMethods from "./SignInMethods.svelte"

let { language }: { language: Language } = $props()
const words = $derived(dictionaryFor(language))
let user = $state<SessionUser | null>(null)
let consent = $state<MarketingConsent | null>(null)
let grants = $state<readonly Grant[]>([])
let passkeys = $state<readonly Passkey[]>([])
let signInMethods = $state<readonly SignInMethod[]>([])
let history = $state<readonly MarketingConsent[]>([])
let view = $state<"loading" | "ready" | "failed">("loading")
let signOutError = $state("")
/** Set when a failed deletion leaves nothing the account controls could truthfully do. */
let ended = $state<"signed-out" | "unconfirmed" | null>(null)
let endedAlert: HTMLParagraphElement | undefined = $state()

onMount(() => {
	void load()
})

async function load(): Promise<void> {
	view = "loading"
	try {
		const signedIn = await ensureSignedIn(language)
		if (signedIn === null) return
		if (!(await ensureConsent(language))) return
		const [state, grantList, passkeyList, signInList, consentRows] = await Promise.all([
			getConsent(),
			listGrants(),
			listPasskeys(),
			listSignInMethods(),
			consentHistory(),
		])
		user = signedIn.session.user
		consent = state
		grants = grantList.grants
		passkeys = passkeyList
		signInMethods = signInList
		history = consentRows.history
		view = "ready"
		// The sections exist only now, after the browser already looked for the address's fragment
		// (OpenJot's banner opens `#sync`), so follow it once they are painted.
		await tick()
		followFragment()
	} catch {
		// Nothing on the page is painted from a half-read answer: a failed read is its own state.
		view = "failed"
	}
}

/**
 * Scrolls to the section the address names and moves focus there, so a keyboard or screen reader
 * starts where the eye does. Only a section with `tabindex="-1"` takes the focus.
 */
function followFragment(): void {
	let id: string
	try {
		id = decodeURIComponent(window.location.hash.slice(1))
	} catch {
		return // A malformed escape names no section.
	}
	if (id === "") return
	const target = document.getElementById(id)
	if (target === null) return
	target.scrollIntoView()
	target.focus({ preventScroll: true })
}

/** Re-reads the history after a saved answer; a failed read keeps the list already on the page. */
/** Counts history reads, so an older answer that arrives last never replaces a newer list. */
let historyReads = 0

async function refreshHistory(): Promise<void> {
	historyReads += 1
	const read = historyReads
	try {
		const latest = (await consentHistory()).history
		if (read === historyReads) history = latest
	} catch {
		// The saved answer stands; only the list is stale, and the next save refreshes it again.
	}
}

async function out(): Promise<void> {
	signOutError = ""
	try {
		await signOut()
	} catch {
		// A failed sign-out leaves the session in place; staying on the page is the honest answer.
		signOutError = words.accountSignOutError
		return
	}
	window.location.assign(pagePath(language, "sign-in"))
}

/** The session ended, or the outcome is unknown: only the message and one way on are shown. */
function deleteFailed(outcome: "signed-out" | "unconfirmed"): void {
	ended = outcome
	void tick().then(() => endedAlert?.focus())
}

function reload(): void {
	window.location.reload()
}
</script>

{#if view === "failed"}
	<LoadFailure message={words.accountLoadError} retryLabel={words.loadRetry} onretry={load} />
{:else if ended !== null}
	<div class="panel">
		<h1 class="page-title">{words.accountTitle}</h1>
		<p class="form-message" role="alert" tabindex="-1" bind:this={endedAlert}>
			{ended === "signed-out" ? words.accountDeleteSignedOut : words.accountDeleteUnconfirmed}
		</p>
		{#if ended === "signed-out"}
			<p class="legal-links"><a href={pagePath(language, "sign-in")}>{words.signInTitle}</a></p>
		{:else}
			<button class="button button-secondary" type="button" onclick={reload}>
				{words.accountDeleteReload}
			</button>
		{/if}
	</div>
{:else if view === "loading" || user === null}
	<Loading title={words.accountTitle} text={words.loading} />
{:else}
	<div class="account">
		<AccountIdentity {user} />
		<SignInMethods {language} methods={signInMethods} />
		<Passkeys {language} initial={passkeys} />
		<Grants {language} initial={grants} />
		<EmailUpdates {language} initial={consent} onsaved={refreshHistory} />
		<ConsentHistory {language} history={history} />
		<section class="account-section" aria-labelledby="ai-usage-heading">
			<h2 class="section-title" id="ai-usage-heading">{words.accountAiUsage}</h2>
			<p class="account-link-row">
				<a class="account-link" href="https://trajectonomics.com/data/me">
					{words.accountAiUsageLink}
				</a>
			</p>
		</section>
		<section class="account-section" id="sync" tabindex="-1" aria-labelledby="sync-heading">
			<div class="section-head">
				<h2 class="section-title" id="sync-heading">{words.accountSync}</h2>
				<span class="sync-badge">{words.accountSyncSoon}</span>
			</div>
			<p class="muted">{words.accountSyncNote}</p>
		</section>
		<DownloadData {language} />
		<div class="account-section">
			<button class="button button-secondary" type="button" onclick={out}>{words.accountSignOut}</button>
			{#if signOutError !== ""}
				<p class="form-message" role="alert">{signOutError}</p>
			{/if}
		</div>
		<DeleteAccount {language} email={user.email} onfailed={deleteFailed} />
	</div>
{/if}
