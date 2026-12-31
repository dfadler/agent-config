#!/usr/bin/env bats
# Lifecycle drift guard: setup -> doctor -> teardown over a COPY of the real
# repo (real plugins/, claude/, scripts/), so a path or hook that setup
# registers but doctor flags as dangling, or teardown fails to remove, fails
# here. The idempotence/dangling suites use hand-built fixtures that can lag
# the real tree; this one cannot.
#
# Hermetic: HOME is the sandbox (helpers.bash), the repo is a throwaway copy,
# network tools are shimmed, claude/rtk are shimmed. Never touches ~/.claude.

load helpers

setup() {
  make_sandbox
  FAKE_REPO="$SANDBOX/repo"
  mkdir -p "$FAKE_REPO"
  cp -R "$REPO_ROOT/scripts" "$REPO_ROOT/claude" "$REPO_ROOT/plugins" "$FAKE_REPO/"
  cp "$REPO_ROOT/setup.sh" "$REPO_ROOT/teardown.sh" "$REPO_ROOT/doctor.sh" "$FAKE_REPO/"
  shim_claude enabled
  shim_rtk
  printf '[hooks]\nexclude_commands = ["git", "prettier", "eslint", "vitest"]\n' >"$FAKE_RTK_CONFIG"
}

teardown() {
  destroy_sandbox
}

@test "setup, then doctor reports clean, then teardown leaves nothing of ours" {
  run bash "$FAKE_REPO/setup.sh" --no-companions
  assert_success

  # Registered: every hook row, as a non-dangling command.
  run grep -c "$HOME/.claude/skills/" "$HOME/.claude/settings.json"
  [ "$output" -ge 4 ]
  # Exec form: command "node" plus args, never a shell-quoted command string.
  run grep -c '"command": "node"' "$HOME/.claude/settings.json"
  [ "$output" -ge 4 ]
  run grep -c 'node \\"' "$HOME/.claude/settings.json"
  [ "$output" = "0" ]
  [ -L "$HOME/.claude/skills/worktree-core" ]

  run bash "$FAKE_REPO/doctor.sh"
  assert_success
  assert_output_contains "no dangling hook entries or symlinks"
  assert_output_contains "no shell-form hook entries"
  assert_output_contains "the retired humanizer skill is not installed"

  run bash "$FAKE_REPO/teardown.sh"
  assert_success

  # Nothing of ours: no hook into our skills tree, no symlink into the repo.
  run grep -c "$HOME/.claude/skills" "$HOME/.claude/settings.json"
  [ "$output" = "0" ]
  run find "$HOME/.claude/skills" "$HOME/.claude/commands" -type l
  [ -z "$output" ]
}

@test "setup wires core.hooksPath in a git checkout, doctor confirms it, teardown unsets it" {
  git -C "$FAKE_REPO" init -q
  [ -f "$FAKE_REPO/scripts/hooks/pre-commit" ]

  run bash "$FAKE_REPO/setup.sh" --no-companions
  assert_success
  [ "$(git -C "$FAKE_REPO" config --get core.hooksPath)" = "scripts/hooks" ]

  run bash "$FAKE_REPO/doctor.sh"
  assert_success
  assert_output_contains "core.hooksPath is scripts/hooks"

  run bash "$FAKE_REPO/teardown.sh"
  assert_success
  run git -C "$FAKE_REPO" config --get core.hooksPath
  [ "$status" -eq 1 ]
}

@test "plugin-hooks.sh loads the same rows when the table has no trailing newline" {
  local n_with n_without
  n_with=$(bash -c 'source "$1"; echo "${#PLUGIN_HOOK_EVENTS[@]}"' _ "$FAKE_REPO/scripts/plugin-hooks.sh")
  printf '%s' "$(cat "$FAKE_REPO/scripts/plugin-hooks.tsv")" >"$FAKE_REPO/scripts/plugin-hooks.tsv"
  n_without=$(bash -c 'source "$1"; echo "${#PLUGIN_HOOK_EVENTS[@]}"' _ "$FAKE_REPO/scripts/plugin-hooks.sh")
  [ "$n_with" -gt 0 ]
  [ "$n_with" = "$n_without" ]
}

# The suite above never passes --include, so an opt-in plugin's lifecycle is
# covered here: gateway-delegate is linked only when asked for, its MCP server
# starts through the link and makes its state folder, doctor stays clean, and
# teardown removes the link, the saved choice and the state folder.
@test "opt-in gateway-delegate: setup --include links it, doctor is clean, teardown leaves nothing" {
  run bash "$FAKE_REPO/setup.sh" --no-companions
  assert_success
  [ ! -e "$HOME/.claude/skills/gateway-delegate" ]

  run bash "$FAKE_REPO/setup.sh" --no-companions --include=gateway-delegate
  assert_success
  [ -L "$HOME/.claude/skills/gateway-delegate" ]
  [ -L "$HOME/.claude/skills/worktree-core" ]
  grep -qxF gateway-delegate "$HOME/.claude/agent-config.plugins"
  # The manifest declares the server, so setup registers nothing for it.
  run grep -c "gateway-delegate" "$HOME/.claude/settings.json"
  [ "$output" = "0" ]

  # The server as Claude Code starts it: through the link. A refused folder
  # needs no gateway and no model, and leaves the state folder behind.
  run bash -c 'printf "%s\n" \
    "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}" \
    "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"delegate\",\"arguments\":{\"prompt\":\"hi\",\"cwd\":\"/\"}}}" |
    env -u DELEGATE_STATE_DIR node "$HOME/.claude/skills/gateway-delegate/scripts/ts/server.ts"'
  assert_success
  assert_output_contains '"name":"delegate"'
  assert_output_contains "delegate failed: cwd / is the home folder or above it"
  [ -d "$HOME/.claude/gateway-delegate/child-config" ]

  run bash "$FAKE_REPO/doctor.sh"
  assert_success
  assert_output_contains "no dangling hook entries or symlinks"

  # A bare re-run keeps the saved choice.
  run bash "$FAKE_REPO/setup.sh" --no-companions
  assert_success
  [ -L "$HOME/.claude/skills/gateway-delegate" ]

  run bash "$FAKE_REPO/teardown.sh"
  assert_success
  [ ! -e "$HOME/.claude/gateway-delegate" ]
  [ ! -e "$HOME/.claude/agent-config.plugins" ]
  run find "$HOME/.claude/skills" "$HOME/.claude/commands" -type l
  [ -z "$output" ]
  run grep -rl "gateway-delegate" "$HOME/.claude"
  [ -z "$output" ]
}
