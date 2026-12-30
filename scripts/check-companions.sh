#!/usr/bin/env bash
# Advisory companion checks run by setup.sh after the core symlinking is done.
# Checks: git identity, Python deps (pyte for the detached-terminal skill), and
# recommended companion plugins/tools (mattpocock-skills, anthropics/skills,
# vercel-labs react-skills, aws-core, rtk, playwright-cli, ponytail, Aikido Safe Chain
# permission offer).
#
# Policy: every companion documented in docs/companion-plugins.md gets an
# advisory check here unless its section there documents an explicit reason
# for exclusion (currently bulletproof-react-skills and
# aws-agents-for-devsecops).
#
# All checks are informational by default — they never affect the symlinks
# setup.sh created, and `./setup.sh && something-else` shouldn't break over
# any of them. --install-deps and --fix are the two explicit opt-ins that
# apply a known fix instead of just reporting it; neither ever runs as a side
# effect of a bare invocation. An explicitly requested --install-deps that
# can't install pyte, or a --fix that can't apply, is still a failure.
#
# Usage: check-companions.sh [--install-deps] [--fix]

set -euo pipefail

INSTALL_DEPS=0
FIX=0

usage() {
  cat <<'USAGE'
Usage: check-companions.sh [--install-deps] [--fix]

Advisory checks for companion tools and plugins required or recommended by the
skills this repo ships. All checks are informational by default; none affect
the symlinks setup.sh has already created. Run by setup.sh automatically; you
can also run it directly (also reachable as ./doctor.sh from the repo root).

  --install-deps   Also install a missing pyte dependency (python3 -m pip
                   install --user pyte), when the interpreter allows it, and
                   a missing playwright-cli (npm install -g @playwright/cli,
                   package.json engines.node required on PATH).
  --fix            Also apply other known fixes for a problem this script
                   detects, instead of only reporting it (currently: adding
                   "git", prettier, eslint, vitest to rtk's own exclude_commands config when rtk's
                   PreToolUse hook would otherwise break git commands inside
                   a worktree-isolated session; merging the require-worktree
                   PreToolUse hook back into ~/.claude/settings.json when
                   another tool has displaced it — see docs/companion-plugins.md;
                   removing dangling hook entries in ~/.claude/settings.json
                   and dangling symlinks in ~/.claude/skills and
                   ~/.claude/commands that point into this install; the
                   settings file is backed up to settings.json.bak-<time>
                   first; and removing @-include lines in ~/.claude/CLAUDE.md
                   and CLAUDE.personal.md whose file under this repo's claude/
                   tree is gone, backing up to <file>.bak-<time> first; and
                   setting git's core.hooksPath to scripts/hooks, for the
                   pii-cleanup pre-commit hook, when it is unset — a
                   different value is never overwritten). Never runs as a side effect of a bare invocation.
  -h, --help       Show this message and exit.

Run from inside a project, it also reports (never edits) that project's
.claude/settings.local.json allow rules that are overly broad (git push, stash,
checkout, gh pr merge), name a package manager the lockfile says is unused,
point at a vanished path or are one-off literal commands; and the worktree
count and disk use under .claude/worktrees plus whether worktree.autoPrune
(or WORKTREE_AUTO_PRUNE) is set. Only the current project is checked.

It also reports (never edits) whether the node on PATH meets package.json
engines.node, and whether mcp__terminal__run_in_terminal is in
permissions.allow in ~/.claude/settings.json (needed to launch eval runs).
It reports (never deletes) a leftover humanizer skill from the skills CLI, with
the commands to remove it.
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --install-deps) INSTALL_DEPS=1 ;;
    --fix) FIX=1 ;;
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

REPO_ROOT="$(cd -P "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Same default as setup.sh: the config dir every check below looks at.
CLAUDE_DIR="${CLAUDE_DIR:-${CLAUDE_CONFIG_DIR:-$HOME/.claude}}"
export CLAUDE_DIR

# Helpers for removing hook entries from ~/.claude/settings.json.
# shellcheck source=scripts/settings-lib.sh
source "$REPO_ROOT/scripts/settings-lib.sh"
# The hook table, for the shell-form to exec-form migration check.
# shellcheck source=scripts/plugin-hooks.sh
source "$REPO_ROOT/scripts/plugin-hooks.sh"

# --------------------------------------------------------------------------
# Runtime dependencies
#
# The detached-terminal skill's agent_term.py is `#!/usr/bin/env python3`, so
# it runs under whatever python3 is FIRST ON PATH when an agent invokes it.
# Nothing activates this repo's .venv (the one `scripts/ci.sh venv` builds for CI) on
# the skill's behalf, so a green `scripts/ci.sh check` says nothing about whether the
# skill can actually start. pyte has to be importable by the ambient
# interpreter, and setup time is the only moment that gap can surface before
# an agent hits it mid-task.
#
# One probe answers every question at once, so the interpreter is consulted
# once and the answers can't disagree with each other:
#   exe=      the interpreter that would really run the skill
#   pyte=     is the dependency importable by it
#   managed=  PEP 668 externally-managed (a plain pip install would be refused)
#   venv=     already inside a virtualenv (where `pip --user` is an error)
# --------------------------------------------------------------------------
PYTE_PROBE='import os, sys, sysconfig
try:
    import pyte  # noqa: F401
    found = "yes"
except ImportError:
    found = "no"
marker = os.path.join(sysconfig.get_path("stdlib"), "EXTERNALLY-MANAGED")
print("exe=" + sys.executable)
print("pyte=" + found)
print("managed=" + ("yes" if os.path.exists(marker) else "no"))
print("venv=" + ("yes" if sys.prefix != sys.base_prefix else "no"))
'

# Read one field out of a probe result. Empty for a field the probe never
# printed, which is also what a failed probe yields.
probe_field() {
  printf '%s\n' "$1" | sed -n "s/^$2=//p" | head -n1
}

run_probe() {
  python3 -c "$PYTE_PROBE" 2>/dev/null || true
}

report_missing_pyte() {
  local exe="$1" managed="$2"
  {
    echo
    echo "⚠ pyte is NOT installed for $exe"
    echo "  The detached-terminal skill will fail the first time an agent uses it."
    echo "  That skill runs under whatever python3 is first on PATH, so this repo's"
    echo "  .venv (scripts/ci.sh venv) does not satisfy it."
    echo
    if [[ "$managed" == "yes" ]]; then
      echo "  That interpreter is PEP 668 externally-managed, so pip will refuse to"
      echo "  install into it. Pick one:"
      echo "    - the OS package, e.g.  sudo apt install python3-pyte"
      echo "    - python3 -m pip install --user --break-system-packages pyte"
      echo "    - put an interpreter you own first on PATH, with pyte installed in it"
    else
      echo "  Install it with:"
      echo "    python3 -m pip install --user pyte"
      echo "  or re-run this script as:"
      echo "    ./setup.sh --install-deps"
    fi
    echo
  } >&2
}

install_pyte() {
  local exe="$1" managed="$2" venv="$3"
  # pip against an externally-managed interpreter fails with a wall of text
  # about PEP 668; say the useful thing instead of letting pip say the
  # confusing one.
  if [[ "$managed" == "yes" ]]; then
    report_missing_pyte "$exe" "$managed"
    echo "Not running pip: $exe is externally managed (see the options above)." >&2
    return 1
  fi

  # --user is an error inside a virtualenv ("User site-packages are not
  # visible in this virtualenv"), where the venv itself is already the
  # per-user location.
  local -a cmd=(python3 -m pip install)
  if [[ "$venv" == "no" ]]; then
    cmd+=(--user)
  fi
  cmd+=(pyte)

  echo "Installing pyte: ${cmd[*]}"
  if ! "${cmd[@]}"; then
    echo "pip install failed." >&2
    report_missing_pyte "$exe" "$managed"
    return 1
  fi

  # Trust the import, not pip's exit status: pip can succeed into a site
  # directory this interpreter doesn't actually search.
  if [[ "$(probe_field "$(run_probe)" pyte)" != "yes" ]]; then
    echo "pip reported success, but pyte still isn't importable by $exe." >&2
    report_missing_pyte "$exe" "$managed"
    return 1
  fi
  echo "✓ pyte installed and importable by $exe"
}

check_git_identity() {
  if (cd "$REPO_ROOT" && ./scripts/git-identity.sh) >/dev/null 2>&1; then
    echo "✓ git identity is configured (scripts/git-identity.sh)"
  else
    {
      echo
      echo "⚠ git identity (user.name/user.email) is not fully configured."
      echo "  Tooling that relies on scripts/git-identity.sh (e.g. an automated"
      echo "  commit) will fail loudly until this is set. Configure it with:"
      echo "    git config --global user.name \"Your Name\""
      echo "    git config --global user.email you@example.com"
      echo
    } >&2
  fi
}

# Skills that read issues or open PRs (pr-session-sweep, github-pr, gh-publish)
# fail mid-task when gh has no credentials, and a delegated session can't log
# in on its own. `gh auth status` also honours GH_TOKEN/GITHUB_TOKEN. Silent
# when gh isn't installed. Advisory only.
check_gh_auth() {
  command -v gh >/dev/null 2>&1 || return 0
  if gh auth status >/dev/null 2>&1; then
    echo "✓ gh is authenticated"
  else
    {
      echo
      echo "⚠ gh is not logged in. Skills that read issues or open PRs will fail"
      echo "  with \"run gh auth login\" (sessions they start hit the same wall)."
      echo "  Run \`gh auth login\` in your own terminal, or export GH_TOKEN."
      echo
    } >&2
  fi
}

# The opt-in pre-commit hook (scripts/hooks/pre-commit) is live only while
# core.hooksPath points at scripts/hooks. Silent outside a git checkout or when
# the hook file is absent. --fix sets it when unset, or rewrites another
# spelling of this repo's own scripts/hooks to the relative form; a value that
# resolves anywhere else is the user's and is warned about, never overwritten.
# The plain `git config` write lands in the shared .git/config, so it covers
# every worktree.
fix_hooks_path() {
  git -C "$REPO_ROOT" config core.hooksPath scripts/hooks || return 1
  echo "✓ Set core.hooksPath to scripts/hooks (pii-cleanup pre-commit hook)"
}

check_hooks_path() {
  git -C "$REPO_ROOT" rev-parse --git-dir >/dev/null 2>&1 || return 0
  [[ -f "$REPO_ROOT/scripts/hooks/pre-commit" ]] || return 0

  local current
  current="$(git -C "$REPO_ROOT" config --get core.hooksPath 2>/dev/null || true)"
  if [[ "$current" == "scripts/hooks" ]]; then
    echo "✓ core.hooksPath is scripts/hooks (pii-cleanup pre-commit hook is active)"
  elif [[ -n "$current" ]] && hooks_path_is_ours "$current"; then
    # The same directory under another spelling (usually an absolute path), so
    # the hook runs. The relative form is the one the docs and teardown use,
    # and it makes each worktree run its own checked-out copy of the hook.
    if [[ "$FIX" == "1" ]]; then
      fix_hooks_path
    else
      {
        echo
        echo "ℹ core.hooksPath is $current, which is this repo's scripts/hooks, so the"
        echo "  pii-cleanup pre-commit hook is active. './doctor.sh --fix' rewrites it to scripts/hooks."
        echo
      } >&2
    fi
  elif [[ -n "$current" ]]; then
    {
      echo
      echo "⚠ core.hooksPath is $current, not scripts/hooks, so the pii-cleanup"
      echo "  pre-commit hook is not active here. It was left alone (even with --fix);"
      echo "  change it yourself if you want the hook: git config core.hooksPath scripts/hooks"
      echo
    } >&2
  elif [[ "$FIX" == "1" ]]; then
    fix_hooks_path
  else
    {
      echo
      echo "⚠ core.hooksPath is not set, so the pii-cleanup pre-commit hook"
      echo "  (scripts/hooks/pre-commit) is not active. Run './doctor.sh --fix'"
      echo "  or: git config core.hooksPath scripts/hooks"
      echo
    } >&2
  fi
}

check_python_deps() {
  local probe have exe managed venv
  probe="$(run_probe)"
  have="$(probe_field "$probe" pyte)"

  if [[ -z "$have" ]]; then
    {
      echo
      echo "⚠ Could not run python3, so the detached-terminal skill's pyte"
      echo "  dependency could not be checked. That skill needs Python 3.10+ with"
      echo "  pyte importable by the python3 first on PATH."
      echo
    } >&2
    return 0
  fi

  exe="$(probe_field "$probe" exe)"
  managed="$(probe_field "$probe" managed)"
  venv="$(probe_field "$probe" venv)"

  if [[ "$have" == "yes" ]]; then
    echo "✓ pyte is importable by $exe — the detached-terminal skill is ready"
    return 0
  fi

  if [[ "$INSTALL_DEPS" == "1" ]]; then
    install_pyte "$exe" "$managed" "$venv"
    return
  fi

  report_missing_pyte "$exe" "$managed"
}

# Query `claude plugin list --json` for one plugin by id prefix and return a
# single word: enabled | disabled | absent | error.
#
# A grep window over raw JSON isn't safe with multiple plugins installed: an
# "enabled" line from a neighboring entry falls inside a context window and
# gets attributed to the wrong plugin (reported and reproduced in #134).
# python3 is already required elsewhere in this script, so using it here adds
# no new dependency. `if py_out=$(...)` rather than a plain assignment: under
# set -euo pipefail a plain `var="$(cmd)"` whose command exits non-zero aborts
# the script; an if-condition is the one place set -e doesn't trigger on
# failure, so this is the correct idiom, not a stylistic one.
claude_plugin_state() {
  local id_prefix="$1"
  command -v claude >/dev/null 2>&1 || {
    echo "error"
    return 0
  }
  local listing
  listing="$(claude plugin list --json 2>/dev/null)" || {
    echo "error"
    return 0
  }
  local py_out py_rc
  if py_out="$(printf '%s' "$listing" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(2)
for entry in data:
    if str(entry.get("id", "")).startswith(sys.argv[1]):
        print("enabled" if entry.get("enabled") else "disabled")
        sys.exit(0)
sys.exit(1)
' "$id_prefix" 2>/dev/null)"; then
    py_rc=0
  else
    py_rc=$?
  fi
  case "$py_rc:$py_out" in
    0:enabled) echo "enabled" ;;
    0:disabled) echo "disabled" ;;
    1:*) echo "absent" ;;
    *) echo "error" ;;
  esac
}

# Shared advisory check for a companion that is itself a `claude plugin` (its
# state comes from claude_plugin_state above), covering the enabled/disabled/
# absent message shapes that check_mattpocock_skills, check_frontend_design,
# check_aws_core, and check_ponytail used to duplicate one-for-one (#369).
# Purely informational, like each of those was: nothing in this repo depends
# on any of these plugins being installed (see README's "Recommended
# companion" section, and #132's decision to document rather than
# auto-install them) - unlike pyte or git identity, there's no --install-deps
# equivalent for any companion here, and there never should be.
#
# check_react_skills and check_rtk below stay separate functions rather than
# calls into this one: they check PATH-based tools, not `claude plugin list`
# state, so they don't fit this shape.
#
# Params:
#   id_prefix   passed to claude_plugin_state - see that function's own
#               comment for why a prefix match, not the full
#               marketplace-qualified id, is deliberate.
#   long_name   used in the ✓ installed / ℹ not-installed lines.
#   short_name  used in the ⚠ installed-but-disabled line. Equal to long_name
#               for every current companion except anthropics/skills, whose
#               long form adds "(frontend-design)".
#   plugin_id   the `claude plugin enable`/`claude plugin install` argument.
#   install_cmd remaining args (one or more): the install command line(s)
#               printed under "Install it with:" when absent.
check_companion_plugin() {
  local id_prefix="$1" long_name="$2" short_name="$3" plugin_id="$4"
  shift 4
  case "$(claude_plugin_state "$id_prefix")" in
    enabled)
      echo "✓ $long_name is installed"
      ;;
    disabled)
      {
        echo
        echo "⚠ $short_name is installed but disabled."
        echo "  Re-enable it with: claude plugin enable $plugin_id"
        echo
      } >&2
      ;;
    absent)
      {
        echo
        echo "ℹ $long_name is not installed — a recommended companion plugin, not"
        echo "  required by anything here. See README's \"Recommended companion\""
        echo "  section. Install it with:"
        local line
        for line in "$@"; do
          echo "    $line"
        done
        echo
      } >&2
      ;;
  esac
}

# Same posture as check_mattpocock_skills above: purely informational, nothing
# here depends on it, no --install-deps. Unlike mattpocock-skills/frontend-design,
# vercel-labs/agent-skills isn't a `claude plugin` at all - it distributes
# through a separate `skills` CLI (see README's "Recommended companion"
# section), so this check only fires when that CLI is already resolvable on
# PATH. It deliberately never runs `npx skills@latest` itself: that would mean
# fetching and executing a third-party package over the network on every
# setup.sh run, a materially bigger side effect than the other two checks,
# which only ever shell out to the `claude` CLI the user already has. Skills
# are matched by their SKILL.md `name:` field (vercel-react-best-practices /
# vercel-composition-patterns), not their directory name — confirmed against a
# real probe install in a scratch directory, not assumed from the README.
check_react_skills() {
  command -v skills >/dev/null 2>&1 || return 0

  local listing
  listing="$(skills ls -g --json 2>/dev/null)" || return 0

  local state rc
  if state="$(printf '%s' "$listing" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(2)
names = {str(e.get("name", "")) for e in data}
wanted = {"vercel-react-best-practices", "vercel-composition-patterns"}
missing = wanted - names
if not missing:
    print("installed")
elif missing == wanted:
    print("absent")
else:
    print("partial:" + ",".join(sorted(missing)))
sys.exit(0)
' 2>/dev/null)"; then
    rc=0
  else
    rc=$?
  fi

  case "$rc:$state" in
    0:installed)
      echo "✓ vercel-labs react-skills (react-best-practices, composition-patterns) installed"
      ;;
    0:absent)
      {
        echo
        echo "ℹ vercel-labs react-best-practices/composition-patterns are not installed —"
        echo "  a recommended companion, not required by anything here. See README's"
        echo "  \"Recommended companion\" section. Install them with:"
        echo "    skills add vercel-labs/agent-skills --agent claude-code -g \\"
        echo "      --skill vercel-react-best-practices vercel-composition-patterns"
        echo
      } >&2
      ;;
    0:partial:*)
      {
        echo
        echo "⚠ Only one of vercel-react-best-practices/vercel-composition-patterns is"
        echo "  installed (missing: ${state#partial:}). Install the other with the same"
        echo "  command as above, naming just the missing skill."
        echo
      } >&2
      ;;
    *)
      return 0
      ;;
  esac
}

# Same posture as check_mattpocock_skills above: purely informational, nothing
# here depends on it, no --install-deps. Unlike the plugin-based checks above,
# rtk-ai/rtk (see README's "Recommended companion" section) is a bare CLI, not
# a `claude plugin` or a `skills` CLI entry, so this only checks whether the
# `rtk` binary itself is on PATH - it has no way to introspect whether
# `rtk init --global`'s hook is actually active, and doesn't try to. It
# deliberately never runs the installer or `rtk init --global` itself: the
# installer is a fetch-and-execute install (curl | sh, or the Homebrew tap),
# and `rtk init --global` writes a PreToolUse hook into Claude Code's own
# settings plus shell rc files - both need to be asked for explicitly, not run
# as a side effect of every setup.sh invocation (same reasoning as
# check_react_skills declining to run `npx skills@latest` on its own).
check_rtk() {
  if command -v rtk >/dev/null 2>&1; then
    echo "✓ rtk is installed (run 'rtk init --show' to check whether its token-compression hook is active)"
    check_rtk_git_exclusion
    return 0
  fi

  {
    echo
    echo "ℹ rtk (token compression for Bash tool output) is not installed — a"
    echo "  recommended companion, not required by anything here. See README's"
    echo "  \"Recommended companion\" section. Install it with:"
    echo "    brew install rtk-ai/tap/rtk"
    echo "  then review and run 'rtk init --global' yourself to activate the hook -"
    echo "  it edits Claude Code's own hook settings and your shell rc files, so"
    echo "  this script won't run it for you."
    echo
  } >&2
}

# Shared parser for rtk's own config.toml, used by both the read-only check
# and the fix below — one implementation so they can't silently disagree
# with each other (an earlier version used a separate awk/grep heuristic for
# the check and a separate single-line regex for the fix; a reviewer
# correctly pointed out the check side false-"excluded" on a commented-out
# `# exclude_commands = [...]` line, and neither side handled a value that
# wraps onto more than one line).
#
# Scans line-by-line tracking the current top-level [section] (a fully
# commented-out line, including a commented section header, is skipped
# rather than parsed), and once inside [hooks], locates the exclude_commands
# key and accumulates its value across as many lines as it takes to reach
# the closing "]" — so a multi-line array is read correctly, not just a
# single-line one. Still not a real TOML parser (no escaped brackets inside
# a quoted entry, no inline "# comment" after a value on the same line), but
# closes the two concrete false-negatives above; good enough for an advisory
# check, consistent with this repo not carrying a TOML-parsing dependency
# anywhere else.
#
# Reads RTK_CONFIG_PATH and RTK_PARSE_MODE from the environment:
#   RTK_VERIFY_COMMANDS    Comma list of extra commands to exclude, besides
#                          "git" (set below).
#   RTK_PARSE_MODE=check  Prints "no" if "git" is missing from the array
#                          (including when exclude_commands isn't present
#                          under [hooks] at all), "partial" if git is there
#                          but a verification command isn't, else "yes".
#                          Always exits 0; the file is never modified.
#   RTK_PARSE_MODE=fix     Appends the missing entries to the array in place
#                          and prints "fixed", or prints "noop" if none are
#                          missing. Exits 1 (no output) if exclude_commands
#                          isn't present under [hooks] to append to.
# Passed via `-c` (like claude_plugin_state's own python3 call above) rather
# than piped to stdin: a test's fake python3 (shim_python3 in
# scripts/tests/helpers.bash) only recognizes -c/-m and forwards to the real
# interpreter, so a bare heredoc-to-stdin call would be swallowed by that
# shim during check-companions.bats's rtk tests.
RTK_HOOKS_PARSER=$(
  cat <<'PYEOF'
import os, re, sys

path = os.environ["RTK_CONFIG_PATH"]
mode = os.environ["RTK_PARSE_MODE"]

with open(path) as f:
    lines = f.readlines()

in_hooks = False
start = end = None
raw = ""
i = 0
while i < len(lines):
    line = lines[i]
    stripped = line.strip()
    if stripped.startswith("#"):
        i += 1
        continue
    if stripped.startswith("[") and stripped.endswith("]") and "=" not in stripped:
        in_hooks = stripped == "[hooks]"
        i += 1
        continue
    if in_hooks and start is None:
        m = re.match(r'^(\s*exclude_commands\s*=\s*)(.*)$', line.rstrip("\n"))
        if m:
            start = i
            rest = m.group(2)
            if "]" in rest:
                raw, end = rest[: rest.index("]") + 1], i
            else:
                raw = rest
                j = i + 1
                while j < len(lines):
                    if lines[j].strip().startswith("#"):
                        j += 1
                        continue
                    if "]" in lines[j]:
                        raw += lines[j][: lines[j].index("]") + 1]
                        end = j
                        break
                    raw += lines[j]
                    j += 1
            i = (end if end is not None else j) + 1
            continue
    i += 1

if start is None:
    if mode == "check":
        print("no")
        sys.exit(0)
    sys.exit(1)  # fix: nothing to append "git" to

inner = raw.strip()
inner = inner[1:] if inner.startswith("[") else inner
inner = inner[:-1] if inner.endswith("]") else inner
entries = [e.strip().strip("\"'") for e in inner.split(",") if e.strip()]
has_git = "git" in entries
# git is required; the rest are verification commands whose condensed output
# can hide a failure signal (advisory). Appended in this order by fix mode.
wanted = ["git"] + [w for w in os.environ.get("RTK_VERIFY_COMMANDS", "").split(",") if w]
missing = [w for w in wanted if w not in entries]

if mode == "check":
    print("no" if not has_git else "partial" if missing else "yes")
    sys.exit(0)

# mode == fix
if not missing:
    print("noop")
    sys.exit(0)

entries.extend(missing)
new_array = "[" + ", ".join('"{}"'.format(e) for e in entries) + "]"
prefix = re.match(r'^(\s*exclude_commands\s*=\s*)', lines[start]).group(1)
lines[start : end + 1] = [prefix + new_array + "\n"]
with open(path, "w") as f:
    f.writelines(lines)
print("fixed")
PYEOF
)

# Verification commands that gate a push. rtk condenses output and can swallow
# a failure signal (a falsely passing `npx prettier --check` once let a CI
# format failure through), so --fix excludes them from rewriting too. Verified
# (rtk 0.50.0): exclude_commands also covers the `npx`/`pnpm exec` forms.
RTK_VERIFY_COMMANDS="prettier,eslint,vitest"
export RTK_VERIFY_COMMANDS

# rtk_config_git_excluded CFG
#   Prints "yes"/"partial"/"no" — see RTK_HOOKS_PARSER's RTK_PARSE_MODE=check contract
#   above. CFG must already exist; callers check that first.
rtk_config_git_excluded() {
  RTK_CONFIG_PATH="$1" RTK_PARSE_MODE=check python3 -c "$RTK_HOOKS_PARSER"
}

# Applies the fix check_rtk_git_exclusion (below) reports: adds "git" to
# rtk's own [hooks].exclude_commands in its config.toml, via RTK_HOOKS_PARSER
# above. Only reached behind an explicit --fix — this is the one place in
# this script that edits a companion tool's own persistent config rather
# than this repo's, gated the same way install_pyte is gated behind
# --install-deps: never as a side effect of a bare invocation.
fix_rtk_git_exclusion() {
  local cfg="$1"

  if [[ ! -f "$cfg" ]]; then
    echo "rtk hasn't created its config file yet ($cfg doesn't exist)." >&2
    echo "  Run 'rtk config --create' first, then re-run with --fix." >&2
    return 1
  fi

  local result
  if ! result="$(RTK_CONFIG_PATH="$cfg" RTK_PARSE_MODE=fix python3 -c "$RTK_HOOKS_PARSER")"; then
    echo "Could not automatically edit $cfg — no exclude_commands line found" >&2
    echo "  under [hooks]. Add \"git\" to it yourself; see" >&2
    echo "  docs/companion-plugins.md's rtk section." >&2
    return 1
  fi
  [[ "$result" == "noop" ]] && return 0

  echo "✓ Added git, ${RTK_VERIFY_COMMANDS//,/, } to rtk's exclude_commands in $cfg"
  echo "  Verify with:"
  echo "    echo '{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"git status\"}}' | rtk hook claude"
  echo "  (empty output means git is no longer being rewritten)"
}

# Confirmed conflict (docs/companion-plugins.md's rtk section has the full story):
# once rtk's PreToolUse hook is active, it rewrites every `git ...` Bash command
# into `rtk git ...`. Claude Code's own worktree-isolation safety net can no
# longer recognize the rewritten command as git and refuses to run ANY git
# command inside an EnterWorktree session (the main checkout is unaffected).
# rtk's own [hooks].exclude_commands config is the supported way to stop it
# rewriting a given command. Without --fix this only warns when "git" is
# missing from that list — same posture as the rest of this file: never edit
# a companion tool's own config as a side effect of setup.sh unless asked.
# `rtk config` always prints "Config: <path>" as its first line, so the path
# is read from there rather than guessed per-platform (macOS vs. XDG). A
# path rtk reports but hasn't actually created yet (before `rtk config
# --create` has ever run) still means git is unexcluded — rtk's own default
# config doesn't exclude it — so that case warns too, rather than being
# silently skipped just because nothing exists there yet.
check_rtk_git_exclusion() {
  local cfg
  cfg="$(rtk config 2>/dev/null | sed -n 's/^Config: //p')"
  [[ -n "$cfg" ]] || return 0

  if [[ ! -f "$cfg" ]]; then
    if [[ "$FIX" == "1" ]]; then
      fix_rtk_git_exclusion "$cfg"
      return
    fi
    {
      echo
      echo "⚠ rtk hasn't created its config file yet ($cfg doesn't exist),"
      echo "  so it's still using its built-in defaults — which do NOT exclude"
      echo "  git, so 'git ...' Bash commands get rewritten into 'rtk git ...'"
      echo "  and Claude Code's worktree-isolation check can't recognize them"
      echo "  (blocks ALL git commands inside any EnterWorktree session; the"
      echo "  main checkout is unaffected). Run:"
      echo "    rtk config --create"
      echo "  then add \"git\" to exclude_commands under [hooks], or re-run"
      echo "  this script with --fix once that file exists."
      echo
    } >&2
    return 0
  fi

  local state
  state="$(rtk_config_git_excluded "$cfg")"
  [[ "$state" == "yes" ]] && return 0

  if [[ "$state" == "partial" && "$FIX" != "1" ]]; then
    {
      echo
      echo "⚠ rtk may condense the output of ${RTK_VERIFY_COMMANDS//,/, } and hide a"
      echo "  failure (a false pass once reached CI). Add them to exclude_commands"
      echo "  under [hooks] in $cfg, or re-run this script with --fix."
      echo
    } >&2
    return 0
  fi

  if [[ "$FIX" == "1" ]]; then
    fix_rtk_git_exclusion "$cfg"
    return
  fi

  {
    echo
    echo "⚠ rtk rewrites 'git ...' Bash commands into 'rtk git ...', and Claude"
    echo "  Code's own worktree-isolation check can't recognize the rewritten"
    echo "  command as git — this blocks ALL git commands inside any"
    echo "  EnterWorktree session (works fine in the main checkout). See"
    echo "  docs/companion-plugins.md's rtk section for the full story. Fix: add"
    echo "  \"git\" to exclude_commands under [hooks] in:"
    echo "    $cfg"
    echo "  Then verify with:"
    echo "    echo '{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"git status\"}}' | rtk hook claude"
    echo "  (empty output means git is no longer being rewritten)"
    echo "  Or re-run this script with --fix to apply it automatically."
    echo
  } >&2
}

# Python script: reads ~/.claude/settings.json and reports whether the
# require-worktree PreToolUse hook is registered. Prints one of:
#   present       — hook found in an Edit|Write group
#   group-missing — no Edit|Write PreToolUse group exists at all
#   hook-missing  — group exists but our hook command is absent
#   file-missing  — settings.json absent or unreadable
# Called from check_require_worktree_hook below.
WORKTREE_HOOK_STATE_SCRIPT=$(
  cat <<'PYEOF'
import json, os, sys

claude_dir = os.environ["CLAUDE_DIR"]
hook_path = claude_dir + "/skills/worktree-core/scripts/ts/require-worktree-hook.ts"
settings_path = claude_dir + "/settings.json"

if not os.path.isfile(settings_path):
    print("file-missing")
    sys.exit(0)

try:
    with open(settings_path) as f:
        data = json.load(f)
except Exception:
    print("file-missing")
    sys.exit(0)

pre_tool_use = data.get("hooks", {}).get("PreToolUse", [])

group = None
for entry in pre_tool_use:
    if isinstance(entry, dict) and entry.get("matcher") == "Edit|Write":
        group = entry
        break

if group is None:
    print("group-missing")
    sys.exit(0)

def hook_text(h):
    # Shell form keeps the path in "command"; exec form keeps it in "args".
    if not isinstance(h, dict):
        return str(h)
    return " ".join([h.get("command", "")] + [str(a) for a in h.get("args", [])])

for h in group.get("hooks", []):
    if hook_path in hook_text(h):
        print("present")
        sys.exit(0)

print("hook-missing")
PYEOF
)

# Python script: merges the require-worktree hook into ~/.claude/settings.json.
# Finds or creates the Edit|Write PreToolUse group and ADDs the hook entry to
# its hooks array without disturbing any other PreToolUse entries or matchers.
# Prints "fixed" on success, "noop" if already present. Exits 1 on error.
# Called from fix_require_worktree_hook below.
WORKTREE_HOOK_FIX_SCRIPT=$(
  cat <<'PYEOF'
import json, os, sys

claude_dir = os.environ["CLAUDE_DIR"]
hook_path = claude_dir + "/skills/worktree-core/scripts/ts/require-worktree-hook.ts"
settings_path = claude_dir + "/settings.json"

with open(settings_path) as f:
    data = json.load(f)

hooks = data.setdefault("hooks", {})
pre_tool_use = hooks.setdefault("PreToolUse", [])

# Find or create the Edit|Write group
group = None
for entry in pre_tool_use:
    if isinstance(entry, dict) and entry.get("matcher") == "Edit|Write":
        group = entry
        break

if group is None:
    group = {"matcher": "Edit|Write", "hooks": []}
    pre_tool_use.append(group)

hook_list = group.setdefault("hooks", [])

# Drop the retired .sh shim entry (removed in #441 phase 6) so it cannot dangle
legacy = "/git-worktree-usage/scripts/require-worktree-hook.sh"
hook_list[:] = [h for h in hook_list
                if legacy not in (h.get("command", "") if isinstance(h, dict) else str(h))]

# No-op if already present, in either form (a shell-form entry is migrated by
# check_shell_form_hooks, not here)
for h in hook_list:
    text = " ".join([h.get("command", "")] + [str(a) for a in h.get("args", [])]) \
        if isinstance(h, dict) else str(h)
    if hook_path in text:
        print("noop")
        sys.exit(0)

# Add the hook in exec form, preserving all existing entries in this group
hook_list.append({"type": "command", "command": "node", "args": [hook_path]})

with open(settings_path, "w") as f:
    json.dump(data, f, indent=2)
    f.write("\n")

print("fixed")
PYEOF
)

# Applies the fix check_require_worktree_hook reports: merges the require-worktree
# hook entry back into the Edit|Write PreToolUse group in ~/.claude/settings.json.
# Uses WORKTREE_HOOK_FIX_SCRIPT above. Only reached behind an explicit --fix.
fix_require_worktree_hook() {
  local settings="$CLAUDE_DIR/settings.json"
  if [[ ! -f "$settings" ]]; then
    {
      echo "Cannot apply fix: $settings does not exist."
      echo "  Run 'claude' once to initialize it, then re-run with --fix."
    } >&2
    return 1
  fi

  local result
  if ! result="$(python3 -c "$WORKTREE_HOOK_FIX_SCRIPT" 2>&1)"; then
    echo "Could not edit $settings: $result" >&2
    return 1
  fi
  [[ "$result" == "noop" ]] && return 0

  echo "✓ Added require-worktree hook to $settings"
  echo "  (Edit|Write PreToolUse group updated; existing hooks preserved)"
  check_worktree_enforce
}

# Checks whether require-worktree-hook.ts is registered in ~/.claude/settings.json
# under a PreToolUse entry with matcher "Edit|Write". This hook can be displaced
# when another tool (e.g. rtk init --global) rewrites the PreToolUse array.
# Detects: present / group-missing / hook-missing / file-missing states.
# --fix: merges the hook back without replacing or disturbing other hook entries.
# Skips entirely when the worktree-core plugin is not linked (check_convention_deps
# will flag that separately).
check_require_worktree_hook() {
  local hook_script="$CLAUDE_DIR/skills/worktree-core/scripts/ts/require-worktree-hook.ts"
  # Plugin not linked — check_convention_deps will surface that
  [[ -f "$hook_script" ]] || return 0

  local state
  state="$(python3 -c "$WORKTREE_HOOK_STATE_SCRIPT" 2>/dev/null)" || state="file-missing"

  case "$state" in
    present)
      echo "✓ require-worktree hook is registered in ~/.claude/settings.json"
      check_worktree_enforce
      ;;
    file-missing)
      {
        echo
        echo "⚠ ~/.claude/settings.json is absent or unreadable — cannot verify"
        echo "  the require-worktree PreToolUse hook registration."
        echo
      } >&2
      ;;
    group-missing)
      if [[ "$FIX" == "1" ]]; then
        fix_require_worktree_hook
        return
      fi
      {
        echo
        echo "⚠ The Edit|Write PreToolUse group is missing from ~/.claude/settings.json."
        echo "  Another tool (e.g. 'rtk init --global') may have rewritten the"
        echo "  PreToolUse array and displaced the require-worktree hook entirely."
        echo "  Hook path: $hook_script"
        echo "  Re-run with --fix to merge it back without disturbing other hooks."
        echo
      } >&2
      ;;
    hook-missing)
      if [[ "$FIX" == "1" ]]; then
        fix_require_worktree_hook
        return
      fi
      {
        echo
        echo "⚠ An Edit|Write PreToolUse group exists in ~/.claude/settings.json but"
        echo "  the require-worktree hook is not in it. Another tool may have displaced"
        echo "  it while rewriting that hook group."
        echo "  Hook path: $hook_script"
        echo "  Re-run with --fix to merge it back without disturbing other hooks."
        echo
      } >&2
      ;;
  esac
}

# Advisory only — no --fix (per-project config is a deliberate opt-in choice).
# Checks whether worktree.enforce is set (and not "off") in the current
# project's .claude/settings.json. Called from check_require_worktree_hook
# when the hook is present or just fixed, so the user sees at a glance whether
# enforcement is actually active for this project.
check_worktree_enforce() {
  local project_settings="${PWD}/.claude/settings.json"

  local enforce_val=""
  if [[ -f "$project_settings" ]]; then
    if command -v jq >/dev/null 2>&1; then
      enforce_val="$(jq -r '.worktree.enforce // empty' "$project_settings" 2>/dev/null)"
    else
      enforce_val="$(python3 -c "
import json, sys
try:
    with open(sys.argv[1]) as f:
        d = json.load(f)
    v = d.get('worktree', {}).get('enforce', '')
    print(v if v else '', end='')
except Exception:
    pass
" "$project_settings" 2>/dev/null)"
    fi
  fi

  if [[ -n "$enforce_val" && "$enforce_val" != "off" ]]; then
    echo "✓ worktree.enforce = \"$enforce_val\" in ${PWD}/.claude/settings.json"
    return 0
  fi

  {
    echo
    echo "ℹ require-worktree hook is wired but inactive for this project."
    echo "  The hook reads 'worktree.enforce' from each project's .claude/settings.json."
    echo "  Add it to any project you want protected:"
    echo "    {\"worktree\": {\"enforce\": \"block\"}}"
    echo "  Or set WORKTREE_ENFORCE=block as a session-level env override."
    echo
  } >&2
}

# Advisory only — no --fix. Lists conventions in claude/conventions/ that are
# opt-in (not in DEFAULT_ENABLED) and not yet @-included in either CLAUDE.md
# file. Gives the user a quick inventory of what's available to enable.
check_available_conventions() {
  local conventions_dir="$REPO_ROOT/claude/conventions"
  local default_enabled_file="$conventions_dir/DEFAULT_ENABLED"

  [[ -d "$conventions_dir" ]] || return 0
  [[ -f "$default_enabled_file" ]] || return 0

  # Collect default-enabled convention filenames
  local -a default_enabled=()
  local line
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%%#*}"
    line="${line## }"
    line="${line%% }"
    [[ -n "$line" ]] && default_enabled+=("$line")
  done <"$default_enabled_file"

  # Collect currently @-included conventions from both CLAUDE.md files
  local -a included=()
  local f
  for f in "$CLAUDE_DIR/CLAUDE.md" "$CLAUDE_DIR/CLAUDE.personal.md"; do
    [[ -f "$f" ]] || continue
    while IFS= read -r line || [[ -n "$line" ]]; do
      if [[ "$line" =~ ^@${conventions_dir}/([^/]+\.md)$ ]]; then
        included+=("${BASH_REMATCH[1]}")
      fi
    done <"$f"
  done

  # Find opt-in conventions (all .md files not in DEFAULT_ENABLED, not README.md)
  # that are not already included
  local -a available=()
  local fname is_default is_included
  for fname in "$conventions_dir"/*.md; do
    [[ -f "$fname" ]] || continue
    fname="$(basename "$fname")"
    [[ "$fname" == "README.md" ]] && continue

    is_default=0
    [[ ${#default_enabled[@]} -gt 0 ]] && for d in "${default_enabled[@]}"; do
      [[ "$d" == "$fname" ]] && is_default=1 && break
    done
    [[ "$is_default" == 1 ]] && continue

    is_included=0
    [[ ${#included[@]} -gt 0 ]] && for i in "${included[@]}"; do
      [[ "$i" == "$fname" ]] && is_included=1 && break
    done
    [[ "$is_included" == 1 ]] && continue

    available+=("$fname")
  done

  [[ ${#available[@]} -eq 0 ]] && return 0

  {
    echo
    echo "ℹ ${#available[@]} opt-in convention(s) available but not enabled:"
    for fname in "${available[@]}"; do
      echo "    $fname"
    done
    echo "  Enable any with (remembered across runs and upgrades):"
    echo "    ./setup.sh --include=<name>   (name without .md)"
    echo
  } >&2
}

# Check that every convention the user has opted into (via DEFAULT_ENABLED or
# CLAUDE.personal.md) has its required plugin(s) linked under ~/.claude/skills/.
# The dep map lives in claude/conventions/CONVENTION_DEPS: one line per
# convention, value is a pipe-separated list of alternatives (any one satisfies
# the dep). Warnings match the ⚠ advisory style used throughout this script.
check_convention_deps() {
  local deps_file="$REPO_ROOT/claude/conventions/CONVENTION_DEPS"
  [[ -f "$deps_file" ]] || return 0

  # Collect every convention filename currently @-included in either CLAUDE.md
  # file. Lines look like: @/path/to/agent-config/claude/conventions/foo.md
  local included_conventions=()
  local f line
  for f in "$CLAUDE_DIR/CLAUDE.md" "$CLAUDE_DIR/CLAUDE.personal.md"; do
    [[ -f "$f" ]] || continue
    while IFS= read -r line || [[ -n "$line" ]]; do
      # Match @<REPO_ROOT>/claude/conventions/<name>.md only — not a same-named
      # convention from a different repository.
      if [[ "$line" =~ ^@${REPO_ROOT}/claude/conventions/([^/]+\.md)$ ]]; then
        included_conventions+=("${BASH_REMATCH[1]}")
      fi
    done <"$f"
  done

  [[ ${#included_conventions[@]} -eq 0 ]] && return 0

  # For each convention that has a dep entry, check whether at least one
  # of the required plugins is linked under ~/.claude/skills/.
  local convention dep_spec plugin satisfied
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%%#*}"
    line="${line## }"
    line="${line%% }"
    [[ -n "$line" ]] || continue

    convention="${line%%:*}"
    dep_spec="${line#*:}"
    [[ -n "$convention" && -n "$dep_spec" ]] || continue

    # Is this convention currently included?
    local is_included=0
    for f in "${included_conventions[@]}"; do
      [[ "$f" == "$convention" ]] && is_included=1 && break
    done
    [[ "$is_included" == 1 ]] || continue

    # Is at least one of the required plugins linked?
    satisfied=0
    IFS='|' read -r -a plugins <<<"$dep_spec"
    for plugin in "${plugins[@]}"; do
      # -L: is a symlink; -e: target exists (rules out dangling links)
      [[ -L "$CLAUDE_DIR/skills/$plugin" && -e "$CLAUDE_DIR/skills/$plugin" ]] && satisfied=1 && break
    done

    if [[ "$satisfied" == 0 ]]; then
      {
        echo
        echo "⚠ Convention $convention is active but its required plugin is not linked."
        echo "  This convention directs Claude to load a skill from: ${dep_spec//|/ or }"
        echo "  but none of those plugins are linked under ~/.claude/skills/."
        echo "  Re-run setup.sh without --include/--skip restrictions, or add one of"
        echo "  these plugins explicitly:"
        IFS='|' read -r -a plugins <<<"$dep_spec"
        for plugin in "${plugins[@]}"; do
          echo "    ./setup.sh --include=$plugin"
        done
        echo
      } >&2
    fi
  done <"$deps_file"
}

# Playwright CLI (@playwright/cli): a hard dependency. Browser tasks go through
# the playwright-cli skill (see claude/conventions/prefer-real-chrome.md), so a
# missing CLI fails this check. The fix is named in the failure message; the
# install itself stays opt-in via --install-deps. The `playwright` npm package
# is deliberately not checked: it is a per-project dependency and this script
# runs in the repo, not the project.
# --install-deps installs the CLI (npm install -g) the same opt-in way it
# installs pyte; it never installs the skill, which the user chooses to place
# globally or per project.
install_playwright_cli() {
  local node_ver range want_maj want_min
  command -v npm >/dev/null 2>&1 || {
    echo "Not installing @playwright/cli: npm is not on PATH." >&2
    return 1
  }
  # The floor is package.json engines.node (see engines_floor); no floor, no gate.
  if read -r range want_maj want_min < <(engines_floor); then
    node_ver="$(node -p 'process.versions.node' 2>/dev/null || echo 0.0.0)"
    if ! node_at_least "$node_ver" "$want_maj" "$want_min"; then
      echo "Not installing @playwright/cli: node on PATH is v$node_ver, this repo needs Node $range (package.json engines.node)." >&2
      echo "  Put a matching Node first on PATH (e.g. nvm use) and re-run." >&2
      return 1
    fi
  fi
  echo "Installing @playwright/cli: npm install -g @playwright/cli@latest"
  npm install -g @playwright/cli@latest || {
    echo "npm install failed." >&2
    return 1
  }
  command -v playwright-cli >/dev/null 2>&1 || {
    echo "npm reported success, but playwright-cli is not on PATH." >&2
    return 1
  }
  echo "✓ @playwright/cli installed"
}

check_playwright_cli() {
  if ! command -v playwright-cli >/dev/null 2>&1; then
    if [[ "$INSTALL_DEPS" == "1" ]]; then
      install_playwright_cli || return 1
    else
      {
        echo
        echo "✗ playwright-cli (@playwright/cli) is not installed — it is required for browser tasks."
        echo "  Install it with:"
        echo "    npm install -g @playwright/cli@latest"
        echo "  or re-run this script as: ./setup.sh --install-deps"
        echo
      } >&2
      return 1
    fi
  fi
  echo "✓ playwright-cli is installed ($(playwright-cli --version 2>/dev/null || echo "version unknown"))"
  if [[ ! -e "$CLAUDE_DIR/skills/playwright-cli/SKILL.md" ]]; then
    {
      echo
      echo "ℹ The official playwright-cli skill is not installed globally. Install it with:"
      echo "    playwright-cli install --skills -g"
      echo "  (without -g it is installed into the current project's .claude/skills)."
      echo "  Re-run after each @playwright/cli update to refresh it."
      echo
    } >&2
  fi
}

# --------------------------------------------------------------------------
# Dangling entries
#
# Finds leftovers from things this install used to own: hook commands in
# ~/.claude/settings.json whose script file is gone, and symlinks in
# ~/.claude/skills and ~/.claude/commands whose target is gone. Ownership is
# deliberately narrow, so foreign entries are never touched: a hook counts
# only if a path in its command sits under ~/.claude/skills, ~/.claude/commands,
# or this repo (or its main checkout), and a symlink only if its target sits
# under this repo, its main checkout, or ~/.claude/plugins. A hook command with
# no such path (e.g. `rtk hook claude`) is skipped.
# Prints one tab-separated line per finding: "hook EVENT COMMAND ARGS_JSON"
# (ARGS_JSON empty for a shell-form hook) or "link PATH TARGET".
# --------------------------------------------------------------------------
DANGLING_SCRIPT=$(
  cat <<'PYEOF'
import json, os, shlex

home, repo = os.environ["HOME"], os.environ["REPO"]
claude_dir = os.environ["CLAUDE_DIR"]
roots = [repo]
if os.environ.get("MAIN_ROOT"):
    roots.append(os.environ["MAIN_ROOT"])
hook_roots = roots + [claude_dir + "/skills", claude_dir + "/commands"]
link_roots = roots + [claude_dir + "/plugins"]

def under(path, rs):
    path = os.path.normpath(path)
    return any(path == r or path.startswith(r.rstrip("/") + "/") for r in rs)

try:
    with open(claude_dir + "/settings.json") as f:
        hooks = json.load(f).get("hooks", {})
except Exception:
    hooks = {}
for event, entries in hooks.items():
    for entry in entries if isinstance(entries, list) else []:
        for h in entry.get("hooks", []) if isinstance(entry, dict) else []:
            cmd = h.get("command", "") if isinstance(h, dict) else ""
            args = h.get("args") if isinstance(h, dict) else None
            if isinstance(args, list):
                # Exec form: the command and each arg are literal, no shell.
                tokens = [cmd] + [str(a) for a in args]
            else:
                try:
                    tokens = shlex.split(cmd)
                except ValueError:
                    continue
            for t in tokens:
                t = os.path.expandvars(os.path.expanduser(t))
                if t.startswith("/") and under(t, hook_roots) and not os.path.exists(t):
                    print("hook\t%s\t%s\t%s" % (event, cmd,
                          json.dumps(args) if isinstance(args, list) else ""))
                    break

for d in ("skills", "commands"):
    base = os.path.join(claude_dir, d)
    if not os.path.isdir(base):
        continue
    for name in sorted(os.listdir(base)):
        p = os.path.join(base, name)
        if os.path.islink(p) and not os.path.exists(p):
            raw = os.readlink(p)
            t = raw if os.path.isabs(raw) else os.path.join(base, raw)
            if under(t, link_roots):
                print("link\t%s\t%s" % (p, raw))
PYEOF
)

check_dangling() {
  if ! command -v python3 >/dev/null 2>&1; then
    echo "⚠ python3 not found — skipping the dangling-entry check" >&2
    return 0
  fi
  local main_root="" common settings="$CLAUDE_DIR/settings.json"
  if common="$(git -C "$REPO_ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"; then
    main_root="$(dirname "$common")"
  fi

  local findings
  findings="$(REPO="$REPO_ROOT" MAIN_ROOT="$main_root" python3 -c "$DANGLING_SCRIPT")" || {
    echo "⚠ the dangling-entry check failed to run" >&2
    return 0
  }
  if [[ -z "$findings" ]]; then
    echo "✓ no dangling hook entries or symlinks in ~/.claude"
    return 0
  fi

  local kind a b c backed_up=0 ts
  while IFS=$'\t' read -r kind a b c; do
    if [[ "$FIX" != "1" ]]; then
      if [[ "$kind" == "hook" ]]; then
        echo "⚠ dangling $a hook in $settings (script no longer exists): $b${c:+ $c}" >&2
      else
        echo "⚠ dangling symlink (target no longer exists): $a -> $b" >&2
      fi
      continue
    fi
    if [[ "$kind" == "hook" ]]; then
      if [[ "$backed_up" == 0 ]]; then
        ts="$(date +%Y%m%d%H%M%S)"
        if cp "$settings" "$settings.bak-$ts"; then
          echo "Backed up $settings to $settings.bak-$ts"
          backed_up=1
        else
          echo "⚠ could not back up $settings; not removing dangling hooks" >&2
          backed_up=-1
        fi
      fi
      [[ "$backed_up" == 1 ]] || continue
      echo "Removing dangling $a hook: $b${c:+ $c}"
      ensure_hook_deregistered "$a" "$b" "$settings" "$c"
    else
      rm "$a"
      echo "Removed dangling symlink: $a -> $b"
    fi
  done <<<"$findings"
  if [[ "$FIX" != "1" ]]; then
    echo "  Run './doctor.sh --fix' to remove them." >&2
  fi
}

# --------------------------------------------------------------------------
# Shell-form hook entries
#
# Setup registers each hook in exec form (command "node" plus args), which
# needs no shell quoting (https://code.claude.com/docs/en/hooks#exec-form-and-shell-form).
# Earlier versions wrote the shell form `node "<path>"`; setup migrates those
# on its next run, and this check reports (and with --fix rewrites in place,
# after a timestamped backup) any that remain. Only entries matching this
# repo's hook table exactly are touched.
# --------------------------------------------------------------------------
check_shell_form_hooks() {
  local settings="$CLAUDE_DIR/settings.json" i rc found=0 backed_up=0 ts
  [[ -f "$settings" ]] || return 0
  command -v python3 >/dev/null 2>&1 || return 0
  for i in "${!PLUGIN_HOOK_EVENTS[@]}"; do
    rc=0
    hook_registration_state "${PLUGIN_HOOK_EVENTS[$i]}" "${PLUGIN_HOOK_SHELL_CMDS[$i]}" "$settings" || rc=$?
    [[ "$rc" == 0 ]] || continue
    found=1
    if [[ "$FIX" != "1" ]]; then
      echo "⚠ shell-form ${PLUGIN_HOOK_EVENTS[$i]} hook in $settings (exec form preferred): ${PLUGIN_HOOK_SHELL_CMDS[$i]}" >&2
      continue
    fi
    if [[ "$backed_up" == 0 ]]; then
      ts="$(date +%Y%m%d%H%M%S)"
      if cp "$settings" "$settings.bak-$ts"; then
        echo "Backed up $settings to $settings.bak-$ts"
        backed_up=1
      else
        echo "⚠ could not back up $settings; not migrating shell-form hooks" >&2
        backed_up=-1
      fi
    fi
    [[ "$backed_up" == 1 ]] || continue
    migrate_hook_to_exec_form "${PLUGIN_HOOK_EVENTS[$i]}" "${PLUGIN_HOOK_SHELL_CMDS[$i]}" \
      "${PLUGIN_HOOK_CMDS[$i]}" "${PLUGIN_HOOK_ARGS_JSON[$i]}" "$settings"
  done
  if [[ "$found" == 0 ]]; then
    echo "✓ no shell-form hook entries in $settings"
  elif [[ "$FIX" != "1" ]]; then
    echo "  Run './doctor.sh --fix' (or re-run setup.sh) to rewrite them." >&2
  fi
}

# --------------------------------------------------------------------------
# Dangling @-includes
#
# Scans ~/.claude/CLAUDE.md and ~/.claude/CLAUDE.personal.md (only these two;
# nested includes are not followed) for `@path` lines whose file is gone.
# Ownership is narrow: a missing absolute path under this repo's claude/ tree
# (or its main checkout's) is ours -- reported, and removed by --fix after a
# timestamped backup. Any other missing include (relative like `@RTK.md`, or
# outside the repo) is only warned about, never removed.
# --------------------------------------------------------------------------
check_dangling_includes() {
  local roots=("$REPO_ROOT/claude/") common
  if common="$(git -C "$REPO_ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"; then
    roots+=("$(dirname "$common")/claude/")
  fi
  local found=0 name file lineno raw path base r owned note ts drop dir target tmp
  for name in CLAUDE.md CLAUDE.personal.md; do
    file="$CLAUDE_DIR/$name"
    [[ -f "$file" ]] || continue
    local -a mine=() notes=()
    lineno=0
    while IFS= read -r raw || [[ -n "$raw" ]]; do
      lineno=$((lineno + 1))
      [[ "$raw" =~ ^@([^[:space:]]+)$ ]] || continue
      path="${BASH_REMATCH[1]}"
      case "$path" in
        \~/*) path="$HOME/${path:2}" ;;
      esac
      [[ "$path" == /* ]] || path="$CLAUDE_DIR/$path"
      [[ -e "$path" ]] && continue
      found=1
      owned=0
      # Resolve `..` and symlinked parents before the prefix check; if the
      # parent dir is gone too, `..` components make ownership unprovable.
      if dir="$(cd -P "$(dirname "$path")" 2>/dev/null && pwd -P)"; then
        path="$dir/$(basename "$path")"
        for r in "${roots[@]}"; do
          r="$(cd -P "$r" 2>/dev/null && pwd -P)/" || continue
          [[ "$path" == "$r"* ]] && owned=1
        done
      elif [[ "/$path/" != */../* ]]; then
        for r in "${roots[@]}"; do
          [[ "$path" == "$r"* ]] && owned=1
        done
      fi
      if [[ "$owned" == 0 ]]; then
        echo "⚠ $file:$lineno includes a missing file (left alone; not ours): ${raw#@}" >&2
        continue
      fi
      base="$(basename "$path" .md)"
      note=""
      [[ -d "$REPO_ROOT/plugins/$base" ]] && note=" -- now loads as the $base skill, nothing lost"
      if [[ "$FIX" != "1" ]]; then
        echo "⚠ $file:$lineno includes a file that no longer exists: ${raw#@}$note" >&2
      else
        mine+=("$lineno")
        notes+=("$lineno: ${raw#@}$note")
      fi
    done <"$file"
    if [[ "$FIX" == "1" && ${#mine[@]} -gt 0 ]]; then
      ts="$(date +%Y%m%d%H%M%S)"
      if cp "$file" "$file.bak-$ts"; then
        echo "Backed up $file to $file.bak-$ts"
        drop=" ${mine[*]} "
        # Edit the symlink's target, and swap the finished temp file in with
        # mv so a failed write never truncates the original. cp -p keeps the
        # mode; the awk redirect then overwrites only the content.
        target="$file"
        [[ -L "$file" ]] && target="$(readlink -f "$file")"
        tmp="$target.tmp-$ts"
        if cp -p "$target" "$tmp" &&
          awk -v drop="$drop" 'index(drop, " " NR " ") == 0' "$target" >"$tmp" &&
          mv -f "$tmp" "$target"; then
          for raw in "${notes[@]}"; do
            echo "Removed dangling include from $file:$raw"
          done
        else
          rm -f "$tmp"
          echo "⚠ could not rewrite $file; left unchanged" >&2
        fi
      else
        echo "⚠ could not back up $file; not removing dangling includes" >&2
      fi
    fi
  done
  if [[ "$found" == 0 ]]; then
    echo "✓ no dangling @-includes in ~/.claude/CLAUDE.md or CLAUDE.personal.md"
  elif [[ "$FIX" != "1" ]]; then
    echo "  Run './doctor.sh --fix' to remove the ones from this repo." >&2
  fi
}

# --------------------------------------------------------------------------
# Project allow rules and worktree hygiene (report-only, never edits)
#
# Scope: only the project doctor is run from (git toplevel of $PWD, else $PWD).
# There is no registry of projects to walk, and the project list in
# ~/.claude.json is Claude Code's private state. Run ./doctor.sh from a project
# to check that project.
#
# Allow rules in <project>/.claude/settings.local.json are flagged only for:
#   - broad grants: Bash(git push|stash|checkout|gh pr merge *), Bash, Bash(*)
#   - a package manager (bun, pnpm, yarn) the project has a lockfile for a
#     different one of, and none for itself. npm/npx are never flagged: they
#     are routinely used beside pnpm for registry queries.
#   - a hard-coded /Users/... or /home/... path that no longer exists
#   - a one-off literal: no wildcard and a quote, heredoc or `git commit`
# Plus an info line for read-only rules that belong in shared settings.
# --------------------------------------------------------------------------
check_local_allow_rules() {
  local proj="$1" file="$1/.claude/settings.local.json"
  [[ -f "$file" ]] || return 0
  if ! command -v jq >/dev/null 2>&1; then
    echo "⚠ jq not found -- skipping the allow-rule check for $file" >&2
    return 0
  fi
  local rules
  if ! rules="$(jq -r '.permissions.allow[]? | strings' "$file" 2>/dev/null)"; then
    echo "⚠ could not parse $file -- skipping the allow-rule check" >&2
    return 0
  fi
  local locks=" " f
  for f in pnpm-lock.yaml:pnpm bun.lock:bun bun.lockb:bun yarn.lock:yarn package-lock.json:npm; do
    [[ -e "$proj/${f%%:*}" ]] && locks+="${f##*:} "
  done

  local -a warns=() moves=() oneoffs=()
  local rule inner base tool p flagged short
  while IFS= read -r rule; do
    [[ -n "$rule" ]] || continue
    short="${rule:0:100}"
    flagged=""
    if [[ "$rule" == "Bash" ]]; then
      warns+=("overly broad (allows every command): $short")
      continue
    fi
    [[ "$rule" =~ ^Bash\((.*)\)$ ]] || continue
    inner="${BASH_REMATCH[1]}"
    base="${inner%:\*}"
    base="${base% \*}"
    if [[ "$inner" == "*" ]] ||
      { [[ "$base" != "$inner" ]] && [[ "$base" =~ ^(git\ (push|stash|checkout)|gh\ pr\ merge)$ ]]; }; then
      warns+=("overly broad: $short")
      continue
    fi
    tool="${inner%% *}"
    [[ "$tool" == "bunx" ]] && tool="bun"
    if [[ "$tool" =~ ^(bun|pnpm|yarn)$ && "$locks" != " " && "$locks" != *" $tool "* ]]; then
      warns+=("tool the project no longer uses (lockfiles:${locks%" "}): $short")
      continue
    fi
    while IFS= read -r p; do
      [[ -n "$p" && ! -e "$p" ]] && flagged="$p"
    done < <(grep -oE '/(Users|home)/[^[:space:]"'"'"')]+' <<<"$inner" || true)
    if [[ -n "$flagged" ]]; then
      warns+=("hard-coded path that no longer exists ($flagged): $short")
      continue
    fi
    if [[ "$inner" != *\** && ("$inner" == "git commit"* || "$inner" == *\'* || "$inner" == *\"* || "$inner" == *'<<'*) ]]; then
      oneoffs+=("$rule")
      continue
    fi
    if [[ "$base" =~ ^(git\ (status|diff|log|show|branch)|ls|cat|head|tail|wc|grep|rg|gh\ (pr|issue)\ (view|list|checks|status)|gh\ run\ (view|list))($|\ ) &&
      ! "$base" =~ [\;\&\|\>\<\`\$] ]]; then
      moves+=("$short")
    fi
  done <<<"$rules"

  if [[ ${#oneoffs[@]} -gt 0 ]]; then
    if [[ "$FIX" == "1" ]]; then
      prune_local_allow_rules "$file" "${oneoffs[@]}"
    else
      echo "ℹ $file: ${#oneoffs[@]} one-off literal rule(s) (single-use \"don't ask again\" leftovers)." >&2
      echo "  './doctor.sh --fix' removes them, keeping a backup in ~/.claude/backups/." >&2
    fi
  fi
  if [[ ${#warns[@]} -eq 0 && ${#moves[@]} -eq 0 ]]; then
    [[ ${#oneoffs[@]} -gt 0 ]] || echo "✓ no overly broad or stale allow rules in $file"
    return 0
  fi
  local w
  for w in ${warns[@]+"${warns[@]}"}; do
    echo "⚠ $file: $w" >&2
  done
  if [[ ${#moves[@]} -gt 0 ]]; then
    echo "ℹ $file: read-only rules that could live in shared .claude/settings.json:" >&2
    for w in "${moves[@]}"; do echo "    $w" >&2; done
  fi
  echo "  Broad, stale and read-only rules are report-only: whether to keep them is your call." >&2
}

# prune_local_allow_rules FILE RULE...: drop exactly these allow rules from FILE.
# Removing an allow rule only narrows what is permitted (the command prompts
# again); deny, ask and every other key are untouched. Backs up first, into
# ~/.claude/backups rather than beside the file so it never shows up as an
# untracked file in the project, and swaps the result in with mv so a failed
# write leaves the original intact.
prune_local_allow_rules() {
  local file="$1" ts target tmp backup drop
  shift
  ts="$(date +%Y%m%d%H%M%S)"
  target="$file"
  [[ -L "$file" ]] && target="$(readlink -f "$file")"
  tmp="$target.tmp-$ts"
  backup="$CLAUDE_DIR/backups/settings.local.json.$(basename "$(dirname "$(dirname "$target")")").bak-$ts"
  if ! { mkdir -p "$CLAUDE_DIR/backups" && cp -p "$target" "$backup"; }; then
    echo "⚠ could not back up $file; not pruning" >&2
    return 0
  fi
  drop="$(printf '%s\n' "$@" | jq -R . | jq -s .)"
  if cp -p "$target" "$tmp" &&
    jq --argjson drop "$drop" '.permissions.allow -= $drop' "$target" >"$tmp" &&
    mv -f "$tmp" "$target"; then
    echo "Removed $# one-off rule(s) from $file (backup: $backup)"
  else
    rm -f "$tmp"
    echo "⚠ could not rewrite $file; left unchanged" >&2
  fi
}

# Counts registered worktrees under <main checkout>/.claude/worktrees, their
# disk use, and whether the worktree-core prune hook is switched on
# (WORKTREE_AUTO_PRUNE env, then worktree.autoPrune in the project's
# .claude/settings.json -- the same two places the hook reads).
check_worktree_hygiene() {
  local proj="$1" common main dir count=0 kb=0 path mode="" size
  common="$(git -C "$proj" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || return 0
  main="$(dirname "$common")"
  dir="$main/.claude/worktrees"
  while IFS= read -r path; do
    [[ "$path" == "$dir/"* ]] && count=$((count + 1))
  done < <(git -C "$proj" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p')
  [[ "$count" -gt 0 ]] || return 0
  kb="$(du -sk "$dir" 2>/dev/null | cut -f1)"

  if [[ -n "${WORKTREE_AUTO_PRUNE:-}" ]]; then
    mode="WORKTREE_AUTO_PRUNE=$WORKTREE_AUTO_PRUNE"
  elif [[ -f "$proj/.claude/settings.json" ]] && command -v jq >/dev/null 2>&1; then
    mode="$(jq -r '.worktree.autoPrune | select(type == "boolean") | "worktree.autoPrune=\(.)"' \
      "$proj/.claude/settings.json" 2>/dev/null || true)"
  fi
  size="$(awk -v k="${kb:-0}" 'BEGIN { printf "%.1f MB", k / 1024 }')"
  # Same rules as the prune hook (shared code): locked, 'keep' in the name, or
  # gitignored content other than node_modules.
  local prune="$CLAUDE_DIR/skills/worktree-core/scripts/ts/prune-merged-worktrees.ts" risky=""
  if [[ -f "$prune" ]]; then
    risky="$(cd "$proj" && node "$prune" --unsafe 2>/dev/null)" ||
      echo "⚠ could not check which worktrees are safe to remove ('node $prune --unsafe' failed)" >&2
  fi
  if [[ -n "$risky" ]]; then
    echo "ℹ worktrees not safe to remove (prune will not touch them):" >&2
    while IFS= read -r path; do echo "    $path" >&2; done <<<"$risky"
  fi
  if [[ -n "$mode" ]]; then
    echo "✓ $count worktrees under $dir ($size); $mode"
  else
    echo "ℹ $count worktrees under $dir ($size); worktree.autoPrune is not set, so merged worktrees are never pruned." >&2
    echo "  Set {\"worktree\": {\"autoPrune\": true}} in .claude/settings.json (or WORKTREE_AUTO_PRUNE=1) to enable." >&2
  fi
}

# --------------------------------------------------------------------------
# Node floor
#
# package.json engines.node (">=MAJOR.MINOR") is the repo's one Node floor: the
# TypeScript scripts under plugins/*/scripts/ts/ and scripts/ts/, and the
# playwright-cli install, read it through engines_floor and nothing else names
# a version. (Not to be confused with Node's own 22.18 minimum for running .ts
# natively, which the eval-authoring hooks check.) .nvmrc pins only the
# major, so `nvm use` can land on an older x.y below it. Report only.
# --------------------------------------------------------------------------

# Prints "RANGE MAJOR MINOR" for package.json engines.node; returns 1 when there
# is no floor to enforce (no package.json, no jq, no engines.node, other shape).
engines_floor() {
  local pkg="$REPO_ROOT/package.json" range
  [[ -f "$pkg" ]] && command -v jq >/dev/null 2>&1 || return 1
  range="$(jq -r ".engines.node // empty" "$pkg" 2>/dev/null)" || return 1
  [[ "$range" =~ ^\>=([0-9]+)\.([0-9]+)(\.[0-9]+)?$ ]] || return 1
  echo "$range ${BASH_REMATCH[1]} ${BASH_REMATCH[2]}"
}

# node_at_least VERSION MAJOR MINOR: VERSION ("x.y.z") is >= MAJOR.MINOR.
node_at_least() {
  [[ "$1" =~ ^([0-9]+)\.([0-9]+) ]] &&
    ((BASH_REMATCH[1] > $2 || (BASH_REMATCH[1] == $2 && BASH_REMATCH[2] >= $3)))
}

check_node_floor() {
  local pkg="$REPO_ROOT/package.json" range ver want_maj want_min
  [[ -f "$pkg" ]] || return 0
  if ! command -v jq >/dev/null 2>&1; then
    echo "⚠ jq not found -- skipping the Node floor check" >&2
    return 0
  fi
  read -r range want_maj want_min < <(engines_floor) || return 0
  if ! command -v node >/dev/null 2>&1; then
    echo "ℹ node is not on PATH -- the TypeScript scripts need Node $range (package.json engines.node)" >&2
    return 0
  fi
  ver="$(node -p "process.versions.node" 2>/dev/null)" || return 0
  [[ "$ver" =~ ^[0-9]+\.[0-9]+ ]] || return 0
  if node_at_least "$ver" "$want_maj" "$want_min"; then
    echo "✓ node $ver satisfies package.json engines.node ($range)"
    return 0
  fi
  {
    echo "⚠ node $ver on PATH is below package.json engines.node ($range)"
    echo "  The TypeScript scripts under plugins/*/scripts/ts/ may silently do nothing on it:"
    echo "  seen on Node 22.17, the lint CLI and run-evals.ts --help printed nothing and exited 0"
    echo "  (cause unverified; possibly the \`if (import.meta.main)\` entrypoint guard)."
    if [[ "$(tr -d "[:space:]" <"$REPO_ROOT/.nvmrc" 2>/dev/null)" =~ ^v?[0-9]+$ ]]; then
      echo "  .nvmrc pins only the major version, so \`nvm use\` does not enforce the floor and"
      echo "  can land on an older $want_maj.x. Run \`nvm install $want_maj\` then \`nvm use $want_maj\`,"
      echo "  and check \`node --version\`."
    fi
  } >&2
}

# --------------------------------------------------------------------------
# Feature overrides (~/.claude/agent-config.json)
#
# Report-only. With the file present, `setup.sh --plan` is the truth about what
# the file asks for: a failure means the file is invalid, and an unlink line
# (opted-out for a command, superseded for a plugin) means a link the file turns
# off is still present.
# --------------------------------------------------------------------------
check_feature_overrides() {
  local file="$CLAUDE_DIR/agent-config.json" plan stale line
  [[ -f "$file" ]] || return 0
  if ! plan="$("$REPO_ROOT/setup.sh" --plan 2>&1)"; then
    echo "⚠ $file is not usable: ${plan##*$'\n'}" >&2
    return 0
  fi
  stale="$(printf '%s\n' "$plan" | awk -F'\t' '$1 == "unlink" && ($2 == "opted-out" || $2 == "superseded") {print $3}')"
  if [[ -n "$stale" ]]; then
    echo "⚠ $file would unlink these (turned off, or stale); run ./setup.sh to apply it:" >&2
    while IFS= read -r line; do printf '  %s\n' "$line" >&2; done <<<"$stale"
    return 0
  fi
  # A convention entry changes the managed CLAUDE.md block, not a symlink.
  if printf '%s\n' "$plan" | awk -F'\t' '$1 == "claude-md" {found=1} END {exit !found}'; then
    echo "⚠ $file: setup would update the managed block in ~/.claude/CLAUDE.md (a convention it turns on or off); run ./setup.sh to apply it" >&2
    return 0
  fi
  echo "✓ $file matches what is linked"
}

# --------------------------------------------------------------------------
# Eval-run permission
#
# Agents launch `claude plugin eval` runs through the terminal tool. Report
# whether ~/.claude/settings.json allows it. Report only: this script never
# writes permission rules, so there is deliberately no --fix for it.
# --------------------------------------------------------------------------
check_eval_run_permission() {
  local file="$CLAUDE_DIR/settings.json" tool="mcp__terminal__run_in_terminal" rules=""
  if ! command -v jq >/dev/null 2>&1; then
    echo "⚠ jq not found -- skipping the eval-run permission check" >&2
    return 0
  fi
  if [[ -f "$file" ]] && ! rules="$(jq -r ".permissions.allow[]? | strings" "$file" 2>/dev/null)"; then
    echo "⚠ could not parse $file -- skipping the eval-run permission check" >&2
    return 0
  fi
  if grep -Fxq -e "$tool" -e "mcp__terminal" -e "mcp__terminal__*" <<<"$rules"; then
    echo "✓ $tool is in permissions.allow ($file)"
    return 0
  fi
  {
    echo "ℹ $tool is not in permissions.allow in $file"
    echo "  Without it, agents may be unable to launch eval runs through the terminal tool,"
    echo "  and auto mode may deny the call. To allow it, add this line to the"
    echo "  \"permissions\": { \"allow\": [ ... ] } array (doctor never edits permissions):"
    echo "    \"$tool\""
    echo "  Optional: it lets an agent run commands in your terminal, so add it only if you want that."
  } >&2
}

# The third-party `humanizer` skill (skills CLI, blader/humanizer) is retired
# in favor of the unslop plugin. Report-only: this script never deletes it,
# because it is a global install other projects on the machine may use and the
# skills CLI keeps a lock-file entry for it.
check_humanizer_retired() {
  local link="$CLAUDE_DIR/skills/humanizer" dir="$HOME/.agents/skills/humanizer"
  local lock="$HOME/.agents/.skill-lock.json"
  if [[ ! -e "$link" && ! -L "$link" && ! -e "$dir" ]]; then
    echo "✓ the retired humanizer skill is not installed"
    return 0
  fi
  {
    echo
    echo "ℹ the retired humanizer skill is still installed ($link, $dir)."
    echo "  The unslop plugin replaces it (manual /unslop:unslop). Doctor never deletes it."
    echo "  Remove it when you are ready, with the skills CLI that installed it"
    echo "  (run 'npx skills remove --help' first), or by hand:"
    # Each path is removed on its own line, so one already gone does not block the other.
    if [[ -e "$link" || -L "$link" ]]; then echo "    rm \"$link\""; fi
    if [[ -e "$dir" ]]; then echo "    rm -r \"$dir\""; fi
    if [[ -f "$lock" ]] && grep -q '"humanizer"' "$lock"; then
      echo "    jq 'del(.skills.humanizer)' \"$lock\" > \"$lock.new\" && mv \"$lock.new\" \"$lock\""
    fi
    echo
  } >&2
}

# SKILL.md files reference runtime scripts as ${CLAUDE_PLUGIN_ROOT}/<path>; a
# path that isn't in the plugin's tree fails only when the skill runs.
check_plugin_script_paths() {
  local skill rel_skill plugin_root ref
  while IFS= read -r skill; do
    rel_skill="${skill#"$REPO_ROOT/plugins/"}"
    plugin_root="$REPO_ROOT/plugins/${rel_skill%%/*}"
    while IFS= read -r ref; do
      [[ "$ref" != *..* && -e "$plugin_root/$ref" ]] && continue
      echo "⚠ ${skill#"$REPO_ROOT/"} references \${CLAUDE_PLUGIN_ROOT}/$ref, which does not exist under ${plugin_root#"$REPO_ROOT/"}/." >&2
    done < <(grep -oE '\$\{?CLAUDE_PLUGIN_ROOT\}?/[^[:space:]"`]+' "$skill" | sed -E 's#^\$\{?CLAUDE_PLUGIN_ROOT\}?/##' | sort -u)
  done < <(find "$REPO_ROOT/plugins" -name SKILL.md)
}

check_project() {
  local proj
  proj="$(git rev-parse --show-toplevel 2>/dev/null)" || proj="$PWD"
  check_local_allow_rules "$proj"
  check_worktree_hygiene "$proj"
}

check_convention_deps
check_available_conventions
check_dangling
check_shell_form_hooks
check_dangling_includes
check_project
check_git_identity
check_gh_auth
check_hooks_path
check_python_deps
# Before the checks below: a failing check under `set -e` ends the script, and
# this report must still print.
check_humanizer_retired

# mattpocock-skills: the id can be "mattpocock-skills@mattpocock" (self-hosted
# fallback) or "@claude-plugins-official" - either satisfies the check, so the
# marketplace suffix is deliberately not matched.
check_companion_plugin "mattpocock-skills@" "mattpocock-skills" \
  "mattpocock-skills" "mattpocock-skills" \
  "claude plugin install mattpocock-skills"

# anthropics/skills (frontend-design): not in the official marketplace
# (checked directly against anthropics/claude-plugins-official's own manifest
# - absent), so unlike mattpocock-skills, getting it requires adding its
# marketplace first; the install id is always
# "example-skills@anthropic-agent-skills", never a "@claude-plugins-official"
# variant.
check_companion_plugin "example-skills@" "anthropics/skills (frontend-design)" \
  "anthropics/skills" "example-skills" \
  "claude plugin marketplace add anthropics/skills" \
  "claude plugin install example-skills"

check_react_skills

# aws-core: Amazon Web Services' own plugin (part of aws/agent-toolkit-for-aws,
# GA) and - like mattpocock-skills - ships directly in Claude Code's official
# marketplace, confirmed against anthropics/claude-plugins-official's own
# manifest, so its install id is always "aws-core@claude-plugins-official"
# with no marketplace-add step first. aws-agents-for-devsecops (the
# security-auditing companion documented alongside aws-core in the README)
# deliberately has no check here: it needs a plugin-specific
# /aws-agents-for-devsecops:setup step before use, so installed/not-installed
# alone would misstate whether it's actually ready.
check_companion_plugin "aws-core@" "aws-core" "aws-core" "aws-core" \
  "claude plugin install aws-core@claude-plugins-official"

check_rtk
check_playwright_cli
check_node_floor
check_feature_overrides
check_eval_run_permission
check_require_worktree_hook
check_plugin_script_paths

# ponytail: DietrichGebert/ponytail isn't in the official marketplace; its own
# .claude-plugin/marketplace.json names both the marketplace and the plugin
# "ponytail", so the install id is "ponytail@ponytail".
check_companion_plugin "ponytail@" "ponytail" "ponytail" "ponytail" \
  "claude plugin marketplace add DietrichGebert/ponytail" \
  "claude plugin install ponytail"

# Also last: offers (opt-in, y/n) to pre-approve Aikido Safe Chain's pinned
# installer command in Claude Code's permission settings. See
# scripts/offer-safe-chain-permission.sh for why — it decides on its own
# whether it's safe to prompt (skips cleanly under CI or a non-interactive
# run). Unlike the checks above, it can genuinely fail (missing jq, a corrupt
# settings.json) rather than always reporting 0, so `|| true` keeps it
# advisory here.
"$REPO_ROOT/scripts/offer-safe-chain-permission.sh" || true
