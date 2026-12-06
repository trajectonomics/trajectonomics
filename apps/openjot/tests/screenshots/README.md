# Screenshot tests

Each scene in [`scenes.mjs`](scenes.mjs) is one screen of the app, drawn in headless Chrome at a
412×915 phone viewport and compared with the picture committed in [`baseline/`](baseline). A scene
fails when its picture changes, so a pull request shows every visual change it makes.

No dependencies beyond Chrome: it uses the same plumbing as `tests/e2e` (`tests/e2e/harness.mjs`).

## Commands

| Command | What it does |
|---|---|
| `pnpm test:screenshots` | Build, capture every scene, compare with the baselines |
| `pnpm test:screenshots home summary` | Only scenes whose name contains `home` or `summary` |
| `pnpm test:screenshots:update` | Rewrite the baselines that changed, remove ones with no scene |
| `pnpm test:screenshots:update record` | Same, only for matching scenes |

Add `--no-build` to reuse an existing `build/`. Set `CHROME_BIN` if Chrome is not on `PATH`.

## When a scene fails

`tests/screenshots/output/report.html` shows expected, actual and diff side by side (different
pixels are magenta). The folder is not committed.

- The change is a bug: fix it and run again.
- The change is intended: run `pnpm test:screenshots:update`, look at the new pictures, and commit
  them with the change (or take them from CI, see below).

## Adding a scene

Add an entry to `scenes.mjs` (the comment at the top lists the fields and the `page` helpers), run
`pnpm test:screenshots:update <name>`, open the new PNG to check it shows what you meant, and
commit it.

## The debts data set

`fixture: { data: "debts" }` adds five rows to the fixed month, three people and their debts to
the same fake backend (ADR 0013, ADR 0015): Ann and Ben each owe half of a Team Dinner, Office pays
a taxi back, and Ann's ฿450 is that lunch's payback. In Cash, Ben lends ฿1,000 on 12 March and ฿400
comes back on the 15th, so Ben owes you ฿450 while you owe Ben ฿600. Ann also has a phone number
(081-234-5678), the note "Lunch buddy from work" and a photo, and Ben's dinner debt carries a photo
of the bill; the photos are synthetic SVGs drawn by the fixture, because the Android bridge is part
of this data set. It is the data the Debts, payback, repayment, person-page, photo and
wallet-reconcile scenes draw.

## How the pictures stay the same

[`fixture.mjs`](fixture.mjs) runs in the page before the app. It fakes the Tauri backend with
fixed, made-up data, pins the clock to 18 March 2026 in Bangkok, sets the saved theme, hand and
onboarding state, and turns off animations and transitions. The runner then stills animated
images (the mascot) on their first frame, waits for fonts, and keeps capturing until two captures
in a row are identical.

A scene also fails if the app calls a backend command the fixture does not know, throws, or logs
an error. When you add a backend command that runs on one of these screens, add it to `handlers`
in `fixture.mjs`.

## CI makes the baselines

Text rendering depends on the Chrome version, the operating system and the installed fallback
fonts, so a baseline only holds on the setup that made it. The `Screenshots` job in
`.github/workflows/openjot.yml` is that setup: it runs on every pull request that touches the app, and the committed
baselines are the ones its runner draws. `baseline/meta.json` records what made them.

When the job fails it uploads two artifacts:

- `screenshot-diff`: `report.html` with expected, actual and diff for each failed scene.
- `screenshot-baselines`: the whole `baseline/` folder as the runner draws it now.

If the change is intended, replace the folder with the second artifact and commit:

```sh
rm -r tests/screenshots/baseline
run=$(gh run list --workflow openjot.yml --branch <branch> --limit 1 --json databaseId -q '.[0].databaseId')
gh run download "$run" -n screenshot-baselines -D tests/screenshots/baseline
```

A local run is still the fast way to see what a change does. If your machine renders text
differently from the runner, scenes fail locally without a real change; the failing run says so
when `meta.json` does not match your setup. In that case do not commit locally made baselines,
take them from the artifact.

### Several pull requests at once

On 2026-12-06 six OpenJot pull requests (#1306 to #1315) went through the merge queue in one
afternoon. These are the lessons from that:

- The `Screenshots` job is not a required check, so the merge queue will merge a pull request
  whose baselines are stale. Run `gh pr merge --auto` only once the job has passed on the
  pull request's latest commit.
- The artifact is drawn from the pull request merged with `main` as it was when the run started.
  It holds `main`'s baselines from that moment too, so `git status` after the download may show
  scenes your branch never touched. They match `main`, and merging `main` makes them disappear.
- When two open pull requests change the same scene, the one that merges second must redraw
  that scene after the first lands. Examples: a guide sheet drawn over a screen another pull request
  restyles, or a new scene that ends on Home. Merge `main`, and if a baseline PNG conflicts, keep
  `main`'s copy (`git checkout --theirs <file>`). Push, then copy only that scene's PNG out of the
  next run's artifact. Do not replace the whole folder, which would bring back the stale copy.
- A scene whose picture depends on timing can differ by about a thousand pixels from one run to
  the next. An example is where a double tap leaves a sheet's offset and scroll. End such a scene
  on a plain state before the shot: `wallet-pocket-save-twice` closes and reopens the sheet.

What differs today is only the text the bundled Noto Sans Thai has no glyph for, which falls back
to a system font: the `↑` `↓` arrows on Home and Summary, the `▲` `▼` on Compare, and the
monospace amount in the record sheet. Scenes without those came out identical on the runner and
on a developer machine.
