# Sync between two devices

A user turns sync on for a ledger on one device and joins a second device to the same account with the sync password. An edit made on the first device reaches the second after a push and a pull, and then both devices export the same ledger bytes. The relay is the repository's own relay, started by hand for the run; the helper does not start it.

## Sub-features

- `sync-init` turns sync on for a ledger and reports its ids, with `seeded:true` and `keyStore:"file"`.
- `sync-join` adds a second device to the account and pulls the space into its empty ledger.
- `sync-push-pull` carries an edit from one device to the other.
- `sync-status` reads back the same space on both devices, with no network.
- `sync-export` proves the two ledgers are the same by the bytes `export` writes.

## How to get to it (user POV)

- Run `traj sync init --relay <origin>` with the sync password on standard input, once, on the first device. It prints the recovery key once.
- Run `traj sync join --relay <origin>` with the sync password on standard input on a second device whose ledger is empty.
- Run `traj sync push` on the device that made the edit, then `traj sync pull` on the other.
- Run `traj sync status --json` on either device to read its space.
- Run `traj export --out <dir>` on each device and compare the `traj.jsonl` files.

## Driving it with verify-traj

Preconditions:

- `verify-traj.sh` below means `skills/internal/skills/verify-traj/scripts/verify-traj.sh`, run from the worktree root.
- Device A is one run and device B is another, so each has its own scratch `home/`. `launch` builds `apps/cli/dist/traj` and prints `RUN=<path>`; keep the first as `RUN_A`. The second is `launch --no-build` and gives `RUN_B`.
- The sync password is fictional and passes the sync password rule: `marble quilt fennel orbit sawdust`. It goes on standard input only, one line, never in argv.
- Run each step in the same shell, so `RUN_A`, `RUN_B`, `ORIGIN` and `RELAY_PID` stay set.

- **Launch device A.** Run `verify-traj.sh launch`. Exit `0`; the last line is `RUN=<path>`, kept as `RUN_A`.
- **Launch device B.** Run `verify-traj.sh launch --no-build`. Exit `0`; its `RUN=<path>` is kept as `RUN_B` and is a different directory from `RUN_A`.
- **Doctor both devices.** Run `verify-traj.sh doctor --run "$RUN_A"` and `verify-traj.sh doctor --run "$RUN_B"`. Each exits `0` and prints `TRAJ_HOME=` naming its own `home/`.
- **Start the relay.** Run `RELAY_DATA=$(mktemp -d -p ~/.cache)`, then `RELAY_DATA="$RELAY_DATA" RELAY_PORT=0 bun apps/relay/src/bun/cli.ts serve > "$RUN_A/evidence/relay.txt" 2>&1 &` and `RELAY_PID=$!`. Wait for the line, at most 20 seconds: `for _ in $(seq 100); do grep -q 'relay listening on' "$RUN_A/evidence/relay.txt" && break; sleep 0.2; done`. Then `ORIGIN=$(sed -n 's/.*relay listening on \(http:\/\/[^ ]*\).*/\1/p' "$RUN_A/evidence/relay.txt" | head -n 1)`, which keeps the URL and drops the `(mode none)` that follows it. The line `relay listening on http://127.0.0.1:<port> (mode none)` is the proof; without it the relay did not start, and every step below is inconclusive.
- **Initialise device A and add its ledger.** Run `verify-traj.sh run --run "$RUN_A" --name init -- init --json`; `created` is `true`. Then run `verify-traj.sh run --run "$RUN_A" --name account-cash -- account add Cash --type asset --currency THB` and `--name account-food -- account add Food --type expense --currency THB`, and `verify-traj.sh run --run "$RUN_A" --name tx-first -- tx add --from Cash --to Food --amount 120.50 --date 2026-03-01`. Each exits `0`.
- **Turn sync on for device A.** Run `printf '%s\n' 'marble quilt fennel orbit sawdust' | verify-traj.sh run --run "$RUN_A" --name sync-init -- sync init --relay "$ORIGIN" --json`. Exit `0`; JSON has `seeded:true`, `keyStore:"file"`, a non-null `recoveryKey`, and a `spaceId` that is the one device B must join.
- **Initialise device B.** Run `verify-traj.sh run --run "$RUN_B" --name init -- init --json`. Exit `0`; `created` is `true`. Add nothing else: join refuses a ledger with rows beyond the personal entity.
- **Join device B.** Run `printf '%s\n' 'marble quilt fennel orbit sawdust' | verify-traj.sh run --run "$RUN_B" --name sync-join -- sync join --relay "$ORIGIN" --json`. Exit `0`; JSON `spaceId` equals device A's, `pulled` is greater than `0`, and `review` is `[]`.
- **Edit on device A and push.** Run `verify-traj.sh run --run "$RUN_A" --name tx-second -- tx add --from Cash --to Food --amount 45.00 --date 2026-03-02`, then `verify-traj.sh run --run "$RUN_A" --name sync-push -- sync push`. Both exit `0`.
- **Pull on device B and read the edit back.** Run `verify-traj.sh run --run "$RUN_B" --name sync-pull -- sync pull`, exit `0`, then `verify-traj.sh run --run "$RUN_B" --name tx-list -- tx list --json`. Exit `0`; `transactions` has an entry with `date:"2026-03-02"`. This read is the proof: the pull's own reply is not enough.
- **Read the space on both devices.** Run `verify-traj.sh run --run "$RUN_A" --name status-a -- sync status --json` and the same for `RUN_B`. Each exits `0`; `setUp` is `true` and `spaceId` is the same on both.
- **Export both ledgers.** Run `verify-traj.sh run --run "$RUN_A" --name export-a -- export --out "$RUN_A/evidence/export-a"` and `verify-traj.sh run --run "$RUN_B" --name export-b -- export --out "$RUN_B/evidence/export-b"`. Each exits `0` and writes `traj.jsonl` into its directory.
- **Compare the exports (end state).** Run `cmp "$RUN_A/evidence/export-a/traj.jsonl" "$RUN_B/evidence/export-b/traj.jsonl"; echo "cmp exit=$?"`. The end state is `cmp exit=0`. Also `wc -c` on both files gives the same, non-zero size.
- **Clean up.** Run `verify-traj.sh cleanup --run "$RUN_A"` and `verify-traj.sh cleanup --run "$RUN_B"`; each removes only its `home/`. Then `kill "$RELAY_PID"` and `rm -rf "$RELAY_DATA"`: the relay and the directory this run made. `evidence/` in both runs still lists its transcripts, and `export-a/traj.jsonl` survives.

## Gotchas

- `sync join` refuses a ledger that holds any row beyond the personal entity (`sync_join_needs_empty_ledger`). Device B runs `init` and adds nothing before `join`.
- The relay in `none` mode serves one account: a second `sync init` on the same relay is refused with `sync_already_set_up_elsewhere`. Start a fresh relay, with a new `RELAY_DATA`, for each journey.
- The sync password comes only from standard input. A transcript records argv, so a password typed as an argument would sit in evidence.
- The origin is loopback `http` with the port the relay printed. An `http` origin without a port is refused as `sync_bad_relay_url`.
- The relay's line ends in `(mode none)`. Pass only the URL before the first space as `--relay`: with the suffix kept, `sync init` and `sync join` refuse the value as `sync_bad_relay_url` and every later sync step reports `sync_not_set_up`.
- `export` prints the directory it wrote, which differs per device. Compare the `traj.jsonl` files with `cmp`, never the stdout.
- A sync edit is not visible on the other device until its `sync pull`. Before the pull, `tx list` on device B does not show the `2026-03-02` transaction.
- `sync status` reads the keys file and sends nothing, so it does not prove the relay holds an edit. The pull on B and the `tx list` after it do.
- `sync init` prints the recovery key into its transcript. The key belongs to a fictional scratch account; it leaves with the evidence directory.
