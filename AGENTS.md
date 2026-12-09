# AGENTS.md

Instructions for AI coding agents in `trajectonomics/trajectonomics`, the monorepo. This file holds the rules, skills and conventions shared by every package. Each package's own `AGENTS.md` holds only what is specific to that package, and an agent working in a package reads this file first.

## Repository map

- [`apps/site`](apps/site/AGENTS.md): the Site at trajectonomics.com (Worker `site`, static HTML), which hosts the organisation home at `/` and every product's landing page (OpenRetire at `/openretire/`, OpenJot at `/openjot/`), and the platform page at `/platform/` (what each app sends, and how to self-host).
- [`apps/docs`](apps/docs/AGENTS.md): the docs portal at trajectonomics.com/docs (Worker `docs`, `@trajectonomics/docs`).
- [`apps/blog`](apps/blog/AGENTS.md): the blog at trajectonomics.com/blog (Worker `blog`, static Astro).
- [`apps/data`](apps/data/AGENTS.md): the data site at trajectonomics.com/data (Worker `data`, D1 `traj-data`, the usage collector in `apps/data/collector`).
- [`apps/auth`](apps/auth/AGENTS.md): the account platform at platform.trajectonomics.com (Worker `auth`, D1 `traj-auth`, Better Auth with Google, GitHub, passkeys, device authorization and Ed25519 JWTs).
- [`apps/intake`](apps/intake/AGENTS.md): the intake Worker at intake.trajectonomics.com (Worker `intake`, D1 `traj-intake`, R2 `traj-intake`): masked slip donations from OpenJot and feedback from OpenJot, `traj` and the desktop app, kept 180 days at most. Deployed from `main` by the deploy workflow (#1195).
- [`apps/relay`](apps/relay/AGENTS.md): the sync relay: a pure protocol core over a storage port, the self-hosted Bun + SQLite server and Docker image, and the hosted Worker with Durable Objects at sync.trajectonomics.com, deployed from `main` by the deploy workflow (#956).
- [`apps/mcp`](apps/mcp/AGENTS.md): the OpenJot MCP server (`@trajectonomics/mcp`, #957): a remote read-only MCP server that joins a synced space as a reader and answers chat apps from the decrypted records; hosted Worker at mcp.trajectonomics.com (not yet deployed) and a self-hosted Bun server, both reading any platform-mode relay. The `none` relay mode cannot admit it (ADR 0001).
- [`apps/web`](apps/web/AGENTS.md): the Dashboard, a read-only static web app in Svelte 5 that renders a Snapshot of `traj --json` results on `127.0.0.1` (`@trajectonomics/web`, never published; its hosted Demo build is served as static pages by the Site).
- [`apps/desktop`](apps/desktop/AGENTS.md): the desktop app, a Tauri 2 window over `traj dashboard` (Linux first; trajectonomics#67).
- [`apps/openjot`](apps/openjot/AGENTS.md): OpenJot (formerly MooJot), the Android app: Tauri 2, a SvelteKit 2 frontend, Rust for the engine and Kotlin for the Android-native parts.
- [`apps/cli`](apps/cli/AGENTS.md): `@trajectonomics/cli`, the `openretire` command line (`traj` stays as its permanent alias, cli ADR 0092).
- `packages/core`: `@trajectonomics/core`, the engine bundle the CLI builds on (private, not published). It bundles the four packages below as subpath exports (`/money`, `/ledger`, `/tax`, `/sim`).
  - [`packages/core/money`](packages/core/money/AGENTS.md), [`packages/core/ledger`](packages/core/ledger/AGENTS.md), [`packages/core/tax`](packages/core/tax/AGENTS.md), [`packages/core/sim`](packages/core/sim/AGENTS.md): private workspace packages.
- [`packages/brand`](packages/brand/AGENTS.md): `@trajectonomics/brand`, the white-label brand folders, themes and assets. Not published. It also holds the one header frame every static site draws (`header.css` and `decorativeMark` from `./mark`), so the logo never moves between the Site, the blog, the data site and the docs; `tooling/guards/header-frame.test.ts` fails an app that keeps its own copy.
- [`packages/site-header`](packages/site-header/AGENTS.md): `@trajectonomics/site-header`, the one Astro header and Language menu the Site, the blog and the data site render (raw `.astro`, no build step). Not published.
- [`packages/language`](packages/language/AGENTS.md): `@trajectonomics/language`, the one pure Language rule the static sites share: the stored choice, the browser language, the country and the Default Language. Not published.
- [`packages/sync-e2e`](packages/sync-e2e/AGENTS.md): `@trajectonomics/sync-e2e`, the sync end-to-end journeys: a real self-hosted relay, headless `sync-phone` phones behind recording proxies, a sink for any traffic that must not leave, and a privacy search after every journey. Test-only. Not published.
- [`skills/customer`](skills/customer/AGENTS.md): the first-party customer skills that the product publishes (`@trajectonomics/skills`).
- [`skills/internal`](skills/internal/AGENTS.md): the internal skills. Their source lives here, and `.agents/skills/` links to it.
- [`org/goals`](org/goals/AGENTS.md): the organisation's goals (`GOALS.md`).
- `tooling/`: shared Biome and TypeScript config (`tooling/config`) and the migration scripts (`tooling/migrate`).

## Rules

1. Never commit to `main`. Branch (`feat/*`, `fix/*`, `docs/*`) and open a PR. PR titles are conventional commits (`feat:`, `fix:`, `feat!:` ...). A scope is optional, and when present it is one from the closed list in [`.github/workflows/pr-title.yml`](.github/workflows/pr-title.yml): a package without its own scope uses the nearest one (`skills` for `skills/internal`, `ci` for `tooling/guards`). Branch with `git switch --no-track -c <branch> origin/main` and push with `git push -u origin HEAD:<branch>`: a branch that tracks `origin/main` pushes to `main` on a bare `git push` when `push.default=upstream`.
2. Never commit secrets or `.env` files. Publishing tokens (`NPM_TOKEN`) live in repo secrets only; Cloudflare credentials live in Cloudflare (Workers Builds), never in this repository.
3. Bun only: `bun install`, `bun test`, `bun run <script>`. Do not add npm/pnpm/yarn lockfiles.
4. Package design: keep core packages pure and deterministic wherever applicable (data in, data out, no I/O, no clock, no unseeded randomness). Keep boundaries closed-world with explicit contracts.
5. Done means `bun run check` passes at the root (Turborepo) and the change is proved on the real artifact (rule 14). `check` depends on the package's own `build` in turbo, so each package's `dist/` has one writer per run. A package's `check` script still builds, through `tooling/scripts/build-unless-turbo.ts`: a no-op under turbo (which sets `TURBO_HASH`), a `bun run build` when `bun run check` runs inside the package, so a direct run never reads a stale `dist/`. `apps/docs`, `apps/blog` and `apps/site` opt out of the turbo dependency: their `check` builds and scans the built site, and nothing depends on them (`turbo run build check` would still run their build twice). For one package, `bunx turbo run check --filter=<package>`. `bun run format` fixes formatting and import order. Run Biome through the package's `lint` or `format` script, or as `bunx @biomejs/biome@<the pinned version>`: a bare `bunx biome` installs an unrelated npm package named `biome`, which reports no findings, and on 2026-12-04 a delegate's clean run that way let #1222 fail CI on formatting. Do not loosen the shared config in `tooling/config`, a package's `biome.json`, or its `tsconfig` to make an error go away. A test that reads another package's files lists them in its package's `turbo.json` `inputs` (`$TURBO_ROOT$/<path>/**`, as `apps/openjot` and `skills/customer` do): otherwise turbo replays a cached pass after those files change. On 2026-12-09 `skills/customer`'s pose test kept passing from the cache after #1476 deleted a Site pose it read, until a cache miss turned `main` red and the merge queue dropped every pull request (#1589).
6. Never edit `version` in a `package.json` by hand and never run `npm publish` locally. Release versions are set by the release process.
7. Model & Pi (`pi.dev`) rules:
   - Never use `gemini-3.8-flash` anywhere; use `gemini-4-hydrogen` instead for Antigravity tasks and reviews (and `gemini-4-argon` where configured).
   - When running the Pi coding agent (`pi.dev`), strictly use **DeepSeek 4.1 Flash** only (e.g., `deepseek/deepseek-v4.1-flash`, `deepseek/deepseek-v4.1-flash-fast`), whether routed via Command Code GOAT (`command-code`) or OpenCode Go (`opencode`). Do not switch to or run any other models (Claude, GPT, Gemini, etc.) in Pi sessions for this repository. This rule is mechanically enforced via `.pi/settings.json`.
8. Temporary files and scratch clones: `/tmp` is a shared, nearly full tmpfs. Never use fixed `/tmp` filenames (use `mktemp`, or `--body-file -` for `gh` bodies), and never install `node_modules` or clone scratch repositories under `/tmp`. Verification clones go under `~/.cache/<slug>`. Remove only the directory your own `mktemp -d` returned (`d=$(mktemp -d -p ~/.cache)`, then `rm -rf "$d"`), never an inherited `$TMPDIR` you did not create and never a glob such as `~/.cache/tmp.*`: other sessions' directories match it and vanish mid-run. A test makes its temporary directory through the package's helper (`makeTempDir` in `apps/cli`, `makeScratch` in `apps/web`) or removes it itself, and `tooling/guards` fails on a `mkdtemp` call with no removal in the same file, ignoring one that appears only in a line comment and exempting the files named in its short allow-list, each with the helper that removes their directory.
9. Resource limits: run turbo with `--concurrency=2`, and wrap heavy builds in a memory cap, for example `systemd-run --user --scope -q -p MemoryMax=6G <command>`. When several agents share a machine, each runs lint, typecheck and the tests its change touches, and leaves the full `bun run check` to CI: on 2026-11-28 five worktrees each running `apps/web`'s full check held one machine at load 60 for an hour, and every check timed out.
10. UI frameworks: an app with a client-side interface is written in Svelte 5 (`apps/web`). React is allowed only in `apps/docs`, and there only because Fumadocs needs it; do not add React to another package. `apps/site` ships static HTML with no UI framework.
11. One host: every static site is served under `trajectonomics.com` (owner, 2026-11-27). A product's landing page is built in `apps/site`; the docs, the blog and the data site keep their own Workers and are mounted at `/docs`, `/blog` and `/data` by zone routes, with no router Worker. Only a single-page app gets a subdomain of its own. A retired subdomain stays attached to redirect to its new path, and keeps answering, without a redirect, any endpoint that clients already shipped still call (the data site's `/api/*` and `/ingest`, OpenJot's `/ingest`), because a redirect would turn their POST into a GET.
12. Visual first: when you build, change or review anything a person looks at (a screen, a chart, a landing page, a doc page or a pull request), read [`DESIGN_PRINCIPLES.md`](DESIGN_PRINCIPLES.md) first. Show the answer as a picture, and use words only where a picture cannot carry it.
13. The repository is AGPL-3.0-only. A new package ships the root `LICENSE` text and `"license": "AGPL-3.0-only"`. Vendored third-party code keeps its own licence and is listed in `THIRD_PARTY_NOTICES.md`.
14. Prove it works (owner, 2026-11-29, from pstack's [`principle-prove-it-works`](.agents/skills/principle-prove-it-works/SKILL.md)). `bun run check` is necessary, not sufficient. Before calling a change done, check the real artifact it produces, never a proxy (a passing typecheck, a self-report, a file's mtime, "it compiles"). Match the check to the change:
   - a CLI change runs the built `traj` through [`verify-traj`](skills/internal/skills/verify-traj/SKILL.md), with a scratch `TRAJ_HOME` and `DO_NOT_TRACK=1`;
   - a Dashboard or site change walks the changed flow in the running page at 360px and 1280px (`apps/web`'s browser checks, or a site's built pages);
   - an importer, parser or migration replays a saved input;
   - a ledger write reads the written value back (`traj balance`, the trial balance);
   - a number you report (a tax figure, a projection, a speed-up) names what produced it and rules out what else it could be measuring.
   The evidence goes in the pull request's `## Verification` section: the exact commands and their trimmed output, or the path of a screenshot or transcript. A check that could not run is reported as `inconclusive` with the reason, never as a pass; a docs-only change says `no behaviour changed`. When a check fails, suspect how you observed it before the system. The independent reviewer reruns at least one evidence command rather than trusting the transcript. A new surface that no verification skill drives gets one from [`create-verification-skill`](.agents/skills/create-verification-skill/SKILL.md), written to `skills/internal/skills/verify-<app>/` with the three symlinks (not to `.cursor/skills/`), and [`maintain-verification-skill`](.agents/skills/maintain-verification-skill/SKILL.md) keeps its feature map honest; every map entry ends in an observable end state, and a journey that fails stays failed with its reason in `Gotchas`.

## Organisation goals

The organisation's goals are in [`org/goals/GOALS.md`](org/goals/GOALS.md). Read them before proposing a new direction. Only the owner edits that file; never edit it.

Product, growth and roadmap research lives in `research/` in the private `trajectonomics/marketing` repository, which replaced the retired `trajectonomics/growth`. Research that names a competitor stays there, never in this public repository.

## Owner

Saving the owner's attention is part of the job, so finish a task instead of asking about it.

- Finish end-to-end: commit, push, open the PR, get an independent review, `gh pr merge --auto` when the work is green or the owner said to proceed, then do the follow-up steps the change implies. Do not stop for small permission questions, and do not end with a `## Not done yet` list.
- When unsure, consult subagents on other models (`claude-sonnet-5-5`, `gemini-4-hydrogen`, `gemini-4-argon`, and `claude-haiku-5-5`) instead of asking the owner. The model rules above still decide which one a session may itself run.
- `main` has a merge queue (ruleset "main: merge queue", owner, 2026-11-28). `gh pr merge --auto` adds a green, reviewed pull request to the queue; then confirm it merged, or fix it and queue it again if the queue drops it (a failed group or a timeout). A drop for `invalid_merge_commit` while GitHub still shows the pull request as mergeable needs no fix: run `gh pr merge --auto` again (on 2026-12-05 #1268, #1272 and #1274 each merged on the second try). The queue runs the required checks (`Check`, `Conventional title`) on the pull request merged onto `main` and the entries ahead of it, then squash-merges, so several pull requests can merge in a row. Do not merge `main` into a branch only to re-run CI; merge it to resolve a conflict or to test against a change that has already landed. The rule the queue enforces is that CI must run against the current `main`: on 2026-11-23 #249 and #257 each passed alone and together broke `packages/core/sim`'s check on `main`. GitHub refuses a push to the branch of a pull request that is in the queue (`protected branch hook declined`): dequeue it first (the GraphQL `dequeuePullRequest` mutation), push, then `gh pr merge --auto` again.
- A stack of pull requests (each branch built on the one before) conflicts in the queue once the one below it is squash-merged: the squash commit hides the shared history, so git sees both sides change the same lines. Queue only the bottom one; when it has merged, merge `main` into the next and queue that. When `main` has gained only the stack's own pull requests since the branch left it (`git log $(git merge-base <branch> origin/main)..origin/main`), the right merge result is the branch's own tree: during the merge, run `git read-tree -u --reset HEAD` (HEAD is still the branch's tip), then commit. Check it: `git diff origin/main HEAD` must equal `git diff <tip of the branch below> ORIG_HEAD`. Do not resolve the conflicts with `--ours` and keep what merged cleanly. On 2026-11-29 that would have brought back 88 lines that #1025 had rewritten, because #1023's squash had added them to `main`.
- Any `traj` an agent runs for a test, validation or eval sets `DO_NOT_TRACK=1`, so it never counts as a person using `traj` in the usage telemetry that goal G1 is measured by.
- Any `traj` an agent runs by hand sets `TRAJ_HOME` to a scratch directory it made first and checked is non-empty. An unset or empty `TRAJ_HOME` falls back to the owner's real ledger in `~/.traj`. On 2026-11-23 a development build run that way migrated that ledger to a schema no released `traj` reads, and it had to be restored from its pre-migration copy.
- Verify before calling something blocked: read live GitHub state (`gh issue view`, `gh pr view`) and the real CLI/API schema first.
- Keep replies short and lead with what only the owner must do; add detail when asked.
- Record every durable lesson here, in the package's `AGENTS.md` or in `docs/`, never only in agent memory.
- Settle your own T3 thread (`t3_thread_organize`, `action: "settle"`) when the work is done and nothing waits on the owner.

## Subagents

Delegate by default: this section is the owner's standing request to use subagents, so spawn them without being asked again. The lead session plans, briefs, reviews the diffs and merges, and subagents on cheap models do the legwork (reading, searching, editing, running checks). Do a step yourself only when briefing it costs more than doing it, such as a one-line edit or a single command. Brief each one with the files, the exact change and its completion criterion, because a subagent starts without your context. A Pi session keeps rule 7's DeepSeek-only models, and a package whose `AGENTS.md` names its own work model (such as `apps/site`) keeps it inside that package; this ladder is the default everywhere else.

Pick the cheapest model that can finish the brief:

1. `claude-haiku-5-5` for a Claude subagent (the `Agent` tool, `model: haiku`).
2. `anthropic/claude-haiku-5-5` at variant `high` for a task on OpenCode (`delegate_task`, or `t3_thread_launch` with the `opencode` provider on a linked machine). See "Haiku on OpenCode implements" below.
3. A model from the Owner section's list (`claude-sonnet-5-5`, `gemini-4-hydrogen`, `gemini-4-argon`) only when a cheap one failed the brief, or for design and the independent review. The reviewer is a different model from the author.

Every brief states its finish condition as checks the delegate can run (rule 14), and the delegate's reply carries each check's command and output, or `inconclusive` with the reason. A confident reply without evidence is sent back.

A brief to DeepSeek, by any route, carries this repository's code and docs only: never a secret, a token or a person's financial data.

A reviewer reads the pull request without touching anyone else's checkout: `gh pr diff`, or a scratch `git clone --shared` under `~/.cache` (rule 8). It never runs `git checkout` or `git switch` in a worktree it did not create. On 2026-11-28 a reviewer of #945 ran a checkout in the lead session's worktree. A `delegate_task` worktree starts from the lead's HEAD, so the next delegate would have built on the wrong base.

A Claude `Agent` with `isolation: "worktree"` does not start from the lead's HEAD: it gets a worktree under the main checkout's `.claude/worktrees/`, based on `main`. A brief for stacked work names the base commit and has the delegate merge it first (`git merge --ff-only <sha>`, or a plain merge when `main` has moved), or gives it the absolute path of an existing worktree instead. On 2026-12-08 two #956 builders started from `main` rather than the PR below them, and only the brief's base check caught it.

A delegate on a linked machine (`delegate_task` with `target.environmentId`) cannot take `isolation: "worktree"`, which is refused there, and cannot push (prameubuntu's `origin` is an SSH URL, and ssh is denied to delegates). Its brief has it make its own worktree under `~/.cache`, fetching over HTTPS (`git fetch https://github.com/trajectonomics/trajectonomics.git <branch>`). The lead moves its commit by reading the child's thread (`t3_thread_read`, `view: "activity"`) where it printed `git show`, rebuilding the change in a local worktree, and checking that `git hash-object` gives the same blob id for each file on both machines. #1511 came over that way on 2026-12-08.

A delegate's completion notice is final only when it carries the brief's report: the commit, the diff stat and each check's output. A notice that says it is still waiting on a run ("the browser spec is running, I'll continue once it reports") means the delegate is still at work. Leave its worktree and processes alone until its final report arrives. On 2026-12-05 the lead took such a notice for the end of #1154's delegate. It killed the delegate's Playwright run and started its own in the same worktree, and the two runs collided on ports and on `test-results/`.

A Muse delegate (provider `muse`) cannot see a long command through. Its shell moves a command that outlasts the foreground wait (about five minutes) into the background, the turn ends, and the command dies with it, so the delegate's report never comes. On 2026-12-09 both builder rounds of #1549 lost their Durable Object suite that way, each nine journeys in. A Muse brief keeps every command short (one journey with `-t`, the unit tests, lint), and the lead runs the full suites itself while it validates. For a Muse delegate this overrides the paragraph above: its notice that a suite "is still running" means the suite is already gone. Check with `pgrep -af 'bun test|wrangler|workerd'`, then run the suite yourself under rule 9's memory cap.

### Haiku on OpenCode implements (from 2026-12-07, until the owner says otherwise)

On 2026-12-07 the owner moved OpenCode work from `opencode-go/deepseek-v4.1-flash` to `anthropic/claude-haiku-5-5` at variant `high`, because the OpenCode Go allowance was nearly used up. Do not send work to DeepSeek on OpenCode. Muse is not used.

- An implementation brief goes to `anthropic/claude-haiku-5-5` on OpenCode, the direct Claude provider and not `opencode-go/claude-haiku-5-5`. A brief it cannot finish goes to `claude-sonnet-5-5`.
- The independent review stays on Claude, on `claude-opus-5-5` when `claude-sonnet-5-5` wrote the diff.

## Token budget

Every model call re-reads the whole context, so spend grows with context size times calls. In the week to 2026-11-28, 40% of the Claude spend went on calls with more than 200k tokens of context. The DeepSeek delegates averaged 173k per call.

- One thread per issue or PR. When its PR is merged the thread settles, and the next issue starts a fresh thread: a fresh start loads about 50k tokens, while a long thread re-reads 300k or more on every call.
- Wait on a background task with `t3_background_wait`, on a delegate with its `next`, and on a PR with `watch_pull_request`. Each turn of a `sleep` loop re-reads the full context.
- Read output narrowly: `rg -l` before `rg`, `git diff --stat` before the diff, `| tail -40` on check output (but read a test run's `pass` and `fail` count lines, never only its last line: on 2026-12-06 a guard run piped through `| tail -1` hid its failures, and #1305 failed CI), `sed -n` ranges on long files. When a broad search sweeps many files, give it to an Explore or `claude-haiku-5-5` subagent and keep only its conclusion.
- Read only the screenshot that answers the question, cropped to the region you check (`ffmpeg -loglevel error -i in.png -vf crop=W:H:X:Y out.png`). Each image you read stays in context for the rest of the thread.
- Drive a browser flow with one script that prints only what you check, rather than one tool call per click.
- A delegate brief names the files in scope, so the delegate opens those instead of exploring the repository.

## Agent skills

### Adding or editing a skill

Read [`docs/agents/skills.md`](docs/agents/skills.md) first: where each skill comes from (external, internal, customer), which copy to edit, the symlinks, the lock, and the `skills` commands.

### Reviewing a diff

[`CODING_STANDARDS.md`](CODING_STANDARDS.md): the conventions `bun run check` cannot enforce. Read it when reviewing, not when implementing.

### Verifying a change

[`verify-traj`](skills/internal/skills/verify-traj/SKILL.md) drives the worktree's own `traj` build the way a user does: launch, doctor, drive, evidence, cleanup, with a feature map in its `features/`. Rule 14 says when to use it.

### Issue tracker

Issues for this monorepo live in GitHub Issues in `trajectonomics/trajectonomics`, via the `gh` CLI. See [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See [`docs/agents/triage-labels.md`](docs/agents/triage-labels.md).

### Domain docs

Each package keeps its own `GLOSSARY.md` and `docs/adr/` at its root, because each one has its own vocabulary. Read the ones for the package you work in. A decision that binds more than one package lives in the root [`docs/adr/`](docs/adr/), starting with [ADR 0001](docs/adr/0001-trajectonomics-is-the-platform.md): Trajectonomics is the platform, and every app works without it. See [`docs/agents/domain.md`](docs/agents/domain.md).

## Factory Runs

A Factory Run or Spec drafter (a thread titled `traj/trajectonomics/<repo>#<n>` or `triage/trajectonomics/<repo>#<n>`) takes its instructions from the Dispatcher runbook in `trajectonomics/factory`, never from this repository, where `docs/dispatcher-runbook.md` does not exist. Read it with `gh api repos/trajectonomics/factory/contents/docs/dispatcher-runbook.md -H "Accept: application/vnd.github.raw"`. If you cannot read it, stop and say so; do not build from the issue alone.
