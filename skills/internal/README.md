# Trajectonomics Internal Skills

Internal AI coding agent skills for the Trajectonomics ecosystem, managed via [skills.sh](https://skills.sh/) (`npx skills`).

## Available Skills

- **`pick-the-issue`**: Discovers open GitHub issues in the current repository only, filters out blocked issues and issues actively handled by existing T3 Code sessions, provides an executive summary, and routes the work through Matt Pocock's skills framework (`ask-matt`) to advise on the exact commands and workflow.

- **`human-go`, `human-decline`, `human-postpone`, `human-help`**: The owner's words for Factory Ideas. The owner invokes them (`/human-go <repo>#<n>`) and the agent applies the labels. The rules live in `docs/next-steps-runbook.md` of `trajectonomics/factory`; the skills read them from there.

- **`visual-first`**: The passes that apply the monorepo's [`DESIGN_PRINCIPLES.md`](../../DESIGN_PRINCIPLES.md) to a real screen: critique, distill, visualize, clarify and onboard, each with a completion test. Model-invoked when an agent builds, simplifies or reviews a screen, a chart, a landing page or a doc page. Its ideas were studied from [`pbakaus/impeccable`](https://github.com/pbakaus/impeccable) (Apache-2.0, copyright 2025 Paul Bakaus), and the passes are written in our own words: no file or passage of it is copied, and its launcher binary is not used.

- **`introduce-new-sub`**: The ritual for adding a new sub (coding-agent harness + model) to the org: wire the provider into T3 Code on every linked machine, smoke-test it per environment, and record the harness in `fromsukong/infra`'s `AGENTS.md`. Owner-invoked: `/introduce-new-sub <harness> <model> [provider-instance-id]`. Distilled from the Grok Build and Mistral Large 4 introductions.

- **`verify-traj`**: Drives the worktree's own `traj` CLI build the way a user does — launch, doctor, drive a mapped feature, capture evidence, clean up — with a scratch `TRAJ_HOME` and `DO_NOT_TRACK=1`. Use it to prove a CLI change or reproduce a bug report. Generated from pstack's [`create-verification-skill`](../../.agents/skills/create-verification-skill/SKILL.md) and kept honest by `maintain-verification-skill`.

## Curated Engineering Profile

Factory repositories install a pinned set of upstream engineering skills (grilling, grill-with-docs, domain-modeling, to-spec, to-tickets, implement, implement-spec, tdd, code-review, pr, triage, diagnosing-bugs, retro) from [`mattpocock/skills`](https://github.com/mattpocock/skills), plus Cloudflare skills (cloudflare, cf-cli, wrangler, workers-best-practices, workers-development, cloudflare-email-service, durable-objects, cloudflare-one) from [`cloudflare/skills`](https://github.com/cloudflare/skills), with one command, run from the repository that should receive the profile:

```bash
node <path-to-trajectonomics-checkout>/skills/internal/scripts/install-profile.mjs
```

The installer reads the profile from your checkout, so update it to the latest `main` first (`git switch main && git pull`). The old `npx -y --package=github:trajectonomics/internal-skills#main install-skills-profile` command no longer works: `trajectonomics/internal-skills` is archived and will never receive this fix.

Factory repositories intentionally track this profile on `main`: the upstream skill pins are fixed, but the profile contents are not. Editing `profiles/factory.json` on `main` changes every repository that re-runs the installer from an up-to-date checkout.

The installer requires `npx` and network access at install time.

The checked profile is [`profiles/factory.json`](profiles/factory.json). It pins `mattpocock/skills` to release `v1.3.2` at commit `d1478fcb140db0b93c0c8df17bcfd311844749d0` and `cloudflare/skills` to commit `6eb6c781aa9b6438e0c7307bd102788a75fe1a6d` (upstream `main` on 2026-11-06; upstream has no tags, so its `version` label is `main@2026-11-06`). The profile copies no `cloudflare/skills` content into this repository, so no Apache-2.0 NOTICE is needed here. The MIT skills that are vendored under `.agents/skills/` are credited in [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md). See [`docs/skill-profile.md`](docs/skill-profile.md) for the profile format, the CLI tests behind this design, and how to change a pin.

The Cloudflare skills are reference guidance only: they grant no authority, each repository's own rules still hold (for example, live Cloudflare or Wrangler changes in `infra` need the owner's per-task opt-in, and Factory Runs never touch a cloud platform), and the upstream plugin's Cloudflare MCP server is not installed. One known trade-off: the `cloudflare` router skill names upstream skills this profile does not install; fall back to the Cloudflare documentation when it points at one.

[`scripts/reproduce-cli-findings.sh`](scripts/reproduce-cli-findings.sh) reproduces the profile's upstream pins; it needs `npx` and network access.

## Org-Specific Skills

Install this repository's own skills separately:

```bash
# Every skill in this repository — for a Factory repository
npx skills add trajectonomics/internal-skills -y
```

Omit `-y` to review the plan first. The command above installs **every** skill in this repository, `pick-the-issue` and the Factory-only `human-*` skills included, which is what the organisation wants in a Factory repository and what someone outside it does not: `traj` is a customer's operating Skill, and it publishes from [`skills/customer`](https://github.com/trajectonomics/trajectonomics/tree/main/skills/customer) in `trajectonomics/trajectonomics`.
