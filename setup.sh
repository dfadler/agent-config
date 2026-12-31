#!/usr/bin/env bash
# Symlink this repo's config into each tool's own config directory (today:
# claude/ -> ~/.claude/). Safe to re-run: fixes symlinks that already point
# here, and reports (without touching) anything else already at the target.
#
# Usage: ./setup.sh [--install-deps] [--fix] [--browser=<name>] [--skip=<feature,...>] [--include=<feature,...>] [--list-features] [--no-companions] [--plan]
#
# Structure: scripts/setup-plan-lib.sh decides what to do and prints it as plan
# lines (pure: reads state, writes nothing); the applier below executes them.

set -euo pipefail

INSTALL_DEPS=0
FIX=0
NO_COMPANIONS=0
DRY_RUN=0
SKIP_LIST=""
INCLUDE_LIST=""
BROWSER_CHOICE=""
INCLUDE_SET=0
LIST_FEATURES=0

usage() {
  cat <<'USAGE'
Usage: ./setup.sh [--install-deps] [--fix] [--browser=<name>] [--skip=<feature,...>] [--include=<feature,...>] [--list-features] [--no-companions] [--plan]

Symlinks this repo's config into ~/.claude, then checks that the runtime
dependencies the linked skills need are importable by the interpreter that
will actually run them. In a git checkout it also sets core.hooksPath to
scripts/hooks (the pii-cleanup pre-commit hook) when that is unset; --skip=
pii-cleanup leaves it off, and a different existing value is never replaced.

With neither --skip nor --include, every command and every plugin is
installed — the same all-or-nothing behavior this script has always had.
--skip opts specific features out (everything not named stays in);
--include opts specific features in (everything not named stays out). The
two are opposite selections over the same names, so combining them in one
run is rejected rather than guessing which one wins.

  --install-deps     Also install a missing dependency (python3 -m pip
                     install --user pyte), when the interpreter allows it, and
                     playwright-cli (npm install -g @playwright/cli, Node per engines.node).
  --fix              Backward-compatible forward to './doctor.sh --fix', the
                     primary way to repair drift (rtk's exclude_commands
                     config, a displaced require-worktree hook, dangling
                     hook entries and symlinks). setup only links and
                     registers; when its closing checks find drift they say
                     to run './doctor.sh --fix'. Never runs as a side effect
                     of a bare invocation. See docs/companion-plugins.md.
  --skip=<list>      Comma-separated feature names to leave unlinked (and
                     to unlink if a previous run linked them). A feature is
                     either a slash command's basename (e.g. "adversarial-
                     review", from claude/commands/adversarial-review.md)
                     or a plugin directory name (e.g. "worktree-core",
                     from plugins/worktree-core/) — skipping a plugin
                     removes it as a whole (skills, agents, and hooks
                     together; hooks also stay off by default per-project
                     regardless — see docs/hook-composition.md). Run with
                     --list-features to see the available names.
  --include=<list>   Comma-separated feature names to install (same names
                     --skip accepts); every feature not named is left
                     unlinked, and unlinked if a previous run linked it.
                     At least one non-empty name is required — "--include"
                     with nothing after the "=" is rejected rather than
                     silently installing everything. Cannot be combined
                     with --skip.
  --browser=<name>   Browser policy: playwright, builtin or chrome. Denies the
                   other two browsers' MCP tools in settings.json; remembered
                   in ~/.claude/agent-config.browser. Unset: Playwright advice
                   only, no deny rules. playwright turns on prefer-real-chrome.
  --list-features    Print the feature names --skip and --include accept,
                     each on or off for this run (flags and
                     ~/.claude/agent-config.json applied), and exit without
                     linking anything.
  --plan, --dry-run  Print what this run would do, one tab-separated action
                     per line (format: scripts/setup-plan-lib.sh), and exit
                     without changing anything. Combines with --skip and
                     --include. An empty plan means nothing needs doing.
  --no-companions    Skip the advisory companion checks (git identity, pyte,
                     companion plugins). Linking still runs normally; only the
                     check-companions.sh step is omitted.
  -h, --help         Show this message and exit.
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --install-deps) INSTALL_DEPS=1 ;;
    --fix) FIX=1 ;;
    --no-companions) NO_COMPANIONS=1 ;;
    --plan | --dry-run) DRY_RUN=1 ;;
    --skip=*) SKIP_LIST="${1#--skip=}" ;;
    --include=*)
      INCLUDE_LIST="${1#--include=}"
      INCLUDE_SET=1
      ;;
    --browser=*) BROWSER_CHOICE="${1#--browser=}" ;;
    --list-features) LIST_FEATURES=1 ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

if [[ -n "$SKIP_LIST" && "$INCLUDE_SET" == 1 ]]; then
  echo "--skip and --include cannot be combined." >&2
  usage >&2
  exit 2
fi

REPO_ROOT="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Claude config dir: CLAUDE_CONFIG_DIR when set (e.g. a second account), else ~/.claude.
CLAUDE_DIR="${CLAUDE_DIR:-${CLAUDE_CONFIG_DIR:-$HOME/.claude}}"

# --skip's and --include's values, each split on commas into an array.
# Declared even when empty so `set -u` never trips on ${arr[@]} below —
# bash's automatic expansion of an empty array is fine under nounset in
# modern bash, but the macOS-shipped bash (3.2) this repo has to stay
# compatible with does not reliably agree, so every use below goes through
# the ${arr[@]+"${arr[@]}"} guard used throughout this repo's shell
# scripts.
SKIP_FEATURES=()
if [[ -n "$SKIP_LIST" ]]; then
  IFS=',' read -r -a SKIP_FEATURES <<<"$SKIP_LIST"
fi

INCLUDE_FEATURES=()
if [[ "$INCLUDE_SET" == 1 ]]; then
  IFS=',' read -r -a INCLUDE_FEATURES <<<"$INCLUDE_LIST"
fi

# --include's value, unlike --skip's, isn't harmless when empty: --skip=
# (or no --skip at all) already means "everything installs," so an empty
# skip list is a no-op consistent with the default. --include= means the
# opposite (nothing named -> nothing installed), so silently treating it as
# "no restriction" would flip that into installing everything -- the
# opposite of what passing --include at all signals intent to do. Reject it
# before any filesystem operation. A delimiter-only value ("--include=,,,")
# already fails downstream via the unknown-feature check below (each empty
# element matches no known name), but this catches the plain-empty case
# that check never sees, since IFS splitting of "" produces zero elements
# rather than one empty one.
if [[ "$INCLUDE_SET" == 1 ]]; then
  include_name_found=0
  for name in ${INCLUDE_FEATURES[@]+"${INCLUDE_FEATURES[@]}"}; do
    [[ -n "$name" ]] && include_name_found=1 && break
  done
  if [[ "$include_name_found" == 0 ]]; then
    echo "--include requires at least one feature name." >&2
    usage >&2
    exit 2
  fi
fi

# Feature names --skip and --include accept: every plugin's directory name,
# plus every slash command's basename (without .md). Discovered rather than
# hardcoded, same reasoning as PLUGIN_SRCS below — a new plugin or command
# becomes selectable the moment it lands, with nothing here to update by
# hand.
COMMAND_NAMES=()
if [[ -d "$REPO_ROOT/claude/commands" ]]; then
  for entry in "$REPO_ROOT"/claude/commands/*; do
    [[ -f "$entry" ]] || continue
    COMMAND_NAMES+=("$(basename "$entry" .md)")
  done
fi

PLUGIN_ALL_NAMES=()
for plugin_dir in "$REPO_ROOT"/plugins/*/; do
  plugin_dir="${plugin_dir%/}"
  [[ -f "$plugin_dir/.claude-plugin/plugin.json" ]] || continue
  PLUGIN_ALL_NAMES+=("$(basename "$plugin_dir")")
done

# Conventions are a third feature kind: every claude/conventions/*.md except
# the README. Those listed in DEFAULT_ENABLED are on by default; the rest are
# opt-in, enabled by --include=<name> and remembered in
# ~/.claude/agent-config.conventions (see scripts/setup-plan-lib.sh).
CONVENTION_NAMES=()
for entry in "$REPO_ROOT"/claude/conventions/*.md; do
  [[ -f "$entry" && "$(basename "$entry")" != README.md ]] || continue
  CONVENTION_NAMES+=("$(basename "$entry" .md)")
done

# Plugins that a bare run leaves out; see the opt-in plugin split below.
# "gateway" is not a plugin directory: it is the claude-eval wrapper (plan_gateway),
# selected and remembered the same way.
OPT_IN_PLUGINS=(read-guard programmer-lenses react-ts-review gemini gateway-delegate demo-recording gateway)

# Fail fast on a typo'd --skip/--include name, before anything on disk is
# touched — same posture as the unknown-argument case above. Without this, a
# typo'd --skip name would silently install everything (the opposite of what
# was asked), and a typo'd --include name would silently install nothing.
# --skip and --include were already rejected together above, so at most one
# of SKIP_FEATURES/INCLUDE_FEATURES is non-empty here.
UNKNOWN_FLAG="--skip"
selected=(${SKIP_FEATURES[@]+"${SKIP_FEATURES[@]}"})
if [[ "$INCLUDE_SET" == 1 ]]; then
  UNKNOWN_FLAG="--include"
  selected=(${INCLUDE_FEATURES[@]+"${INCLUDE_FEATURES[@]}"})
fi
unknown_selected=()
for name in ${selected[@]+"${selected[@]}"}; do
  found=0
  for known in ${COMMAND_NAMES[@]+"${COMMAND_NAMES[@]}"} ${PLUGIN_ALL_NAMES[@]+"${PLUGIN_ALL_NAMES[@]}"} ${CONVENTION_NAMES[@]+"${CONVENTION_NAMES[@]}"} gateway; do
    [[ "$known" == "$name" ]] && found=1 && break
  done
  [[ "$found" == 1 ]] || unknown_selected+=("$name")
done
if [[ ${#unknown_selected[@]} -gt 0 ]]; then
  echo "Unknown $UNKNOWN_FLAG feature(s): ${unknown_selected[*]}" >&2
  echo "Run './setup.sh --list-features' to see available names." >&2
  exit 2
fi

# Split convention names out of the selection. They are not links, so they
# never reach the SKIP_FEATURES machinery below: CONV_INCLUDE adds opt-in
# conventions (and is remembered), CONV_SKIP drops one. A convention-only
# --include is additive, not "only these", so it does not narrow commands and
# plugins: INCLUDE_SET goes back to 0 when no command or plugin was named.
is_convention() {
  local n
  for n in ${CONVENTION_NAMES[@]+"${CONVENTION_NAMES[@]}"}; do
    [[ "$n" == "$1" ]] && return 0
  done
  return 1
}
CONV_INCLUDE=()
CONV_SKIP=()
rest=()
for name in ${SKIP_FEATURES[@]+"${SKIP_FEATURES[@]}"}; do
  if is_convention "$name"; then CONV_SKIP+=("$name"); else rest+=("$name"); fi
done
SKIP_FEATURES=(${rest[@]+"${rest[@]}"})
rest=()
for name in ${INCLUDE_FEATURES[@]+"${INCLUDE_FEATURES[@]}"}; do
  if is_convention "$name"; then CONV_INCLUDE+=("$name"); else rest+=("$name"); fi
done
INCLUDE_FEATURES=(${rest[@]+"${rest[@]}"})
# Opt-in plugins (listed in OPT_IN_PLUGINS) are a fourth kind: off on a bare
# run, enabled by --include=<name> (additive, like a convention) and remembered
# in ~/.claude/agent-config.plugins. Split them out the same way.
is_opt_in_plugin() {
  local n
  for n in "${OPT_IN_PLUGINS[@]}"; do
    [[ "$n" == "$1" ]] && return 0
  done
  return 1
}
# in_list NAME ITEM...: succeeds if NAME is one of the ITEMs.
in_list() {
  local n="$1" i
  shift
  for i in "$@"; do
    [[ "$i" == "$n" ]] && return 0
  done
  return 1
}
PLUG_INCLUDE=()
PLUG_SKIP=()
rest=()
for name in ${SKIP_FEATURES[@]+"${SKIP_FEATURES[@]}"}; do
  if is_opt_in_plugin "$name"; then PLUG_SKIP+=("$name"); else rest+=("$name"); fi
done
SKIP_FEATURES=(${rest[@]+"${rest[@]}"})
rest=()
for name in ${INCLUDE_FEATURES[@]+"${INCLUDE_FEATURES[@]}"}; do
  if is_opt_in_plugin "$name"; then PLUG_INCLUDE+=("$name"); else rest+=("$name"); fi
done
INCLUDE_FEATURES=(${rest[@]+"${rest[@]}"})
if [[ "$INCLUDE_SET" == 1 && ${#INCLUDE_FEATURES[@]} -eq 0 ]]; then
  INCLUDE_SET=0
fi

# --browser: validate; the prefer-real-chrome convention says "use Playwright",
# so it is on only for playwright and off for the other choices.
case "$BROWSER_CHOICE" in
  "") ;;
  playwright) CONV_INCLUDE+=(prefer-real-chrome) ;;
  builtin | chrome) CONV_SKIP+=(prefer-real-chrome) ;;
  *)
    echo "Unknown --browser value: $BROWSER_CHOICE (playwright, builtin or chrome)" >&2
    exit 2
    ;;
esac

# ~/.claude/agent-config.json (optional) sets standing per-feature overrides that
# act like --skip / --include on every run; see docs/setup.md. Flags win: an
# --include replaces the plugin/command overrides below, and a convention named
# on the command line is left alone. Without the file this block does nothing
# and Node is not needed.
FEATURES_FILE="$CLAUDE_DIR/agent-config.json"
JSON_SKIPPED=()
if [[ -f "$FEATURES_FILE" ]]; then
  if ! command -v node >/dev/null 2>&1 ||
    ! node --input-type=module -e 'process.exit(process.features.typescript && typeof import.meta.main === "boolean" ? 0 : 1)' 2>/dev/null; then
    echo "setup: $FEATURES_FILE needs Node 22.18 or newer to read (or remove the file)." >&2
    exit 1
  fi
  join_csv() {
    local IFS=,
    printf '%s' "$*"
  }
  features_out="$(node "$REPO_ROOT/scripts/ts/features.ts" overrides "$FEATURES_FILE" \
    "$REPO_ROOT/claude/conventions/DEFAULT_ENABLED" \
    "--commands=$(join_csv ${COMMAND_NAMES[@]+"${COMMAND_NAMES[@]}"})" \
    "--plugins=$(join_csv ${PLUGIN_ALL_NAMES[@]+"${PLUGIN_ALL_NAMES[@]}"})" \
    "--conventions=$(join_csv ${CONVENTION_NAMES[@]+"${CONVENTION_NAMES[@]}"})")" || exit 1
  while IFS=$'\t' read -r verb name; do
    case "$verb" in
      skip)
        # An opt-in plugin is off unless enabled; "false" turns a saved one off.
        if is_opt_in_plugin "$name"; then PLUG_SKIP+=("$name"); else JSON_SKIPPED+=("$name"); fi
        ;;
      conv-include)
        in_list "$name" ${CONV_INCLUDE[@]+"${CONV_INCLUDE[@]}"} ${CONV_SKIP[@]+"${CONV_SKIP[@]}"} ||
          CONV_INCLUDE+=("$name")
        ;;
      conv-skip)
        in_list "$name" ${CONV_INCLUDE[@]+"${CONV_INCLUDE[@]}"} ${CONV_SKIP[@]+"${CONV_SKIP[@]}"} ||
          CONV_SKIP+=("$name")
        ;;
      "") ;;
    esac
  done <<<"$features_out"
fi

# --include is the positive form of the same selection --skip makes
# negatively. Rather than teach every downstream consumer (is_skipped,
# link_dir_contents, prune_skipped_dir_links, the PLUGIN_SRCS loop) a second
# "is it included" concept, --include is turned into its equivalent --skip
# list right here — every known feature *not* named by --include — so
# everything below only ever has to reason about SKIP_FEATURES. --skip and
# --include were already rejected together above, so this never overwrites a
# user-supplied SKIP_FEATURES.
if [[ "$INCLUDE_SET" == 1 ]]; then
  SKIP_FEATURES=()
  for known in ${COMMAND_NAMES[@]+"${COMMAND_NAMES[@]}"} ${PLUGIN_ALL_NAMES[@]+"${PLUGIN_ALL_NAMES[@]}"}; do
    included=0
    for name in "${INCLUDE_FEATURES[@]}"; do
      [[ "$known" == "$name" ]] && included=1 && break
    done
    [[ "$included" == 1 ]] || SKIP_FEATURES+=("$known")
  done
else
  SKIP_FEATURES+=(${JSON_SKIPPED[@]+"${JSON_SKIPPED[@]}"})
fi

# Markers that delimit the block setup.sh writes into ~/.claude/CLAUDE.md,
# and that teardown.sh strips back out — single source of truth.
# shellcheck source=scripts/claude-md-lib.sh
source "$REPO_ROOT/scripts/claude-md-lib.sh"
# Helpers for adding/removing hook entries in ~/.claude/settings.json.
# shellcheck source=scripts/settings-lib.sh
source "$REPO_ROOT/scripts/settings-lib.sh"
# The hook (event, matcher, feature, command) table both setup.sh and
# teardown.sh iterate — single source of truth for the command paths.
# shellcheck source=scripts/plugin-hooks.sh
source "$REPO_ROOT/scripts/plugin-hooks.sh"
# Shared relative-symlink-to-absolute-path resolution.
# shellcheck source=scripts/symlink-lib.sh
source "$REPO_ROOT/scripts/symlink-lib.sh"
# The decision half of this script: works out what to do and prints it as a
# line-oriented plan (format documented in the library), without writing.
# shellcheck source=scripts/setup-plan-lib.sh
source "$REPO_ROOT/scripts/setup-plan-lib.sh"

# Settle opt-in plugins: skip each one this run does not enable. An --include
# that names other plugins is "only these", so it enables only what it names.
rest=()
for name in ${SKIP_FEATURES[@]+"${SKIP_FEATURES[@]}"}; do
  is_opt_in_plugin "$name" || rest+=("$name")
done
SKIP_FEATURES=(${rest[@]+"${rest[@]}"})
OPT_IN_ACTIVE=()
# Read the list whole before searching it: piped into grep -q, a match can break
# the pipe while the list is still being written, and pipefail reports a miss.
opt_in_listed="$(plan_opt_in_plugins)"
for name in "${OPT_IN_PLUGINS[@]}"; do
  if [[ "$INCLUDE_SET" == 1 ]]; then
    in_list "$name" ${PLUG_INCLUDE[@]+"${PLUG_INCLUDE[@]}"} && OPT_IN_ACTIVE+=("$name")
  else
    grep -qxF "$name" <<<"$opt_in_listed" && OPT_IN_ACTIVE+=("$name")
  fi
done
for name in "${OPT_IN_PLUGINS[@]}"; do
  in_list "$name" ${OPT_IN_ACTIVE[@]+"${OPT_IN_ACTIVE[@]}"} || SKIP_FEATURES+=("$name")
done

# ---------------------------------------------------------------------------
# The applier: executes plan lines, one verb each. It makes no decisions; every
# check about what is already present lives in scripts/setup-plan-lib.sh.
# ---------------------------------------------------------------------------

# One-time migration: drop the hand-written convention includes named in
# NAMES (comma-separated) from the personal file, keeping every other line.
# The original is kept once as <file>.pre-conventions-migration.
apply_strip_personal() {
  local file="$1" names="$2" line tmp="$1.tmp.$$"
  [[ -e "$file.pre-conventions-migration" ]] || cp "$file" "$file.pre-conventions-migration"
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" =~ $PERSONAL_CONV_RE ]] && [[ ",$names," == *",${BASH_REMATCH[1]},"* ]]; then
      continue
    fi
    printf '%s\n' "$line"
  done <"$file" >"$tmp"
  mv "$tmp" "$file"
  echo "Moved convention includes (${names//,/, }) out of $file; setup manages them now (original kept as $file.pre-conventions-migration)"
}

# Write the generated ~/.claude/CLAUDE.md. MODE comes from the plan;
# INCLUDE_REFS holds the plan's include lines (without the "@").
#   create          the file is absent: write the managed section
#   replace-symlink a legacy symlink to this repo: replace it with the section
#   update          our section is present but stale: replace its body, keep
#                   user additions below it
#   prepend         the file has no section: prepend it, keep the user's content
# Using a generated regular file rather than a symlink keeps the repo's working
# tree clean: any tool that writes to ~/.claude/CLAUDE.md modifies only the
# host-local generated file, never a tracked repo file.
apply_claude_md() {
  local mode="$1" claude_md="$2"
  local body ref
  body=""
  for ref in ${INCLUDE_REFS[@]+"${INCLUDE_REFS[@]}"}; do
    body="${body:+$body$'\n'}@$ref"
  done

  case "$mode" in
    replace-symlink)
      rm "$claude_md"
      printf '%s\n%s\n%s\n' "$MANAGED_BEGIN" "$body" "$MANAGED_END" >"$claude_md"
      echo "Replaced repo symlink with generated $claude_md"
      ;;
    create)
      printf '%s\n%s\n%s\n' "$MANAGED_BEGIN" "$body" "$MANAGED_END" >"$claude_md"
      echo "Created $claude_md"
      ;;
    update)
      local tmp in_section=0 rawline
      tmp="$(mktemp)"
      while IFS= read -r rawline || [[ -n "$rawline" ]]; do
        if [[ "$rawline" == "$MANAGED_BEGIN" ]]; then
          printf '%s\n%s\n%s\n' "$MANAGED_BEGIN" "$body" "$MANAGED_END" >>"$tmp"
          in_section=1
          continue
        fi
        if [[ "$rawline" == "$MANAGED_END" ]]; then
          in_section=0
          continue
        fi
        [[ "$in_section" == 1 ]] && continue
        printf '%s\n' "$rawline" >>"$tmp"
      done <"$claude_md"
      mv "$tmp" "$claude_md"
      echo "Updated managed section in $claude_md"
      ;;
    prepend)
      local tmp
      tmp="$(mktemp)"
      {
        printf '%s\n%s\n%s\n\n' "$MANAGED_BEGIN" "$body" "$MANAGED_END"
        cat "$claude_md"
      } >"$tmp"
      mv "$tmp" "$claude_md"
      echo "Prepended managed section to $claude_md"
      ;;
    *)
      echo "Unknown claude-md mode in plan: $mode" >&2
      exit 20
      ;;
  esac
}

# apply_plan: read plan lines on stdin and execute them in order.
apply_plan() {
  local verb a b c
  INCLUDE_REFS=()
  while IFS=$'\t' read -r verb a b c d; do
    case "$verb" in
      "") ;;
      skip-plugin) echo "Skipping plugin ($b): $a" ;;
      skip-command) echo "Skipping $a ($b: $c)" ;;
      warn-foreign-symlink)
        echo "Skipping $a — symlink to $b, which this repo doesn't own" >&2
        ;;
      warn-exists)
        echo "Skipping $a — already exists and isn't a symlink to this repo" >&2
        ;;
      mkdir) mkdir -p "$a" ;;
      personal-migrate)
        mv "$a" "$b"
        echo "Migrated $a → $b (personal instructions preserved there)"
        ;;
      personal-create)
        # The sidecar marks it as setup-owned so teardown.sh can safely remove
        # it without risking a user-owned empty file with the same name.
        touch "$a" "${a}.setup-managed"
        echo "Created empty $a (add machine-specific instructions there)"
        ;;
      strip-personal-conventions) apply_strip_personal "$a" "$b" ;;
      include) INCLUDE_REFS+=("$a") ;;
      save-model-default)
        # Follows the model default-setting: record it only if that call wrote it.
        if [[ "${SETTING_ADDED:-0}" == 1 ]]; then printf '%s\n' "$b" >"$a"; fi
        ;;
      save-browser)
        printf '%s\n' "$b" >"$a"
        echo "Saved browser choice to $a: $b"
        ;;
      deny-rule) ensure_deny_rule "$a" "$b" "$c" ;;
      warn-browser-preview)
        echo "Note: denying mcp__Claude_Browser__* disables the desktop app's dev-server preview." >&2
        ;;
      save-conventions)
        # $b is the comma-joined opt-in list; empty removes the file.
        if [[ -z "${b:-}" ]] && ! has_legacy_choice agent-config.conventions; then
          rm -f "$a"
          echo "Removed $a (no opt-in conventions left)"
        elif [[ -z "${b:-}" ]]; then
          # Kept empty so the legacy ~/.claude file is not read again.
          echo "# Opt-in conventions written by setup.sh (none; overrides ~/.claude/agent-config.conventions)." >"$a"
          echo "Emptied $a (no opt-in conventions left)"
        else
          {
            echo "# Opt-in conventions written by setup.sh (--include=<name> adds, --skip=<name> removes)."
            echo "# DEFAULT_ENABLED format: one filename per line."
            printf '%s\n' "$b" | tr ',' '\n' | sed 's/$/.md/'
          } >"$a"
          echo "Saved opt-in conventions to $a: ${b//,/, }"
        fi
        ;;
      save-plugins)
        # $b is the comma-joined opt-in plugin list; empty removes the file.
        if [[ -z "${b:-}" ]] && ! has_legacy_choice agent-config.plugins; then
          rm -f "$a"
          echo "Removed $a (no opt-in plugins left)"
        elif [[ -z "${b:-}" ]]; then
          echo "# Opt-in plugins written by setup.sh (none; overrides ~/.claude/agent-config.plugins)." >"$a"
          echo "Emptied $a (no opt-in plugins left)"
        else
          {
            echo "# Opt-in plugins written by setup.sh (--include=<name> adds, --skip=<name> removes)."
            printf '%s\n' "$b" | tr ',' '\n'
          } >"$a"
          echo "Saved opt-in plugins to $a: ${b//,/, }"
        fi
        ;;
      claude-md)
        apply_claude_md "$a" "$b"
        INCLUDE_REFS=()
        ;;
      link)
        ln -s "$a" "$b"
        echo "Linked $b -> $a"
        ;;
      relink)
        echo "Replacing stale symlink: $b -> $c"
        rm "$b"
        ln -s "$a" "$b"
        echo "Linked $b -> $a"
        ;;
      unlink)
        rm "$b"
        case "$a" in
          opted-out) echo "Removed opted-out symlink: $b -> $c" ;;
          superseded) echo "Removed superseded symlink: $b -> $c" ;;
          *)
            echo "Unknown unlink reason in plan: $a" >&2
            exit 20
            ;;
        esac
        ;;
      register-hook)
        ensure_hook_registered "$a" "${d:-}" "$b" "$CLAUDE_DIR/settings.json" "$c"
        ;;
      deregister-hook)
        ensure_hook_deregistered "$a" "$b" "$CLAUDE_DIR/settings.json" "${c:-}"
        ;;
      migrate-hook)
        migrate_hook_to_exec_form "$a" "$b" "$c" "$d" "$CLAUDE_DIR/settings.json"
        ;;
      default-setting)
        ensure_setting_default "$a" "$b" "$c"
        ;;
      git-hooks-path)
        git -C "$a" config core.hooksPath "$b"
        echo "Set core.hooksPath to $b in $a (pre-commit PII check)"
        ;;
      *)
        echo "Unknown plan verb: $verb" >&2
        exit 20
        ;;
    esac
  done
}

# --list-features: every feature name with whether this run would leave it on,
# after --skip/--include, ~/.claude/agent-config.json and the saved conventions.
if [[ "$LIST_FEATURES" == "1" ]]; then
  print_state() {
    local n
    for n in "$@"; do
      if is_skipped "$n" && is_opt_in_plugin "$n"; then
        printf '  %s  off (opt-in; --include=%s)\n' "$n" "$n"
      elif is_skipped "$n"; then
        printf '  %s  off (%s)\n' "$n" "$(exclude_reason "$n")"
      else
        printf '  %s  on\n' "$n"
      fi
    done
  }
  echo "Commands:"
  print_state ${COMMAND_NAMES[@]+"${COMMAND_NAMES[@]}"}
  echo "Plugins:"
  print_state ${PLUGIN_ALL_NAMES[@]+"${PLUGIN_ALL_NAMES[@]}"}
  echo "Other:"
  print_state gateway
  echo "Conventions (on by default if listed in claude/conventions/DEFAULT_ENABLED; --include=<name> enables the rest):"
  conv_on="$({
    plan_default_conventions
    plan_opt_in_conventions
  } | sort -u)"
  for name in ${CONVENTION_NAMES[@]+"${CONVENTION_NAMES[@]}"}; do
    skipped=0
    for s in ${CONV_SKIP[@]+"${CONV_SKIP[@]}"}; do [[ "$s" == "$name" ]] && skipped=1; done
    if [[ "$skipped" == 0 ]] && grep -qxF "$name" <<<"$conv_on"; then
      printf '  %s  on\n' "$name"
    else
      printf '  %s  off\n' "$name"
    fi
  done
  exit 0
fi

# Decide first, from the state as it is now; then (unless --plan) apply.
PLAN="$(plan_install)"

if [[ "$DRY_RUN" == 1 ]]; then
  [[ -z "$PLAN" ]] || printf '%s\n' "$PLAN"
  exit 0
fi

apply_plan <<<"$PLAN"

# Last, so the linking work is already done and reported when these speak up.
# Advisory checks (git identity, pyte, companion plugins/tools, Aikido Safe
# Chain permission offer) are extracted into scripts/check-companions.sh.
# Skipped when --no-companions is passed (useful for tests that only exercise
# linking behavior and shouldn't depend on the companion-check shim setup).
# --install-deps and --fix both forward through unchanged; either one failing
# to apply what it was explicitly asked for is still a failure.
if [[ "$NO_COMPANIONS" != "1" ]]; then
  COMPANION_ARGS=()
  [[ "$INSTALL_DEPS" == "1" ]] && COMPANION_ARGS+=(--install-deps)
  [[ "$FIX" == "1" ]] && COMPANION_ARGS+=(--fix)
  "$REPO_ROOT/scripts/check-companions.sh" ${COMPANION_ARGS[@]+"${COMPANION_ARGS[@]}"}
fi

if in_list gateway ${PLUG_INCLUDE[@]+"${PLUG_INCLUDE[@]}"}; then
  cat <<NOTE

Gateway wrapper: finish by hand (details in docs/setup.md):
  1. Add to ~/.zshrc:  source $REPO_ROOT/shell/gateway.zsh
  2. Put the gateway URL in ~/.claude/agent-config.gateway-url
  3. Store the token:  security add-generic-password -s claude-gateway -a "\$USER" -w
NOTE
fi

# Echo the selection flag back so the run is reproducible without the user
# having to remember it. Printed last so it isn't buried under the companion
# checks. Only the selection flag is repeated, not --install-deps/--fix.
if [[ -n "$SKIP_LIST" ]]; then
  printf '\nTo re-run with this feature selection:\n  ./setup.sh --skip=%s\n' "$SKIP_LIST"
elif [[ -n "$INCLUDE_LIST" ]]; then
  printf '\nTo re-run with this feature selection:\n  ./setup.sh --include=%s\n' "$INCLUDE_LIST"
fi
