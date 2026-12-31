#!/usr/bin/env bash
# sourced-only
# Helpers for managing ~/.claude/settings.json hook entries.
# Sourced by setup.sh and teardown.sh — do not run directly.
#
# Requires python3 (standard on macOS and all supported platforms).

# A hook is identified by COMMAND plus an optional ARGS_JSON (a JSON array of
# strings, e.g. '["/path/x.ts"]'). With ARGS_JSON the hook is exec form (the
# settings entry carries "args" and Claude Code runs COMMAND without a shell);
# without it, the shell form, matched on COMMAND alone with no "args".
# https://code.claude.com/docs/en/hooks#exec-form-and-shell-form
#
# ensure_hook_registered EVENT MATCHER COMMAND SETTINGS_FILE [ARGS_JSON]
#   Idempotently adds a command hook entry under hooks.<EVENT> in SETTINGS_FILE.
#   MATCHER may be "" for an event that has no matcher concept (SessionStart,
#   Stop, etc.) — the entry is then written without a "matcher" key at all,
#   matching the shape a plugin's own hooks.json uses for those events,
#   rather than a literal empty string.
#   No-op (silent) if a hook with the same command already exists anywhere
#   under hooks.<EVENT>. Creates SETTINGS_FILE as {} if it does not exist.
#   Prints a single status line on add; nothing if already present.
#   Prints a warning to stderr and returns 0 if python3 is unavailable.
ensure_hook_registered() {
  local event="$1" matcher="$2" cmd="$3" settings="$4" args="${5:-}"

  if ! command -v python3 >/dev/null 2>&1; then
    printf 'Warning: python3 not found — cannot register %s hook in %s\n' \
      "$event" "$settings" >&2
    return 0
  fi

  if [[ ! -f "$settings" ]]; then
    printf '{}\n' >"$settings"
  fi

  SETTINGS_FILE="$settings" HOOK_EVENT="$event" \
    HOOK_MATCHER="$matcher" HOOK_CMD="$cmd" HOOK_ARGS="$args" \
    python3 <<'PYEOF'
import json, os, sys

settings_path = os.environ["SETTINGS_FILE"]
event         = os.environ["HOOK_EVENT"]
matcher       = os.environ["HOOK_MATCHER"]
cmd           = os.environ["HOOK_CMD"]
args          = json.loads(os.environ["HOOK_ARGS"] or "[]")

with open(settings_path) as f:
    data = json.load(f)

hooks       = data.setdefault("hooks", {})
event_hooks = hooks.setdefault(event, [])

for entry in event_hooks:
    if any(h.get("command") == cmd and (h.get("args") or []) == args
           for h in entry.get("hooks", [])):
        sys.exit(0)  # already registered

new_hook = {"type": "command", "command": cmd}
if args:
    new_hook["args"] = args
new_entry = {"hooks": [new_hook]}
if matcher:
    new_entry["matcher"] = matcher
event_hooks.append(new_entry)

with open(settings_path, "w") as f:
    json.dump(data, f, indent=4)
    f.write("\n")

label = "{}/{}".format(event, matcher) if matcher else event
print("Registered {} hook in {}".format(label, settings_path))
PYEOF
}

# ensure_hook_deregistered EVENT COMMAND SETTINGS_FILE [ARGS_JSON]
#   Idempotently removes every hook identified by COMMAND (and ARGS_JSON) from all
#   entries under hooks.<EVENT> in SETTINGS_FILE. Entries that become empty
#   after the removal are dropped entirely. The parent hooks.<EVENT> key is
#   removed when it becomes an empty array.
#   No-op (silent) if not present or if SETTINGS_FILE does not exist.
#   Prints a single status line on removal; nothing if already absent.
#   Prints a warning to stderr and returns 0 if python3 is unavailable.
ensure_hook_deregistered() {
  local event="$1" cmd="$2" settings="$3" args="${4:-}"

  [[ -f "$settings" ]] || return 0

  if ! command -v python3 >/dev/null 2>&1; then
    printf 'Warning: python3 not found — cannot deregister %s hook from %s\n' \
      "$event" "$settings" >&2
    return 0
  fi

  SETTINGS_FILE="$settings" HOOK_EVENT="$event" HOOK_CMD="$cmd" HOOK_ARGS="$args" \
    python3 <<'PYEOF'
import json, os, sys

settings_path = os.environ["SETTINGS_FILE"]
event         = os.environ["HOOK_EVENT"]
cmd           = os.environ["HOOK_CMD"]
args          = json.loads(os.environ["HOOK_ARGS"] or "[]")

with open(settings_path) as f:
    data = json.load(f)

hooks       = data.get("hooks", {})
event_hooks = hooks.get(event, [])

new_entries = []
removed     = False
for entry in event_hooks:
    original = entry.get("hooks", [])
    remaining = [h for h in original
                 if not (h.get("command") == cmd and (h.get("args") or []) == args)]
    entry_changed = len(remaining) < len(original)
    if entry_changed:
        removed = True
    # Drop an entry only when THIS removal emptied it out — an entry that
    # was already "hooks": [] (foreign, or otherwise not ours) is preserved
    # as-is rather than silently swept away just because some other entry
    # in the same event happened to lose its last hook in this same pass.
    if remaining or not entry_changed:
        new_entry          = dict(entry)
        new_entry["hooks"] = remaining
        new_entries.append(new_entry)

if not removed:
    sys.exit(0)  # not present — nothing to do

if new_entries:
    hooks[event] = new_entries
elif event in hooks:
    del hooks[event]

with open(settings_path, "w") as f:
    json.dump(data, f, indent=4)
    f.write("\n")

print("Deregistered {} hook from {}".format(event, settings_path))
PYEOF
}

# hook_registration_state EVENT COMMAND SETTINGS_FILE [ARGS_JSON]
#   Read-only probe: never writes. Returns 0 if a hook with COMMAND is
#   registered under hooks.<EVENT>, 1 if it is not (including when
#   SETTINGS_FILE is missing), and 2 if that cannot be determined (python3
#   unavailable, or SETTINGS_FILE is not valid JSON). Prints nothing.
hook_registration_state() {
  local event="$1" cmd="$2" settings="$3" args="${4:-}"

  [[ -f "$settings" ]] || return 1
  command -v python3 >/dev/null 2>&1 || return 2

  local rc=0
  SETTINGS_FILE="$settings" HOOK_EVENT="$event" HOOK_CMD="$cmd" HOOK_ARGS="$args" \
    python3 <<'PYEOF' || rc=$?
import json, os, sys

try:
    with open(os.environ["SETTINGS_FILE"]) as f:
        data = json.load(f)
    entries = data.get("hooks", {}).get(os.environ["HOOK_EVENT"], [])
    want = json.loads(os.environ["HOOK_ARGS"] or "[]")
    found = any(
        h.get("command") == os.environ["HOOK_CMD"] and (h.get("args") or []) == want
        for entry in entries
        for h in entry.get("hooks", [])
    )
except Exception:
    sys.exit(2)
sys.exit(0 if found else 1)
PYEOF
  return "$rc"
}

# migrate_hook_to_exec_form EVENT SHELL_COMMAND COMMAND ARGS_JSON SETTINGS_FILE
#   Rewrites, in place, every shell-form hook whose "command" is SHELL_COMMAND
#   (no "args") under hooks.<EVENT> to the exec form COMMAND + ARGS_JSON,
#   keeping its position and any other keys (timeout, ...). If the exec form is
#   already registered in the same entry, the shell-form duplicate is dropped
#   instead. Silent no-op when nothing matches or SETTINGS_FILE is missing.
#   Prints a single status line when it rewrites; warns on stderr and returns 0
#   if python3 is unavailable.
migrate_hook_to_exec_form() {
  local event="$1" shell_cmd="$2" cmd="$3" args="$4" settings="$5"

  [[ -f "$settings" ]] || return 0

  if ! command -v python3 >/dev/null 2>&1; then
    printf 'Warning: python3 not found — cannot migrate %s hook in %s\n' \
      "$event" "$settings" >&2
    return 0
  fi

  SETTINGS_FILE="$settings" HOOK_EVENT="$event" HOOK_SHELL_CMD="$shell_cmd" \
    HOOK_CMD="$cmd" HOOK_ARGS="$args" \
    python3 <<'PYEOF'
import json, os, sys

settings_path = os.environ["SETTINGS_FILE"]
event         = os.environ["HOOK_EVENT"]
shell_cmd     = os.environ["HOOK_SHELL_CMD"]
cmd           = os.environ["HOOK_CMD"]
args          = json.loads(os.environ["HOOK_ARGS"])

with open(settings_path) as f:
    data = json.load(f)

def is_shell(h):
    return h.get("command") == shell_cmd and not h.get("args")

def is_exec(h):
    return h.get("command") == cmd and (h.get("args") or []) == args

changed = False
for entry in data.get("hooks", {}).get(event, []):
    hooks = entry.get("hooks", [])
    out = []
    for h in hooks:
        if is_shell(h):
            changed = True
            if any(is_exec(o) for o in hooks):
                continue  # exec form already there: drop the duplicate
            h = dict(h, command=cmd, args=args)
        out.append(h)
    entry["hooks"] = out

if not changed:
    sys.exit(0)

with open(settings_path, "w") as f:
    json.dump(data, f, indent=4)
    f.write("\n")

print("Migrated {} hook to exec form in {}".format(event, settings_path))
PYEOF
}

# setting_is_set SETTINGS_FILE KEY
#   Read-only probe: returns 0 if the dotted KEY (e.g. "worktree.autoPrune")
#   exists in SETTINGS_FILE with any value, 1 if not — including when the file
#   is missing, is not valid JSON, or python3 is unavailable. Prints nothing.
setting_is_set() {
  local settings="$1" key="$2"

  [[ -f "$settings" ]] || return 1

  SETTINGS_FILE="$settings" SETTING_KEY="$key" python3 2>/dev/null <<'PYEOF'
import json, os, sys

try:
    with open(os.environ["SETTINGS_FILE"]) as f:
        node = json.load(f)
except ValueError:
    sys.exit(1)

for part in os.environ["SETTING_KEY"].split("."):
    if not isinstance(node, dict) or part not in node:
        sys.exit(1)
    node = node[part]
sys.exit(0)
PYEOF
}

# ensure_setting_default SETTINGS_FILE KEY JSON_VALUE
#   Sets the dotted KEY to JSON_VALUE (parsed as JSON) only when KEY is absent,
#   so a value the user chose — including false — is never overwritten on a
#   re-run. Creates SETTINGS_FILE as {} if it does not exist. Prints one status
#   line on write; nothing if already set. Prints a warning to stderr and
#   returns 0 if python3 is unavailable. Sets SETTING_ADDED to 1 only when this
#   call ran the write, else 0.
ensure_setting_default() {
  local settings="$1" key="$2" value="$3"
  SETTING_ADDED=0

  if ! command -v python3 >/dev/null 2>&1; then
    printf 'Warning: python3 not found — cannot set %s in %s\n' "$key" "$settings" >&2
    return 0
  fi

  if setting_is_set "$settings" "$key"; then
    return 0
  fi

  if [[ ! -f "$settings" ]]; then
    printf '{}\n' >"$settings"
  fi

  SETTINGS_FILE="$settings" SETTING_KEY="$key" SETTING_VALUE="$value" python3 <<'PYEOF'
import json, os, sys

settings_path = os.environ["SETTINGS_FILE"]
key           = os.environ["SETTING_KEY"]
value         = json.loads(os.environ["SETTING_VALUE"])

with open(settings_path) as f:
    data = json.load(f)

*parents, leaf = key.split(".")
node = data
for part in parents:
    if not isinstance(node, dict):
        break
    node = node.setdefault(part, {})
if not isinstance(node, dict):
    # An existing non-object parent (e.g. {"worktree": null}) is the user's; leave it.
    sys.stderr.write("Warning: cannot set {} in {}: a parent is not an object\n".format(key, settings_path))
    sys.exit(0)
node[leaf] = value

with open(settings_path, "w") as f:
    json.dump(data, f, indent=4)
    f.write("\n")

print("Set {} in {}".format(key, settings_path))
PYEOF
  # shellcheck disable=SC2034 # read by setup.sh's save-model-default
  SETTING_ADDED=1
}

# deny_rule_is_set SETTINGS_FILE RULE
#   Read-only probe: returns 0 if RULE is in permissions.deny, 1 if not
#   (including a missing or invalid file, or no python3). Prints nothing.
deny_rule_is_set() {
  [[ -f "$1" ]] || return 1
  SETTINGS_FILE="$1" RULE="$2" python3 2>/dev/null <<'PYEOF'
import json, os, sys
try:
    with open(os.environ["SETTINGS_FILE"]) as f:
        deny = json.load(f).get("permissions", {}).get("deny", [])
except (ValueError, AttributeError):
    sys.exit(1)
sys.exit(0 if isinstance(deny, list) and os.environ["RULE"] in deny else 1)
PYEOF
}

# ensure_deny_rule SETTINGS_FILE RULE add|remove
#   Idempotently adds RULE to (or removes it from) permissions.deny. Creates
#   SETTINGS_FILE as {} when adding to a missing file. Prints one status line on
#   change; nothing when already in the wanted state. Warns and returns 0
#   without python3, or when permissions/deny is not the expected shape.
ensure_deny_rule() {
  local settings="$1" rule="$2" mode="$3"
  if ! command -v python3 >/dev/null 2>&1; then
    printf 'Warning: python3 not found — cannot %s deny rule %s in %s\n' "$mode" "$rule" "$settings" >&2
    return 0
  fi
  [[ -f "$settings" || "$mode" == remove ]] || printf '{}\n' >"$settings"
  [[ -f "$settings" ]] || return 0
  SETTINGS_FILE="$settings" RULE="$rule" MODE="$mode" python3 <<'PYEOF'
import json, os, sys

path, rule, mode = os.environ["SETTINGS_FILE"], os.environ["RULE"], os.environ["MODE"]
with open(path) as f:
    data = json.load(f)
perms = data.setdefault("permissions", {}) if mode == "add" else data.get("permissions", {})
deny = perms.setdefault("deny", []) if mode == "add" else perms.get("deny", [])
if not isinstance(perms, dict) or not isinstance(deny, list):
    sys.stderr.write("Warning: permissions.deny in {} is not a list; left alone\n".format(path))
    sys.exit(0)
if (rule in deny) == (mode == "add"):
    sys.exit(0)
if mode == "add":
    deny.append(rule)
else:
    deny.remove(rule)
    if not deny:
        del perms["deny"]
    if not perms:
        del data["permissions"]
with open(path, "w") as f:
    json.dump(data, f, indent=4)
    f.write("\n")
print("{} deny rule {} in {}".format("Added" if mode == "add" else "Removed", rule, path))
PYEOF
}
