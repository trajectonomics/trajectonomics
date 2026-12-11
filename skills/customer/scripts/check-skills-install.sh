#!/usr/bin/env bash
# Proves the published set. Every Skill the Skill Manifest lists is installed by explicit `--skill`
# from one 40-character commit, in manifest order, on skills@1.9.0, which records the commit; and the
# check fails on a Skill outside the manifest, on a Skill Pin that disagrees (source, commit or hash
# recomputed from the installed files), on a stray `agent/` skills tree, and on a published Skill
# installed from another source. It also installs the onboarding Skill globally into a scratch HOME
# and fails when the global lock's entry for it carries no commit (for a repository source) or no
# skillFolderHash, which is the pin traj-onboarding reads for a person.
#
# The Skills install from the `skills/customer` folder of the monorepo, the one source every install
# command names, so a pinned run installs `trajectonomics/trajectonomics/skills/customer#<commit>`.
#
#   bash scripts/check-skills-install.sh trajectonomics/trajectonomics@<40-character commit>
#   bash scripts/check-skills-install.sh /path/to/skills/customer # a local source, which pins no commit
#
# It needs the network and the skills CLI, so it stays out of `bun run check`; run it before opening a
# pull request that touches skills/, the manifest or the README's first screen.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE_ARG="${1:-trajectonomics/trajectonomics}"
# The folder of the monorepo the customer Skills publish from, which every install command names.
SKILLS_FOLDER="skills/customer"
SKILLS_CLI="skills@1.9.0"
AGENTS=(claude-code codex)
ONBOARDING_SKILL="traj-onboarding"
SKILL_VERSION="0.1.0"
# The oldest release whose command surface the operating Skill assumes, read from the manifest and
# never authored here; the tests pin the two together and the frontmatter copy is generated too.
FLOOR_PREFIX='The CLI version floor is '
# What the installed operating Skill must say it is: the scoped command line package, and the rule that
# its command surface comes from the tool rather than from the Skill's own prose.
OPERATING_SKILL_MARKERS=("@trajectonomics/cli" "traj schema --json")
CACHE_ROOT="${XDG_CACHE_HOME:-$HOME/.cache}"

mkdir -p "$CACHE_ROOT"
SCRATCH="$(mktemp -d "$CACHE_ROOT/skills-install.XXXXXX")"
trap 'rm -rf "$SCRATCH"' EXIT

fail() {
	echo "FAIL: $*" >&2
	exit 1
}

# A download that hangs must not hold a Factory Claim open, so a missing bound is a failure rather
# than a warning. `timeout` is GNU/coreutils; macOS only has it through `gtimeout`.
bounded() {
	local limit_seconds="$1"
	shift
	if command -v timeout >/dev/null 2>&1; then
		timeout "$limit_seconds" "$@"
	elif command -v gtimeout >/dev/null 2>&1; then
		gtimeout "$limit_seconds" "$@"
	else
		fail "no timeout(1) or gtimeout(1) on PATH, and this check never runs unbounded (macOS: brew install coreutils)"
	fi
}

# The source the check installs from, the commit it pins, and the manifest it compares against. A
# repository source is pinned by an explicit commit and its manifest is read at that commit, so a
# source cannot publish a Skill set this checkout's manifest happens to match. A local checkout
# records no commit in the lock, because skills@1.9.0 pins only a repository source.
resolve_source() {
	if [ -d "$1" ]; then
		SOURCE="$(cd "$1" && pwd -P)"
		INSTALLED="$(git -C "$SOURCE" rev-parse HEAD 2>/dev/null)" ||
			fail "$SOURCE is not a git checkout, so there is no commit to install from"
		INSTALL_SOURCE="$SOURCE"
		LOCK_COMMIT="-"
		MANIFEST_FILE="$SOURCE/skills.manifest.json"
		return
	fi
	case "$1" in
	*@*) ;;
	*) fail "name the commit to install: <owner>/<repo>@<40-character commit>, or the path of a skills/customer checkout" ;;
	esac
	SOURCE="${1%@*}"
	REF="${1##*@}"
	printf '%s' "$REF" | grep -Eq '^[0-9a-f]{40}$' ||
		fail "a commit is 40 lowercase hex characters, not '$REF' (a branch or a tag is not a pin)"
	bounded 60 gh api "repos/$SOURCE/commits/$REF" --jq .sha >"$SCRATCH/commit.log" 2>&1 ||
		{ cat "$SCRATCH/commit.log" >&2; fail "$SOURCE has no readable commit $REF"; }
	[ "$(cat "$SCRATCH/commit.log")" = "$REF" ] ||
		fail "$SOURCE does not resolve $REF to that commit"
	INSTALLED="$REF"
	INSTALL_SOURCE="$SOURCE/$SKILLS_FOLDER#$REF"
	LOCK_COMMIT="$REF"
	bounded 60 gh api "repos/$SOURCE/contents/$SKILLS_FOLDER/skills.manifest.json?ref=$REF" \
		-H "Accept: application/vnd.github.raw" >"$SCRATCH/manifest.json" 2>"$SCRATCH/manifest.err" ||
		{ cat "$SCRATCH/manifest.err" >&2; fail "$SOURCE states no skills.manifest.json at $REF"; }
	MANIFEST_FILE="$SCRATCH/manifest.json"
}

echo "Installing from $SOURCE_ARG..."
resolve_source "$SOURCE_ARG"
ROWS="$(cd "$REPO_ROOT" && bun scripts/skills-manifest-cli.ts "$MANIFEST_FILE")" ||
	fail "the manifest at $MANIFEST_FILE does not parse"
[ -n "$ROWS" ] || fail "the manifest at $MANIFEST_FILE lists no Skill"
NAMES="$(printf '%s\n' "$ROWS" | cut -f1)"
ROW_COUNT="$(printf '%s\n' "$NAMES" | wc -l | tr -d ' ')"
FLOOR="$(cd "$REPO_ROOT" && bun scripts/skills-manifest-cli.ts "$MANIFEST_FILE" --floor)"
printf '%s\n' "$NAMES" | grep -qx "$ONBOARDING_SKILL" ||
	fail "the manifest does not list $ONBOARDING_SKILL, which the README command installs"
echo "Manifest: $MANIFEST_FILE"
echo "Commit:   $INSTALLED"
echo "Skills:   $(printf '%s ' $NAMES)"
echo "Floor:    $FLOOR"

echo "Listing the Skills $INSTALL_SOURCE publishes with $SKILLS_CLI..."
if ! bounded 600 npx -y "$SKILLS_CLI" add "$INSTALL_SOURCE" --list >"$SCRATCH/list.log" 2>&1; then
	cat "$SCRATCH/list.log" >&2
	fail "skills add --list exited non-zero"
fi
found_count="$(sed -n 's/.*Found \([0-9][0-9]*\) skills\{0,1\}.*/\1/p' "$SCRATCH/list.log" | head -n 1)"
if [ "$found_count" != "$ROW_COUNT" ]; then
	cat "$SCRATCH/list.log" >&2
	fail "the source publishes '${found_count}' Skills, the manifest lists $ROW_COUNT"
fi
for published in $NAMES; do
	grep -Eq "(^|[^[:alnum:]_-])${published}[[:space:]]*$" "$SCRATCH/list.log" || {
		cat "$SCRATCH/list.log" >&2
		fail "the source does not publish $published"
	}
done

installed_in() {
	local dir="$1"
	[ -d "$dir" ] || return 0
	find "$dir" -mindepth 1 -maxdepth 1 -exec basename {} \; | sort
}

# The Skills installed in each directory the two agent targets write to, against the sorted set the
# step expects. An exact match also catches a Skill outside the manifest following one in.
expect_installed() {
	local log="$1"
	local expected="$2"
	local skill_dir found
	for skill_dir in ".agents/skills" ".claude/skills"; do
		found="$(installed_in "$SCRATCH/project/$skill_dir")"
		if [ "$found" != "$expected" ]; then
			cat "$log" >&2
			fail "$skill_dir holds '$(echo "$found" | tr '\n' ' ')', expected exactly '$(echo "$expected" | tr '\n' ' ')'"
		fi
	done
}

# The top-level `name:` of a SKILL.md's frontmatter, and its `metadata.version` where it declares one.
frontmatter_name() {
	awk '
		/^---$/ { if (frontmatter) exit; frontmatter = 1; next }
		frontmatter && /^name:[[:space:]]*/ {
			sub(/^name:[[:space:]]*/, "")
			sub(/[[:space:]]+$/, "")
			gsub(/^"|"$/, "")
			print
			exit
		}
	' "$1"
}

metadata_version() {
	awk '
		/^---$/ { if (frontmatter) exit; frontmatter = 1; next }
		frontmatter && /^[^[:space:]]/ { metadata = 0 }
		frontmatter && /^metadata:[[:space:]]*$/ { metadata = 1; next }
		metadata && /^[[:space:]]+version:[[:space:]]*/ {
			sub(/^[[:space:]]+version:[[:space:]]*/, "")
			sub(/[[:space:]]+$/, "")
			gsub(/^"|"$/, "")
			print
			exit
		}
	' "$1"
}

echo "Installing $ONBOARDING_SKILL into a scratch project, from the source the README command names..."
mkdir -p "$SCRATCH/project"
(
	cd "$SCRATCH/project"
	git init -q
	bounded 600 npx -y "$SKILLS_CLI" add "$INSTALL_SOURCE" --skill "$ONBOARDING_SKILL" -a "${AGENTS[@]}" -y \
		>"$SCRATCH/add-readme.log" 2>&1
) || {
	cat "$SCRATCH/add-readme.log" >&2
	fail "skills add --skill $ONBOARDING_SKILL exited non-zero"
}

# The one-Skill claim: the onboarding Skill and nothing else, in each directory the agent targets
# write to.
expect_installed "$SCRATCH/add-readme.log" "$ONBOARDING_SKILL"

[ -f "$SCRATCH/project/.agents/skills/$ONBOARDING_SKILL/SKILL.md" ] ||
	fail "$ONBOARDING_SKILL/SKILL.md was not installed"

# The Site announces `metadata.version` as the stable marker, so an install that drops the frontmatter
# field would make the claim false. Read it out of the installed copy's metadata block, never the source.
installed_version="$(metadata_version "$SCRATCH/project/.agents/skills/$ONBOARDING_SKILL/SKILL.md")"
[ "$installed_version" = "$SKILL_VERSION" ] ||
	fail "the installed $ONBOARDING_SKILL/SKILL.md carries metadata.version '${installed_version}', expected $SKILL_VERSION (the Site names it as the stable marker)"

# The Skill hands the conversation to the operating Skill, so it states that Skill's floor. An
# installed copy that drops the line — or states another number — is not the copy this repository
# publishes. The number comes from the manifest, never from this script.
installed_floor="$(
	awk -v prefix="$FLOOR_PREFIX" '
		index($0, prefix) == 1 {
			rest = substr($0, length(prefix) + 1)
			if (match(rest, /`[^`]+`/)) print substr(rest, RSTART + 1, RLENGTH - 2)
			exit
		}
	' "$SCRATCH/project/.agents/skills/$ONBOARDING_SKILL/SKILL.md"
)"
[ "$installed_floor" = "$FLOOR" ] ||
	fail "the installed $ONBOARDING_SKILL/SKILL.md states the CLI version floor '${installed_floor}', expected $FLOOR from the Skill Manifest (the operating Skill it installs assumes that release)"

echo "Installing every manifest Skill by explicit --skill, in manifest order..."
# fd 3, not stdin: the skills CLI reads its own stdin and would drain the loop's input, which used to
# stop the loop after the first row as soon as the manifest carried more than one non-onboarding row.
while IFS=$'\t' read -r -u 3 name path range; do
	[ -n "$name" ] || continue
	# The README command above already installed this one, from the same commit and with the same
	# flags the manifest row asks for.
	[ "$name" != "$ONBOARDING_SKILL" ] || continue
	(
		cd "$SCRATCH/project"
		bounded 600 npx -y "$SKILLS_CLI" add "$INSTALL_SOURCE" --skill "$name" -a "${AGENTS[@]}" -y \
			>>"$SCRATCH/add-set.log" 2>&1
	) || {
		cat "$SCRATCH/add-set.log" >&2
		fail "skills add --skill $name exited non-zero"
	}
done 3<<<"$ROWS"

# Step 2 adds Skills and disturbs none: the project ends setup holding the published set, in both
# agent trees, and nothing the manifest does not list.
expect_installed "$SCRATCH/add-set.log" "$(printf '%s\n' "$NAMES" | sort)"

for name in $NAMES; do
	[ -f "$SCRATCH/project/.agents/skills/$name/SKILL.md" ] ||
		fail "$name/SKILL.md was not installed"
	installed_name="$(frontmatter_name "$SCRATCH/project/.agents/skills/$name/SKILL.md")"
	[ "$installed_name" = "$name" ] ||
		fail "the installed $name/SKILL.md is named '${installed_name}', expected $name"
done

for marker in "${OPERATING_SKILL_MARKERS[@]}"; do
	grep -Fq "$marker" "$SCRATCH/project/.agents/skills/traj/SKILL.md" || {
		cat "$SCRATCH/add-set.log" >&2
		fail "the installed traj/SKILL.md does not contain '${marker}', so it is not the operating Skill this repository publishes"
	}
done

# A second skills tree is a second copy that can drift, and the name Eve's tree uses is `agent/`, not
# `.agent/`, so it would sit beside the two the CLI writes without anyone noticing.
if [ -e "$SCRATCH/project/agent" ]; then
	fail "the install left an agent/ skills tree in the project, beside .agents/skills"
fi

# The lock is the oracle for what was installed, and it is recomputed rather than trusted: a missing
# entry, another source, another commit or a hash that disagrees with the installed files each fail.
[ -f "$SCRATCH/project/skills-lock.json" ] || fail "the install left no skills-lock.json"
if ! (cd "$REPO_ROOT" && bun scripts/check-skills-lock.ts "$SCRATCH/project" "$SOURCE" "$LOCK_COMMIT" "$MANIFEST_FILE") >"$SCRATCH/lock.log" 2>&1; then
	cat "$SCRATCH/lock.log" >&2
	fail "skills-lock.json does not match the set the manifest publishes"
fi

# The global install traj-onboarding depends on: it reads its pin from the global lock, which no
# project install writes. Install into a scratch HOME with a scratch XDG_STATE_HOME, so the global
# lock lands at the path named below and never in the machine's own HOME, then hold that lock to
# the pin: its traj-onboarding entry carries the commit a repository source installs and the
# skillFolderHash recorded for the folder. A local source records no commit, there being no
# repository pin to record, so there only the hash is held.
echo "Installing $ONBOARDING_SKILL globally into a scratch HOME..."
GLOBAL_HOME="$SCRATCH/global-home"
GLOBAL_STATE_HOME="$GLOBAL_HOME/.local/state"
mkdir -p "$SCRATCH/global" "$GLOBAL_HOME"
(
	cd "$SCRATCH/global"
	export HOME="$GLOBAL_HOME" XDG_STATE_HOME="$GLOBAL_STATE_HOME"
	bounded 600 npx -y "$SKILLS_CLI" add "$INSTALL_SOURCE" --skill "$ONBOARDING_SKILL" -a "${AGENTS[@]}" -g -y \
		>"$SCRATCH/add-global.log" 2>&1
) || {
	cat "$SCRATCH/add-global.log" >&2
	fail "skills add --skill $ONBOARDING_SKILL -g exited non-zero"
}

GLOBAL_LOCK="$GLOBAL_STATE_HOME/skills/.skill-lock.json"
[ -f "$GLOBAL_LOCK" ] || fail "the global install left no global lock at $GLOBAL_LOCK"
if ! bun -e '
import { readFileSync } from "node:fs"
const [lockPath, skill, commit] = process.argv.slice(1)
let lock
try {
	lock = JSON.parse(readFileSync(lockPath, "utf8"))
} catch {
	console.error(`the global lock at ${lockPath} is not readable JSON`)
	process.exit(1)
}
const entry = lock?.skills?.[skill]
if (entry === undefined) {
	console.error(`the global lock has no entry for "${skill}"`)
	process.exit(1)
}
if (commit !== "-" && entry.commit !== commit) {
	console.error(`"${skill}" records global commit "${entry.commit}", not "${commit}"`)
	process.exit(1)
}
if (typeof entry.skillFolderHash !== "string" || entry.skillFolderHash === "") {
	console.error(`"${skill}" records no skillFolderHash in the global lock`)
	process.exit(1)
}
' "$GLOBAL_LOCK" "$ONBOARDING_SKILL" "$LOCK_COMMIT" >"$SCRATCH/global-lock.log" 2>&1; then
	cat "$SCRATCH/global-lock.log" >&2
	fail "the global lock does not carry $ONBOARDING_SKILL's pin (commit and skillFolderHash)"
fi

echo "PASS: the $ROW_COUNT Skills the manifest lists install from one commit, the README command installs exactly $ONBOARDING_SKILL, every Skill Pin agrees with the installed files, and the global lock carries $ONBOARDING_SKILL's skillFolderHash (and its commit, for a repository source)."
echo "      Source: $INSTALL_SOURCE"
echo "      Commit: $INSTALLED"
