#!/usr/bin/env bats
# bin/claude-eval, shell/gateway.zsh and `setup.sh --include=gateway`. `security` and
# `claude` are stubbed, so the real Keychain and gateway are never touched.

load helpers

setup() {
  make_sandbox
  # CI installs zsh (sh-test-sh.yml, sh-coverage.yml), so there a miss is a failure.
  if ! command -v zsh >/dev/null 2>&1; then
    [ -z "${CI:-}" ] || return 1
    skip "zsh not installed"
  fi
  printf '#!/usr/bin/env bash\n[ "$*" = "find-generic-password -s claude-gateway -w" ] && echo stub-token\n' >"$SHIM_BIN/security"
  printf '#!/usr/bin/env bash\necho "args=$*"\nenv | grep -E "^(ANTHROPIC_|CLAUDE_CONFIG_DIR)" | sort\n' >"$SHIM_BIN/claude"
  chmod +x "$SHIM_BIN/security" "$SHIM_BIN/claude"
  mkdir -p "$HOME/.claude"
  echo "https://gateway.test" >"$HOME/.claude/agent-config.gateway-url"
}

teardown() {
  destroy_sandbox
}

# A clean environment: only what is passed, so the host session's variables don't leak in.
clean() { env -i HOME="$HOME" PATH="$PATH" "$@"; }

@test "claude-eval runs the command when no host session variables are set" {
  run clean "$REPO_ROOT/bin/claude-eval" claude plugin eval
  [ "$status" -eq 0 ]
  [[ "$output" == *"args=plugin eval"* ]]
  [[ "$output" == *"ANTHROPIC_AUTH_TOKEN=stub-token"* ]]
  [[ "$output" == *"ANTHROPIC_BASE_URL=https://gateway.test"* ]]
  [[ "$output" == *"CLAUDE_CONFIG_DIR=$HOME/.claude-personal"* ]]
}

@test "claude-eval unsets host session variables" {
  run clean CLAUDECODE=1 CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST=1 CLAUDE_AGENT_SDK_VERSION=1 \
    CLAUDE_PID=1 CLAUDE_EFFORT=high KEEP_ME=1 "$REPO_ROOT/bin/claude-eval" env
  [ "$status" -eq 0 ]
  [[ "$output" == *"KEEP_ME=1"* ]]
  ! grep -qE '^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PID|CLAUDE_EFFORT)' <<<"$output"
}

@test "claude-eval: CLAUDE_GATEWAY_URL overrides the file" {
  run clean CLAUDE_GATEWAY_URL=https://other.test "$REPO_ROOT/bin/claude-eval" claude
  [ "$status" -eq 0 ]
  [[ "$output" == *"ANTHROPIC_BASE_URL=https://other.test"* ]]
}

@test "claude-eval with no URL fails with a clear error and does not run the command" {
  rm "$HOME/.claude/agent-config.gateway-url"
  run clean "$REPO_ROOT/bin/claude-eval" claude
  [ "$status" -eq 78 ]
  [[ "$output" == *"no URL"*"agent-config.gateway-url"* ]]
  [[ "$output" != *"args="* ]]
}

@test "claude-eval does not run the command when the Keychain item is missing" {
  printf '#!/usr/bin/env bash\nexit 44\n' >"$SHIM_BIN/security"
  run clean "$REPO_ROOT/bin/claude-eval" claude
  [ "$status" -ne 0 ]
  [[ "$output" != *"args="* ]]
}

@test "claude-eval with no arguments prints usage" {
  run clean "$REPO_ROOT/bin/claude-eval"
  [ "$status" -eq 64 ]
}

@test "claude-personal passes the gateway to claude without exporting it to the shell" {
  run clean zsh -c 'source "$1"; claude-personal -p hi; echo "after=${ANTHROPIC_AUTH_TOKEN:-unset}"' _ "$REPO_ROOT/shell/gateway.zsh"
  [ "$status" -eq 0 ]
  [[ "$output" == *"args=-p hi"* ]]
  [[ "$output" == *"ANTHROPIC_AUTH_TOKEN=stub-token"* ]]
  [[ "$output" == *"ANTHROPIC_BASE_URL=https://gateway.test"* ]]
  [[ "$output" == *"after=unset"* ]]
}

@test "a bare setup does not install claude-eval" {
  run "$REPO_ROOT/setup.sh" --no-companions
  [ "$status" -eq 0 ]
  [ ! -e "$HOME/.local/bin/claude-eval" ]
}

@test "--include=gateway links a working claude-eval, never prints the token, and is remembered" {
  run "$REPO_ROOT/setup.sh" --no-companions --include=gateway
  [ "$status" -eq 0 ]
  [ "$(readlink "$HOME/.local/bin/claude-eval")" = "$REPO_ROOT/bin/claude-eval" ]
  [[ "$output" == *"source $REPO_ROOT/shell/gateway.zsh"* ]]
  [[ "$output" != *"stub-token"* ]]
  run clean "$HOME/.local/bin/claude-eval" claude
  [[ "$output" == *"ANTHROPIC_AUTH_TOKEN=stub-token"* ]]
  rm "$HOME/.local/bin/claude-eval"
  run "$REPO_ROOT/setup.sh" --no-companions
  [ "$status" -eq 0 ]
  [ -L "$HOME/.local/bin/claude-eval" ]
}

@test "--skip=gateway removes the link and keeps it off" {
  "$REPO_ROOT/setup.sh" --no-companions --include=gateway
  run "$REPO_ROOT/setup.sh" --no-companions --skip=gateway
  [ "$status" -eq 0 ]
  [ ! -e "$HOME/.local/bin/claude-eval" ]
  run "$REPO_ROOT/setup.sh" --no-companions
  [ ! -e "$HOME/.local/bin/claude-eval" ]
}

@test "a setup run under another config dir leaves the link" {
  "$REPO_ROOT/setup.sh" --no-companions --include=gateway
  run env CLAUDE_CONFIG_DIR="$HOME/.claude-other" "$REPO_ROOT/setup.sh" --no-companions
  [ "$status" -eq 0 ]
  [ -L "$HOME/.local/bin/claude-eval" ]
}

@test "--list-features shows gateway as opt-in" {
  run "$REPO_ROOT/setup.sh" --list-features
  [[ "$output" == *"gateway  off (opt-in; --include=gateway)"* ]]
}

@test "--include=gateway leaves an existing claude-eval file alone" {
  mkdir -p "$HOME/.local/bin"
  echo mine >"$HOME/.local/bin/claude-eval"
  run "$REPO_ROOT/setup.sh" --no-companions --include=gateway
  [ "$status" -eq 0 ]
  [ "$(cat "$HOME/.local/bin/claude-eval")" = mine ]
}
