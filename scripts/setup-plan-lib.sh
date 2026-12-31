#!/usr/bin/env bash
# sourced-only
# The decision half of setup.sh: works out WHAT an install run should do and
# prints it as plain, line-oriented data on stdout. It never writes, never
# touches the network, and never runs anything with side effects; it only
# reads the filesystem under $HOME and $REPO_ROOT. setup.sh sources this and
# applies the plan; `setup.sh --plan` prints it instead. Sourced only — do not
# run directly. Requires scripts/symlink-lib.sh, scripts/claude-md-lib.sh,
# scripts/plugin-hooks.sh and scripts/settings-lib.sh to be sourced first.
#
# Inputs (globals set by the caller):
#   REPO_ROOT       absolute path of this repo
#   HOME            the home directory whose ~/.claude is being installed into
#   SKIP_FEATURES   array of feature names (commands and plugins) to leave out
#   INCLUDE_SET     1 if the selection came from --include (only changes the
#                   wording of skip messages), anything else for --skip
#
# Plan line format: one action per line, fields separated by a single TAB, the
# first field is the verb. Paths may contain spaces but not tabs or newlines.
# An empty plan means the machine already matches the desired state.
#
#   mkdir             <dir>
#   personal-migrate  <current> <personal>   mv a hand-written CLAUDE.md aside
#   personal-create   <personal>             create the empty personal file
#   save-conventions  <file> <comma-list>    rewrite the opt-in conventions file
#                                            (empty list removes it, or leaves it
#                                            empty when ~/.claude has a legacy one)
#   save-plugins      <file> <comma-list>    rewrite the opt-in plugins file
#                                            (empty list: same as save-conventions)
#   strip-personal-conventions <file> <comma-list>   one-time: remove hand-written
#                                            convention includes from CLAUDE.personal.md
#   include           <ref>                  one @-include of the managed section
#   claude-md         <mode> <path>          write the managed section; mode is
#                                            create | replace-symlink | update |
#                                            prepend; preceded by its include lines
#   link              <src> <dest>           create a symlink
#   relink            <src> <dest> <old>     replace a stale symlink (old = target)
#   unlink            <reason> <path> <old>  remove a symlink; reason is
#                                            opted-out | superseded
#   register-hook     <event> <cmd> <args-json> [matcher]   exec form; matcher omitted when empty
#   deregister-hook   <event> <cmd> [args-json]   args-json omitted for a shell-form <cmd>
#   migrate-hook      <event> <shell-cmd> <cmd> <args-json>   rewrite shell form to exec form
#   default-setting   <file> <key> <json>    set a dotted key only if absent
#   git-hooks-path    <repo> <path>          git config core.hooksPath <path> in <repo>
#                                            (only when unset; skipped with pii-cleanup)
#   save-model-default <file> <value>        record the model setup seeded (for teardown)
#   save-browser      <file> <choice>        remember the --browser choice
#   deny-rule         <file> <rule> <add|remove>   edit permissions.deny
#   warn-browser-preview                     informational: choice denies the Browser pane
#   skip-plugin       <name> <reason>        informational: plugin left out
#   skip-command      <dest> <reason> <name> informational: command left out
#   warn-foreign-symlink <dest> <target>     informational: not ours, left alone
#   warn-exists          <dest>              informational: real file, left alone
#
# Informational lines (skip-*, warn-*) change nothing on disk; every other
# verb is an action. Keep this format simple and documented: a later
# TypeScript port of setup should be able to emit and consume it unchanged.

# is_skipped NAME: succeeds if NAME is in SKIP_FEATURES.
is_skipped() {
  local name="$1" f
  for f in ${SKIP_FEATURES[@]+"${SKIP_FEATURES[@]}"}; do
    [[ "$f" == "$name" ]] && return 0
  done
  return 1
}

# Wording for a feature this run leaves out: "--skip" when the user named it,
# "not in --include" when --include's complement excluded it.
exclude_reason() {
  local f
  if [[ "${INCLUDE_SET:-0}" == 1 ]]; then
    printf 'not in --include'
    return
  fi
  for f in ${JSON_SKIPPED[@]+"${JSON_SKIPPED[@]}"}; do
    if [[ "$f" == "${1:-}" ]]; then
      printf 'agent-config.json'
      return
    fi
  done
  printf -- '--skip'
}

# Print the reference (path after the "@") of each include in the managed
# section: the personal-instructions file, this repo's CLAUDE.md, then one per
# entry in claude/conventions/DEFAULT_ENABLED (blank lines and comments
# skipped). Computed fresh so a moved repo or a changed manifest is handled by
# regenerating the whole section.
plan_include_refs() {
  printf 'CLAUDE.personal.md\n'
  printf '%s/claude/CLAUDE.md\n' "$REPO_ROOT"
  local manifest="$REPO_ROOT/claude/conventions/DEFAULT_ENABLED"
  local line
  if [[ -f "$manifest" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      line="${line%%#*}"
      line="${line## }"
      line="${line%% }"
      [[ -n "$line" ]] || continue
      local s skipped=0
      for s in ${CONV_SKIP[@]+"${CONV_SKIP[@]}"}; do
        [[ "$s" == "${line%.md}" ]] && skipped=1
      done
      [[ "$skipped" == 1 ]] && continue
      printf '%s/claude/conventions/%s\n' "$REPO_ROOT" "$line"
    done <"$manifest"
  fi
  local name
  while IFS= read -r name; do
    [[ -n "$name" ]] && printf '%s/claude/conventions/%s.md\n' "$REPO_ROOT" "$name"
  done < <(plan_opt_in_conventions)
}

# Per-machine file listing the opt-in conventions this machine enabled, in the
# DEFAULT_ENABLED format (filenames, # comments). Written by setup.sh.
CLAUDE_DIR="${CLAUDE_DIR:-${CLAUDE_CONFIG_DIR:-$HOME/.claude}}"
OPT_IN_FILE="$CLAUDE_DIR/agent-config.conventions"

# Saved choices were always written under ~/.claude before setup honored
# CLAUDE_CONFIG_DIR (#1417). has_legacy_choice NAME: the active dir is elsewhere
# and ~/.claude holds a NAME.
has_legacy_choice() {
  [[ "$CLAUDE_DIR" != "$HOME/.claude" && -f "$HOME/.claude/$1" ]]
}

# legacy_choice_file NAME prints ~/.claude/NAME when it should be read: it
# exists and the active dir has no NAME of its own yet.
legacy_choice_file() {
  has_legacy_choice "$1" && [[ ! -f "$CLAUDE_DIR/$1" ]] || return 0
  printf '%s\n' "$HOME/.claude/$1"
}

# saved_choice_file NAME: the file to READ a saved choice from: the active
# dir's, else the legacy one. Writes always go to the active dir, so the first
# run copies the choice across and the legacy file is not read again.
saved_choice_file() {
  local legacy
  legacy="$(legacy_choice_file "$1")"
  printf '%s\n' "${legacy:-$CLAUDE_DIR/$1}"
}

# Names (no .md, sorted, unique) of the opt-in conventions that should be on:
# the saved file plus this run's --include, minus this run's --skip. Names whose
# file no longer exists are dropped so a removed convention never leaves a
# dangling @include. CONV_INCLUDE / CONV_SKIP come from setup.sh.
plan_opt_in_conventions() {
  local line name
  {
    local saved_file
    saved_file="$(saved_choice_file agent-config.conventions)"
    if [[ -f "$saved_file" ]]; then
      while IFS= read -r line || [[ -n "$line" ]]; do
        line="${line%%#*}"
        line="${line## }"
        line="${line%% }"
        [[ -n "$line" ]] && printf '%s\n' "${line%.md}"
      done <"$saved_file"
    fi
    printf '%s\n' ${CONV_INCLUDE[@]+"${CONV_INCLUDE[@]}"}
    # Hand-written includes in CLAUDE.personal.md migrate here; defaults are
    # already in the managed block, so only opt-ins are carried over.
    local defaults
    defaults="$(plan_default_conventions)"
    while IFS= read -r name; do
      [[ -n "$name" ]] || continue
      grep -qxF "$name" <<<"$defaults" || printf '%s\n' "$name"
    done < <(plan_personal_conventions)
  } | sort -u | while IFS= read -r name; do
    [[ -n "$name" && -f "$REPO_ROOT/claude/conventions/$name.md" ]] || continue
    local skipped=0 s
    for s in ${CONV_SKIP[@]+"${CONV_SKIP[@]}"}; do
      [[ "$s" == "$name" ]] && skipped=1
    done
    [[ "$skipped" == 1 ]] || printf '%s\n' "$name"
  done
}

# Names (no .md) of the DEFAULT_ENABLED conventions, one per line.
plan_default_conventions() {
  local manifest="$REPO_ROOT/claude/conventions/DEFAULT_ENABLED" line
  [[ -f "$manifest" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%%#*}"
    line="${line## }"
    line="${line%% }"
    [[ -n "$line" ]] && printf '%s\n' "${line%.md}"
  done <"$manifest"
}

# A hand-written include of one of this repo's conventions in
# CLAUDE.personal.md. Matches any checkout path (each machine's differs) as
# long as the named file exists in THIS repo's claude/conventions/.
PERSONAL_CONV_RE='^@/.*/claude/conventions/([^/]+)\.md[[:space:]]*$'

# Names (no .md) of this repo's conventions that CLAUDE.personal.md includes.
plan_personal_conventions() {
  local personal="$CLAUDE_DIR/CLAUDE.personal.md" line
  [[ -f "$personal" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" =~ $PERSONAL_CONV_RE ]] &&
      [[ -f "$REPO_ROOT/claude/conventions/${BASH_REMATCH[1]}.md" ]]; then
      printf '%s\n' "${BASH_REMATCH[1]}"
    fi
  done <"$personal"
}

# strip-personal-conventions <file> <comma-list>: one-time migration that moves
# those hand-written includes out of CLAUDE.personal.md (opt-ins are saved by
# plan_save_conventions in the same run). Other lines are left untouched.
plan_strip_personal_conventions() {
  local names
  names="$(plan_personal_conventions | sort -u | paste -sd, -)"
  [[ -n "$names" ]] || return 0
  printf 'strip-personal-conventions\t%s\t%s\n' "$CLAUDE_DIR/CLAUDE.personal.md" "$names"
}

# save-conventions <file> <comma-list>: rewrite the saved file when the wanted
# list differs from what it holds (empty list removes the file).
plan_save_conventions() {
  local wanted current
  wanted="$(plan_opt_in_conventions | paste -sd, -)"
  current=""
  if [[ -f "$OPT_IN_FILE" ]]; then
    current="$(
      while IFS= read -r line || [[ -n "$line" ]]; do
        line="${line%%#*}"
        line="${line## }"
        line="${line%% }"
        [[ -n "$line" ]] && printf '%s\n' "${line%.md}"
      done <"$OPT_IN_FILE" | sort -u | paste -sd, -
    )"
  fi
  # A legacy file still being read is copied across even when nothing differs.
  [[ "$wanted" == "$current" && -z "$(legacy_choice_file agent-config.conventions)" ]] && return 0
  printf 'save-conventions\t%s\t%s\n' "$OPT_IN_FILE" "$wanted"
}

# Per-machine file listing the opt-in plugins (OPT_IN_PLUGINS in setup.sh) this
# machine enabled, one name per line, # comments. Written by setup.sh.
OPT_IN_PLUGINS_FILE="$CLAUDE_DIR/agent-config.plugins"

# Names (sorted, unique) of the opt-in plugins that should be on: the saved file
# plus this run's --include, minus this run's --skip. PLUG_INCLUDE / PLUG_SKIP
# come from setup.sh; names that are not opt-in plugins are ignored.
plan_opt_in_plugins() {
  local line name s skipped
  {
    local saved_file
    saved_file="$(saved_choice_file agent-config.plugins)"
    if [[ -f "$saved_file" ]]; then
      while IFS= read -r line || [[ -n "$line" ]]; do
        line="${line%%#*}"
        line="${line## }"
        line="${line%% }"
        [[ -n "$line" ]] && printf '%s\n' "$line"
      done <"$saved_file"
    fi
    printf '%s\n' ${PLUG_INCLUDE[@]+"${PLUG_INCLUDE[@]}"}
  } | sort -u | while IFS= read -r name; do
    [[ -n "$name" ]] || continue
    in_list "$name" "${OPT_IN_PLUGINS[@]}" || continue
    skipped=0
    for s in ${PLUG_SKIP[@]+"${PLUG_SKIP[@]}"}; do
      [[ "$s" == "$name" ]] && skipped=1
    done
    [[ "$skipped" == 1 ]] || printf '%s\n' "$name"
  done
}

# save-plugins <file> <comma-list>: rewrite the saved file when the wanted list
# differs from what it holds (empty list removes the file).
plan_save_plugins() {
  local wanted current="" line
  wanted="$(plan_opt_in_plugins | paste -sd, -)"
  if [[ -f "$OPT_IN_PLUGINS_FILE" ]]; then
    current="$(
      while IFS= read -r line || [[ -n "$line" ]]; do
        line="${line%%#*}"
        line="${line## }"
        line="${line%% }"
        [[ -n "$line" ]] && printf '%s\n' "$line"
      done <"$OPT_IN_PLUGINS_FILE" | sort -u | paste -sd, -
    )"
  fi
  [[ "$wanted" == "$current" && -z "$(legacy_choice_file agent-config.plugins)" ]] && return 0
  printf 'save-plugins\t%s\t%s\n' "$OPT_IN_PLUGINS_FILE" "$wanted"
}

# The managed-section body: one "@<ref>" line per include ref.
managed_section_body() {
  local ref
  while IFS= read -r ref; do
    printf '@%s\n' "$ref"
  done < <(plan_include_refs)
}

# Plugin directories (absolute, no trailing slash) this repo ships: any
# directory under plugins/ with a .claude-plugin/plugin.json.
plan_plugin_dirs() {
  local plugin_dir
  for plugin_dir in "$REPO_ROOT"/plugins/*/; do
    plugin_dir="${plugin_dir%/}"
    [[ -f "$plugin_dir/.claude-plugin/plugin.json" ]] || continue
    printf '%s\n' "$plugin_dir"
  done
}

plan_skipped_plugins() {
  local plugin_dir name
  while IFS= read -r plugin_dir; do
    name="$(basename "$plugin_dir")"
    if is_skipped "$name" && ! { in_list "$name" "${OPT_IN_PLUGINS[@]}" && ! in_list "$name" ${PLUG_SKIP[@]+"${PLUG_SKIP[@]}"}; }; then
      printf 'skip-plugin\t%s\t%s\n' "$name" "$(exclude_reason "$name")"
    fi
  done < <(plan_plugin_dirs)
}

# personal-file migration plus the managed-section write. Prints, in order:
# the personal action (if any), then the include lines and one claude-md line
# (if the generated file needs writing).
plan_claude_md() {
  local personal="$CLAUDE_DIR/CLAUDE.personal.md"
  local current="$CLAUDE_DIR/CLAUDE.md"
  local current_moved=0

  if [[ ! -e "$personal" ]]; then
    if [[ -f "$current" && ! -L "$current" ]]; then
      printf 'personal-migrate\t%s\t%s\n' "$current" "$personal"
      current_moved=1
    else
      printf 'personal-create\t%s\n' "$personal"
    fi
  fi

  local mode=""
  if [[ "$current_moved" == 0 && -L "$current" ]]; then
    mode="replace-symlink"
  elif [[ "$current_moved" == 1 || ! -e "$current" ]]; then
    mode="create"
  elif grep -qF "$MANAGED_BEGIN" "$current"; then
    local existing_body
    existing_body="$(sed -n "/^${MANAGED_BEGIN//\//\\/}\$/,/^${MANAGED_END//\//\\/}\$/p" "$current" | sed '1d;$d')"
    if [[ "$existing_body" != "$(managed_section_body)" ]]; then
      mode="update"
    fi
  else
    mode="prepend"
  fi

  if [[ -n "$mode" ]]; then
    local ref
    while IFS= read -r ref; do
      printf 'include\t%s\n' "$ref"
    done < <(plan_include_refs)
    printf 'claude-md\t%s\t%s\n' "$mode" "$current"
  fi
}

# plan_link SRC DEST [ASSUME_ABSENT]: the plan line (if any) for linking SRC at
# DEST. ASSUME_ABSENT=1 means an earlier plan line removes DEST first, so it is
# planned as if nothing were there.
plan_link() {
  local src="$1" dest="$2" assume_absent="${3:-0}"
  if [[ "$assume_absent" != 1 ]]; then
    if [[ -L "$dest" ]]; then
      local target
      target="$(readlink "$dest")"
      if [[ "$target" == "$src" ]]; then
        return 0
      fi
      # Only take over a symlink this repo already owns, or one that is
      # already broken. ~/.claude/skills/ is shared with every other
      # skills-dir plugin, so a live symlink pointing elsewhere is theirs.
      if [[ "$target" != "$REPO_ROOT/"* && -e "$dest" ]]; then
        printf 'warn-foreign-symlink\t%s\t%s\n' "$dest" "$target"
        return 0
      fi
      printf 'relink\t%s\t%s\t%s\n' "$src" "$dest" "$target"
      return 0
    elif [[ -e "$dest" ]]; then
      printf 'warn-exists\t%s\n' "$dest"
      return 0
    fi
  fi
  printf 'link\t%s\t%s\n' "$src" "$dest"
}

# mkdir plan line, only when the directory is missing.
plan_mkdir() {
  local dir="$1"
  if [[ ! -d "$dir" ]]; then
    printf 'mkdir\t%s\n' "$dir"
  fi
}

# Link each entry of SRC_DIR into DEST_DIR, except the excluded features.
plan_dir_contents() {
  local src_dir="$1" dest_dir="$2"
  plan_mkdir "$dest_dir"
  local entry name feature
  for entry in "$src_dir"/*; do
    [[ -e "$entry" ]] || continue
    name="$(basename "$entry")"
    # Feature name = basename minus a .md suffix (this is only used for
    # commands/, whose names are built the same way in setup.sh).
    feature="${name%.md}"
    if is_skipped "$feature"; then
      printf 'skip-command\t%s\t%s\t%s\n' "$dest_dir/$name" "$(exclude_reason "$feature")" "$feature"
      continue
    fi
    plan_link "$entry" "$dest_dir/$name"
  done
}

# Unlink symlinks into SRC_DIR whose feature is now excluded (opted out after
# an earlier run linked it). Foreign symlinks and real files are left alone.
plan_prune_opted_out() {
  local dest_dir="$1" src_dir="$2"
  [[ -d "$dest_dir" ]] || return 0
  local entry target resolved name feature
  for entry in "$dest_dir"/*; do
    [[ -L "$entry" ]] || continue
    target="$(readlink "$entry")"
    resolved="$(resolve_symlink_target "$target" "$dest_dir")" || continue
    [[ "$resolved" == "$src_dir/"* ]] || continue
    name="$(basename "$entry")"
    feature="${name%.md}"
    is_skipped "$feature" || continue
    printf 'unlink\topted-out\t%s\t%s\n' "$entry" "$target"
  done
}

# plan_plugin_link_is_stale ENTRY DIR: succeeds if ENTRY (a symlink in DIR)
# points into this repo's plugins/ but is not the current link for a plugin
# that is staying installed, i.e. the stale-link prune removes it.
plan_plugin_link_is_stale() {
  local entry="$1" dest_dir="$2"
  [[ -L "$entry" ]] || return 1
  local target resolved plugin_dir
  target="$(readlink "$entry")"
  resolved="$(resolve_symlink_target "$target" "$dest_dir")" || return 1
  [[ "$resolved" == "$REPO_ROOT/plugins/"* ]] || return 1
  while IFS= read -r plugin_dir; do
    is_skipped "$(basename "$plugin_dir")" && continue
    if [[ "$entry" == "$CLAUDE_DIR/skills/$(basename "$plugin_dir")" && "$resolved" == "$plugin_dir" ]]; then
      return 1
    fi
  done < <(plan_plugin_dirs)
  return 0
}

# Unlink links this repo created that are no longer canonical: per-skill and
# per-agent links from earlier versions, and the old generic-tools name. Also
# covers a plugin opted out since an earlier run.
plan_prune_stale_plugin_links() {
  local dest_dir="$1"
  [[ -d "$dest_dir" ]] || return 0
  local entry
  for entry in "$dest_dir"/*; do
    if plan_plugin_link_is_stale "$entry" "$dest_dir"; then
      printf 'unlink\tsuperseded\t%s\t%s\n' "$entry" "$(readlink "$entry")"
    fi
  done
}

plan_plugin_links() {
  local plugin_dir name dest assume_absent
  while IFS= read -r plugin_dir; do
    name="$(basename "$plugin_dir")"
    is_skipped "$name" && continue
    dest="$CLAUDE_DIR/skills/$name"
    assume_absent=0
    # The stale-link prune above removes this dest first when it is stale.
    if plan_plugin_link_is_stale "$dest" "$CLAUDE_DIR/skills"; then
      assume_absent=1
    fi
    plan_link "$plugin_dir" "$dest" "$assume_absent"
  done < <(plan_plugin_dirs)
}

# Hook registration. Each hook's current state comes from hook_registration_state
# (scripts/settings-lib.sh): 0 registered, 1 not, 2 cannot tell (no python3),
# in which case the action is still planned so the applier reports it. A hook
# is registered in exec form (command + args); earlier shell-form entries are
# migrated in place, and retired .sh registrations are dropped.
plan_hooks() {
  local settings="$CLAUDE_DIR/settings.json" i rc_exec rc_shell rc
  for i in "${!PLUGIN_HOOK_EVENTS[@]}"; do
    rc=0
    hook_registration_state "${PLUGIN_HOOK_EVENTS[$i]}" "${PLUGIN_HOOK_LEGACY_CMDS[$i]}" "$settings" || rc=$?
    if [[ "$rc" == 0 ]]; then
      printf 'deregister-hook\t%s\t%s\n' "${PLUGIN_HOOK_EVENTS[$i]}" "${PLUGIN_HOOK_LEGACY_CMDS[$i]}"
    fi
  done
  for i in "${!PLUGIN_HOOK_EVENTS[@]}"; do
    rc_exec=0
    rc_shell=0
    hook_registration_state "${PLUGIN_HOOK_EVENTS[$i]}" "${PLUGIN_HOOK_CMDS[$i]}" "$settings" \
      "${PLUGIN_HOOK_ARGS_JSON[$i]}" || rc_exec=$?
    hook_registration_state "${PLUGIN_HOOK_EVENTS[$i]}" "${PLUGIN_HOOK_SHELL_CMDS[$i]}" "$settings" || rc_shell=$?
    if ! is_skipped "${PLUGIN_HOOK_FEATURES[$i]}"; then
      if [[ "$rc_shell" == 0 ]]; then
        printf 'migrate-hook\t%s\t%s\t%s\t%s\n' "${PLUGIN_HOOK_EVENTS[$i]}" \
          "${PLUGIN_HOOK_SHELL_CMDS[$i]}" "${PLUGIN_HOOK_CMDS[$i]}" "${PLUGIN_HOOK_ARGS_JSON[$i]}"
      elif [[ "$rc_exec" != 0 ]]; then
        printf 'register-hook\t%s\t%s\t%s' "${PLUGIN_HOOK_EVENTS[$i]}" \
          "${PLUGIN_HOOK_CMDS[$i]}" "${PLUGIN_HOOK_ARGS_JSON[$i]}"
        if [[ -n "${PLUGIN_HOOK_MATCHERS[$i]}" ]]; then
          printf '\t%s' "${PLUGIN_HOOK_MATCHERS[$i]}"
        fi
        printf '\n'
      fi
    else
      if [[ "$rc_exec" != 1 ]]; then
        printf 'deregister-hook\t%s\t%s\t%s\n' "${PLUGIN_HOOK_EVENTS[$i]}" \
          "${PLUGIN_HOOK_CMDS[$i]}" "${PLUGIN_HOOK_ARGS_JSON[$i]}"
      fi
      if [[ "$rc_shell" != 1 ]]; then
        printf 'deregister-hook\t%s\t%s\n' "${PLUGIN_HOOK_EVENTS[$i]}" "${PLUGIN_HOOK_SHELL_CMDS[$i]}"
      fi
    fi
  done
}

# settings.json values setup seeds. Written only when absent, so a value the
# user chose (including false) survives re-runs. Gated on the owning plugin so
# --skip=worktree-core leaves its setting alone too.
plan_settings() {
  local settings="$CLAUDE_DIR/settings.json"
  if ! is_skipped worktree-core && ! setting_is_set "$settings" worktree.autoPrune; then
    printf 'default-setting\t%s\t%s\t%s\n' "$settings" worktree.autoPrune true
  fi
  # Default model for new sessions. The value is JSON, hence the inner quotes.
  if ! setting_is_set "$settings" model; then
    printf 'default-setting\t%s\t%s\t%s\n' "$settings" model '"sonnet"'
    # Record that setup added it, so teardown never removes a model the user chose.
    printf 'save-model-default\t%s\tsonnet\n' "$CLAUDE_DIR/agent-config.model"
  fi
}

# Point this checkout's core.hooksPath at scripts/hooks (the opt-in pii-cleanup
# pre-commit hook). Planned only in a git checkout that ships the hook, and
# only while core.hooksPath is unset. A value that is already set is left
# alone: another spelling of this repo's own scripts/hooks (usually an absolute
# path) already runs the hook, and `./doctor.sh --fix` rewrites it to the
# relative form; any other value is the user's, and doctor warns about it.
# Gated on pii-cleanup so --skip=pii-cleanup leaves it off.
plan_git_hooks_path() {
  is_skipped pii-cleanup && return 0
  git -C "$REPO_ROOT" rev-parse --git-dir >/dev/null 2>&1 || return 0
  [[ -f "$REPO_ROOT/scripts/hooks/pre-commit" ]] || return 0
  local current
  current="$(git -C "$REPO_ROOT" config --get core.hooksPath 2>/dev/null || true)"
  [[ -n "$current" ]] && return 0
  printf 'git-hooks-path\t%s\tscripts/hooks\n' "$REPO_ROOT"
}

# Browser choice (playwright | builtin | chrome): this run's --browser
# (BROWSER_CHOICE) or the one saved by an earlier run. With none, nothing is
# planned (Playwright advice only, no deny rules). With one, the browsers not
# chosen get a permissions.deny rule and the chosen one's rule is removed.
BROWSER_FILE="$CLAUDE_DIR/agent-config.browser"
BROWSER_BUILTIN_RULE='mcp__Claude_Browser__*'
BROWSER_CHROME_RULE='mcp__claude-in-chrome__*'
plan_browser() {
  local choice="${BROWSER_CHOICE:-}" saved="" settings="$CLAUDE_DIR/settings.json"
  local saved_file
  saved_file="$(saved_choice_file agent-config.browser)"
  [[ -f "$saved_file" ]] && saved="$(head -n1 "$saved_file")"
  [[ -n "$choice" ]] || choice="$saved"
  case "$choice" in playwright | builtin | chrome) ;; *) return 0 ;; esac
  [[ "$choice" == "$saved" && -f "$BROWSER_FILE" ]] || printf 'save-browser\t%s\t%s\n' "$BROWSER_FILE" "$choice"
  local rule mode
  for rule in "$BROWSER_BUILTIN_RULE" "$BROWSER_CHROME_RULE"; do
    mode=add
    [[ "$choice" == builtin && "$rule" == "$BROWSER_BUILTIN_RULE" ]] && mode=remove
    [[ "$choice" == chrome && "$rule" == "$BROWSER_CHROME_RULE" ]] && mode=remove
    if [[ "$mode" == add ]]; then
      deny_rule_is_set "$settings" "$rule" || printf 'deny-rule\t%s\t%s\tadd\n' "$settings" "$rule"
    else
      ! deny_rule_is_set "$settings" "$rule" || printf 'deny-rule\t%s\t%s\tremove\n' "$settings" "$rule"
    fi
  done
  # Only when this run picks a choice that denies the Browser pane.
  if [[ -n "${BROWSER_CHOICE:-}" && "$choice" != builtin ]]; then printf 'warn-browser-preview\n'; fi
}

# The claude-eval wrapper on PATH: the opt-in "gateway" feature. Linked when
# selected; removed only on an explicit --skip=gateway. The link is one per
# machine but the choice is saved per config dir, so "not selected here" says
# nothing about whether another config dir wants it.
plan_gateway() {
  local src="$REPO_ROOT/bin/claude-eval" dest="$HOME/.local/bin/claude-eval"
  if ! is_skipped gateway; then
    plan_mkdir "$HOME/.local/bin"
    plan_link "$src" "$dest"
  elif in_list gateway ${PLUG_SKIP[@]+"${PLUG_SKIP[@]}"} &&
    [[ -L "$dest" && "$(readlink "$dest")" == "$src" ]]; then
    printf 'unlink\topted-out\t%s\t%s\n' "$dest" "$src"
  fi
}

# The whole install plan, in the order it must be applied.
plan_install() {
  plan_skipped_plugins
  plan_mkdir "$CLAUDE_DIR"
  plan_save_conventions
  plan_save_plugins
  plan_strip_personal_conventions
  plan_claude_md
  plan_dir_contents "$REPO_ROOT/claude/commands" "$CLAUDE_DIR/commands"
  plan_prune_opted_out "$CLAUDE_DIR/commands" "$REPO_ROOT/claude/commands"
  plan_prune_stale_plugin_links "$CLAUDE_DIR/skills"
  plan_prune_stale_plugin_links "$CLAUDE_DIR/agents"
  plan_mkdir "$CLAUDE_DIR/skills"
  plan_plugin_links
  plan_hooks
  plan_git_hooks_path
  plan_settings
  plan_browser
  plan_gateway
}
