# ADR 0001: Trajectonomics is the platform, and every app works without it

## Status

Accepted, 2026-12-03 (owner, thread "Optional Sign-In and Platform Design"; issue #1193).

This is the first decision recorded at the repository root. A root ADR holds a decision that binds
more than one package; each package keeps its own `docs/adr/` for the rest
([`docs/agents/domain.md`](../agents/domain.md)).

## Context

Three products now touch a shared account: OpenJot signs in to it (#1190), OpenRetire and its
desktop app will, and the relay, the MCP server and a later LINE bot will check its tokens. The
auth service already has two self-hosted server modes ([auth ADR 0001](../../apps/auth/docs/adr/0001-better-auth-platform-with-two-server-modes.md)),
and it answers at `platform.trajectonomics.com` since the host move ([auth ADR 0006](../../apps/auth/docs/adr/0006-the-platform-lives-at-platform-trajectonomics-com.md));
`auth.trajectonomics.com` stays attached as the legacy host for shipped clients.
What was missing is one place that says which parts are ours to host, which parts anyone may run,
and what an app may send us without asking. Each app's privacy text answered that for itself, and
the answers had started to drift.

## Decision

1. **Trajectonomics is the platform.** The platform is the account, the Your data page (#1194),
   the feedback and donation intake (#1195, #1196) and the intake for opt-in analytics. We host it,
   and only we do. It has one host: `platform.trajectonomics.com`, after the move from
   `auth.trajectonomics.com` (owner, 2026-12-04; auth ADR 0006). The old host stays attached as the
   legacy host for shipped clients.
2. **Every app works with no account and no network.** OpenJot and OpenRetire (`openretire`, the
   Dashboard and the desktop app) keep their data on the device and do every job offline. Signing
   in adds things; it never unlocks the app.
3. **The app servers are open source and self-hostable.** The relay (#462), the MCP server and a
   later LINE bot ship as code anyone may run. A self-hosted server runs in one of the two auth
   modes of auth ADR 0001: `platform` (Trajectonomics accounts, free) or `none` (no accounts).
   There is no third issuer.
4. **The account is free forever.** Only hosted sync is paid (#462). No feature of the account,
   Your data or the intake is ever behind a payment.
5. **A "no platform" build flag compiles out every call to us.** It is for F-Droid later. Such a
   build carries no sign-in, no analytics and no intake code, rather than code that is switched
   off.
6. **Opt-in data goes to us even with a self-hosted server.** The backend URL (whose relay or MCP
   server an app talks to) and the platform (where the account and the intake live) are two
   separate choices. Pointing an app at your own server does not move the analytics, feedback or
   donations you opted in to; turning those off is its own switch.
7. **The data controller is the owner, as a person, for now,** and a Trajectonomics company later.
   There is one platform privacy policy, with a section per app. An app's own privacy text
   describes the app and points to it.
8. **`trajectonomics.com/platform/` says all of this in plain words:** what each app sends and why,
   how to self-host, and a link to the account page (`platform.trajectonomics.com/account/`). The
   Site's footer and every app's privacy screen link to it.

## Consequences

- A new app or server states, in its first pull request, what it sends to the platform, and the
  `/platform/` page gains its row in the same change.
- An app never makes a call to the platform that the "no platform" flag cannot remove. A shared
  client module is the one place such a call lives, so the flag has one seam per app.
- Self-hosting documentation for each server names both modes and says plainly that opt-in data
  still goes to the platform.
- When the company exists, the controller changes in one place: the platform privacy policy, with
  each app's text pointing to it.
- OpenRetire's usage count is on by default and stops with one command (`openretire telemetry off`,
  `DO_NOT_TRACK=1`), which predates this decision; the page states it as it is. OpenJot's is off
  until the person turns it on.
