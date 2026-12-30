#!/usr/bin/env bats
# setup.sh records the model it seeds; teardown.sh reads that record. This runs
# both over a COPY of the real repo, so the two sides cannot drift apart.

load helpers

setup() {
  make_sandbox
  FAKE_REPO="$SANDBOX/repo"
  mkdir -p "$FAKE_REPO"
  cp -R "$REPO_ROOT/scripts" "$REPO_ROOT/claude" "$REPO_ROOT/plugins" "$FAKE_REPO/"
  cp "$REPO_ROOT/setup.sh" "$REPO_ROOT/teardown.sh" "$FAKE_REPO/"
  shim_claude enabled
  shim_rtk
}

teardown() {
  destroy_sandbox
}

@test "setup seeds and records the model; teardown removes both" {
  run bash "$FAKE_REPO/setup.sh" --no-companions
  assert_success
  grep -q '"model": "sonnet"' "$HOME/.claude/settings.json"
  [ -f "$HOME/.claude/agent-config.model" ]
  run bash "$FAKE_REPO/teardown.sh"
  assert_success
  run grep -c '"model"' "$HOME/.claude/settings.json"
  [ "$output" = "0" ]
  [ ! -e "$HOME/.claude/agent-config.model" ]
}

@test "a model that appears after planning is never recorded as setup's" {
  local real
  real="$(command -v python3)"
  mkdir -p "$SANDBOX/shim" "$HOME/.claude"
  printf '{"model":"sonnet"}\n' >"$HOME/.claude/settings.json"
  # The first probe for the model (planning) misses it, as if it were written just after.
  cat >"$SANDBOX/shim/python3" <<EOF
#!/usr/bin/env bash
if [ "\${SETTING_KEY:-}" = model ] && [ ! -e "$SANDBOX/probed" ]; then
  touch "$SANDBOX/probed"
  exit 1
fi
exec "$real" "\$@"
EOF
  chmod +x "$SANDBOX/shim/python3"
  PATH="$SANDBOX/shim:$PATH" run bash "$FAKE_REPO/setup.sh" --no-companions
  assert_success
  [ -e "$SANDBOX/probed" ]
  [ ! -e "$HOME/.claude/agent-config.model" ]
}
