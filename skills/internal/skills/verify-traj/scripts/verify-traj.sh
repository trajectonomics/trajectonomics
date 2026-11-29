#!/usr/bin/env bash
# verify-traj: drive the worktree's own traj build through a scratch TRAJ_HOME.
# Every invocation here uses fictional data, DO_NOT_TRACK=1 and a home this script made.
set -euo pipefail

SCRIPT_DIR="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd -P -- "$SCRIPT_DIR/../../../../.." && pwd)"
BIN="$ROOT/apps/cli/dist/traj"

# The opt-out for every traj process this script starts. Nothing below unsets it.
export DO_NOT_TRACK=1

CACHE_BASE="${HOME:?HOME is not set}/.cache/traj-verify"

die() {
	printf 'verify-traj: %s\n' "$*" >&2
	exit 1
}

# Resolve and validate a run directory. Requires launch's marker; leaves home existence to callers.
need_run() {
	local arg="${VERIFY_TRAJ_RUN:-}" run_args=()
	while [ "$#" -gt 0 ]; do
		case "$1" in
		--run)
			[ "$#" -ge 2 ] || die "--run needs a path"
			arg="$2"
			shift 2
			;;
		*) die "unknown option: $1 (expected --run <path>)" ;;
		esac
	done
	[ -n "$arg" ] || die "no run directory: pass --run <path> or set VERIFY_TRAJ_RUN (launch prints RUN=...)"
	case "$arg" in /*) ;; *) die "--run must be an absolute path" ;; esac
	RUN="${arg%/}"
	[[ "$RUN" =~ ^"$CACHE_BASE"/run\.[^/]+$ ]] || die "refusing a run outside $CACHE_BASE/run.*: $RUN"
	[ -d "$RUN" ] || die "run directory does not exist: $RUN"
	[ -f "$RUN/.verify-traj-home" ] || die "no launch marker in $RUN; call launch first"

	HOME_DIR="$(cat "$RUN/.verify-traj-home")"
	[ -n "$HOME_DIR" ] || die "empty TRAJ_HOME recorded in $RUN; refuse to run"
	[ "$HOME_DIR" = "$RUN/home" ] || die "recorded TRAJ_HOME is not $RUN/home: $HOME_DIR"
	[ "$HOME_DIR" != "$HOME/.traj" ] || die "refusing the default ledger $HOME/.traj"
	case "$HOME_DIR" in
	"$CACHE_BASE"/run.*/home) ;;
	*) die "recorded TRAJ_HOME is not a launch-made scratch directory: $HOME_DIR" ;;
	esac

	EVIDENCE="$RUN/evidence"
	[ -d "$EVIDENCE" ] || die "no evidence directory in $RUN"
}

cmd_launch() {
	local no_build=0
	while [ "$#" -gt 0 ]; do
		case "$1" in
		--no-build)
			no_build=1
			shift
			;;
		*) die "launch: unknown option: $1 (expected --no-build)" ;;
		esac
	done

	if [ "$no_build" -eq 0 ]; then
		printf 'Building %s ...\n' "$ROOT/apps/cli" >&2
		if command -v systemd-run >/dev/null 2>&1; then
			(cd "$ROOT" && systemd-run --user --scope -q -p MemoryMax=6G bunx turbo run build --filter=@trajectonomics/cli --concurrency=2) >&2
		else
			(cd "$ROOT" && bunx turbo run build --filter=@trajectonomics/cli --concurrency=2) >&2
		fi
	fi
	[ -f "$BIN" ] || die "no binary at $BIN; build the CLI first"
	[ -x "$BIN" ] || die "binary is not executable: $BIN"

	mkdir -p -- "$CACHE_BASE"
	local run home_dir
	run="$(mktemp -d -p "$CACHE_BASE" run.XXXXXX)"
	mkdir -p -- "$run/home" "$run/evidence"
	home_dir="$run/home"

	# The same checks need_run repeats on every later call: non-empty, scratch, never the real ledger.
	[ -n "$home_dir" ] || die "empty TRAJ_HOME"
	[ "$home_dir" != "$HOME/.traj" ] || die "refusing the default ledger $HOME/.traj"
	case "$home_dir" in
	"$CACHE_BASE"/run.*/home) ;;
	*) die "scratch home is outside $CACHE_BASE: $home_dir" ;;
	esac

	printf '%s\n' "$home_dir" >"$run/.verify-traj-home"
	printf 'TRAJ_HOME=%s\n' "$home_dir" >&2
	printf 'Evidence=%s\n' "$run/evidence" >&2
	printf 'RUN=%s\n' "$run"
}

cmd_doctor() {
	need_run "$@"
	[ -f "$BIN" ] || die "no binary at $BIN; call launch (without --no-build)"
	[ -x "$BIN" ] || die "binary is not executable: $BIN"
	[ "$(realpath "$BIN")" = "$BIN" ] || die "binary is a symlink to $(realpath "$BIN"); expected this worktree's build at $BIN"
	[ -d "$HOME_DIR" ] || die "scratch TRAJ_HOME is missing: $HOME_DIR; call launch again"

	printf 'ROOT=%s\nBIN=%s\n' "$ROOT" "$BIN"
	local version
	version="$(DO_NOT_TRACK=1 TRAJ_HOME="$HOME_DIR" "$BIN" --version)" || die "traj --version failed; rebuild with launch"
	printf 'traj --version: %s\n' "$version"
	printf 'TRAJ_HOME=%s\n' "$HOME_DIR"
	printf 'DO_NOT_TRACK=%s\n' "$DO_NOT_TRACK"

	# `traj doctor` itself writes: apps/cli/src/doctor/directory.ts probes with a file, and
	# apps/cli/src/doctor/database.ts opens (and can migrate) the store. Not part of a read-only check.
	printf 'traj doctor omitted: it probes the directory with a file and opens the database (apps/cli/src/doctor/); this check stays read-only.\n' >&2
}

cmd_run() {
	local name="step" run_arg=()
	while [ "$#" -gt 0 ] && [ "$1" != "--" ]; do
		case "$1" in
		--name)
			[ "$#" -ge 2 ] || die "run: --name needs a slug"
			name="$2"
			shift 2
			;;
		--run)
			[ "$#" -ge 2 ] || die "run: --run needs a path"
			run_arg=(--run "$2")
			shift 2
			;;
		*) die "run: unknown option: $1 (expected --name <slug>, --run <path> or --)" ;;
		esac
	done
	[ "$#" -ge 1 ] && [ "$1" = "--" ] || die "run needs -- before the traj arguments"
	shift
	[ "$#" -ge 1 ] || die "run needs at least one traj argument"

	need_run "${run_arg[@]}"
	[ -d "$HOME_DIR" ] || die "scratch TRAJ_HOME is missing: $HOME_DIR; call launch again"
	[ -f "$BIN" ] || die "no binary at $BIN; call launch"

	local seq transcript safe_name errfile out code
	seq="$(find "$EVIDENCE" -maxdepth 1 -type f -name '[0-9][0-9]-*.txt' | wc -l | tr -d ' ')"
	printf -v seq '%02d' "$seq"
	safe_name="$(printf '%s' "$name" | tr -c 'A-Za-z0-9._-' '-')"
	transcript="$EVIDENCE/${seq}-${safe_name}.txt"
	errfile="$(mktemp -p "$EVIDENCE" .stderr.XXXXXX)"

	set +e
	out="$(DO_NOT_TRACK=1 TRAJ_HOME="$HOME_DIR" "$BIN" "$@" 2>"$errfile")"
	code=$?
	set -e

	local err
	err="$(cat -- "$errfile")"
	{
		printf 'COMMAND:'
		printf ' %q' "$BIN" "$@"
		printf '\nTRAJ_HOME: %s\nDO_NOT_TRACK: %s\n' "$HOME_DIR" "$DO_NOT_TRACK"
		printf '%s\n' '--- stdout ---'
		if [ -n "$out" ]; then printf '%s\n' "$out"; fi
		printf '%s\n' '--- stderr ---'
		if [ -n "$err" ]; then printf '%s\n' "$err"; fi
		printf 'EXIT: %s\n' "$code"
	} >"$transcript"
	rm -f -- "$errfile"

	if [ -n "$out" ]; then printf '%s\n' "$out"; fi
	if [ -n "$err" ]; then printf '%s\n' "$err" >&2; fi
	printf 'Evidence: %s\n' "$transcript" >&2
	exit "$code"
}

cmd_cleanup() {
	need_run "$@"
	if [ -d "$HOME_DIR" ]; then
		rm -rf -- "$HOME_DIR"
	fi
	printf 'Removed scratch TRAJ_HOME: %s\n' "$HOME_DIR" >&2
	printf 'Evidence: %s\n' "$EVIDENCE"
}

case "${1:-}" in
launch)
	shift
	cmd_launch "$@"
	;;
doctor)
	shift
	cmd_doctor "$@"
	;;
run)
	shift
	cmd_run "$@"
	;;
cleanup)
	shift
	cmd_cleanup "$@"
	;;
*)
	printf 'Usage: verify-traj.sh <launch [--no-build] | doctor [--run PATH] | run [--name SLUG] -- ARGS... | cleanup [--run PATH]>\n' >&2
	exit 2
	;;
esac
