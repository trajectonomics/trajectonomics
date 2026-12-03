# traj feedback posts to intake, and keeps only what it needs to withdraw it

Status: accepted. Not yet released.

The command line had no way to tell the team something without leaving it: a person who found a bug
or wanted a feature had to find a URL. `traj feedback` posts to the intake Worker at
`intake.trajectonomics.com` (intake ADR-0001), and the four leaves let a person read exactly what
would be sent before sending it, then see and withdraw what was sent (#1195).

The body is the feedback, not a support conversation. Nothing is kept locally by default, and the
only local file is the receipt the service issues: its id and secret, the kind, and the two dates.
The secret is what proves the caller may delete the receipt later, so it is saved to a file only its
owner can read and is never printed. A message, a reply address or a secret never reaches the
telemetry the CLI already sends.

## Decision

- **Four leaves, one group.** `feedback preview` builds and prints the exact JSON body without a
  request or a write; `feedback send` posts it; `feedback list` asks the service for the state of
  every saved receipt; `feedback delete <id>` withdraws one. The group is hidden from the first
  help page and listed by `help --all`, like the other setup commands, because it is not part of
  keeping a ledger. No leaf opens the ledger, so a failure never adds the `openretire init` hint
  that the ledger commands carry.
- **The service contract is closed.** `POST /v1/feedback` takes exactly
  `{app, appVersion, platform, lang, message, replyEmail}`, with `lang` fixed to `en`, `platform`
  null when nothing printable is known, and `replyEmail` null when it was not given. Every request
  carries `X-Intake-Client: <app>/<version>` and `Content-Type: application/json`, and never an
  `Origin` header: the service refuses a browser-shaped request, and a CLI is not a browser.
  `POST /v1/receipts/status` and `POST /v1/receipts/delete` take `{receipts: [{id, secret}]}` in
  batches of at most 100.
- **The app identity comes from the environment, not from the caller.** `TRAJ_INTAKE_CLIENT`
  (`traj/1.2.3` or `desktop/0.3.0`, matching `^(openjot|traj|desktop)/[0-9A-Za-z.+-]{1,32}$`) sets
  both the header and the body's `app` and `appVersion`, so the desktop app, which wraps this CLI,
  reports itself rather than claiming to be `traj`. Unset means `traj` and the CLI's own version.
  `openjot` is a service client but not a CLI one, so it is refused here.
- **The service URL is production unless a test or a developer says otherwise.**
  `TRAJ_INTAKE_URL` takes an `https` origin, or a loopback `http` origin with an explicit port for
  a local stub. A URL with a path, a query, a fragment, a user name or a non-loopback `http`
  scheme is refused rather than silently rewritten.
- **The receipt file is the only local state.** It lives at
  `<dataDirectory(env)>/intake-receipts.json`, beside the ledger and not inside it, so a test or a
  second profile can point `TRAJ_HOME` at a scratch directory. It is read through a strict schema
  (a file this CLI did not write is `receipts_corrupt`, exit 1, never a crash or an empty list),
  written to a temporary file and renamed into place with mode `0600`. `sentOn` is the local
  calendar day, so a receipt reads as the day the person sent it, not as UTC.
- **The receipt can be kept before anything is sent.** `feedback send` reads and rewrites the
  receipts file before it posts, so a file the CLI cannot keep sends nothing: a secret it could not
  save would be a feedback the person can never delete. A receipt is added only after the service
  answers with one, and a write that still fails then is `receipt_unsaved` (exit 1), which names the
  id and says not to send again. Two sends at the same moment can lose one receipt, because the
  file is read, changed and written whole; the feedback itself still arrived. The message is never
  spooled to disk: keeping a copy to retry later would mean keeping the feedback and the reply
  address, which is exactly what this command avoids.
- **Withdrawing is remote first, local second.** `feedback delete` only removes the local receipt
  after the service reports it deleted or already gone. An id this CLI never saved is
  `receipt_not_found` (exit 4) and makes no request. A receipt the service no longer holds is
  removed locally as gone, so a receipt that expired does not become undeletable.
- **Listing never fails on a network problem.** `feedback list` validates the environment, then
  reports `held`, `gone` or `unknown` per receipt and a note when the service could not be asked.
  Its job is to show what is saved; refusing to print the file because the network is down would
  hide the ids a person needs.
- **Codes name the failure, and the retryable ones say so.** `feedback_empty`,
  `feedback_too_long` (over 4000 characters or 8 KiB of JSON), `feedback_bad_email` and
  `feedback_control_chars` are exit 2; `intake_client_invalid`, `intake_url_invalid` and
  `intake_offline` are exit 3; `intake_rate_limited` and `intake_busy` are exit 3 and retryable.
  `intake_offline` is not retryable: the request may have reached the service before the connection
  failed, so a retry can send the feedback twice;
  `intake_rejected` (a 4xx) is exit 3, `intake_failed` (a 5xx or an unreadable answer) is exit 1,
  and a missing local receipt is exit 4. Every leaf declares every code it can raise in its
  `errorCodes`, including the ones another leaf raises, so `schema --json` is the whole contract.
- **No test or example reaches the real host.** `src/feedback/stub.ts` starts a loopback
  `Bun.serve` that checks the header, the content type, the absent `Origin` and the 8 KiB body,
  implements all three routes and issues deterministic receipt ids. Unit tests use it for the
  command walkthroughs, and `help-examples.test.ts` points `TRAJ_INTAKE_URL` at it for every
  example, so a printed example that would post is run against a local stand-in.

## Considered options

**A retry queue on disk** was rejected. A queue means the message and the reply address sit in a
file until a later run, which is a stronger privacy promise than the command makes; the receipt
already identifies a send that succeeded, and a failed send is cheap to repeat by hand.

**Posting from the Dashboard in a browser** was rejected. The service refuses a request with an
`Origin`; a browser cannot remove it, and adding CORS would widen what the intake endpoint accepts
for no gain over the CLI the person already has open.

**Keeping the message beside the receipt** was rejected. `list` and `delete` need the id, the
secret and the dates, not the words; keeping the words would turn the receipts file into a second
copy of what the person asked the team to hold for at most 180 days.

**Naming the CLI `openjot` when it runs inside the desktop app** was rejected. The app that shows
the prompt is `desktop`, and the service distinguishes it from the Android app so a reply can be
routed; `traj` and `desktop` are the two clients this command may claim to be.

**Storing the reply address separately so it can be reused** was rejected. The body is the only
place an address belongs, and the service keeps it with the feedback under the same expiry.
