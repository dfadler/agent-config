# Personal gateway: same routing as the desktop app's Claude-Personal-Work-3p profile.
# Source from ~/.zshrc; bin/claude-eval sources it too. Setup: docs/setup.md ("Personal gateway wrapper").
# Token (Keychain): security add-generic-password -s claude-gateway -a "$USER" -w
# URL (never committed): $CLAUDE_GATEWAY_URL, else the file ~/.claude/agent-config.gateway-url.

_claude_gateway_url() {
  local file="$HOME/.claude/agent-config.gateway-url" url="${CLAUDE_GATEWAY_URL:-}"
  if [[ -z $url && -r $file ]]; then url="$(<"$file")"; fi
  if [[ -z $url ]]; then
    print -ru2 -- "claude gateway: no URL. Write it to $file or set CLAUDE_GATEWAY_URL."
    return 78
  fi
  print -r -- "$url"
}

claude-personal() {
  local url token
  url="$(_claude_gateway_url)" || return
  token="$(security find-generic-password -s claude-gateway -w)" || return
  CLAUDE_CONFIG_DIR="$HOME/.claude-personal" \
  ANTHROPIC_BASE_URL="$url" \
  ANTHROPIC_AUTH_TOKEN="$token" \
  command claude "$@"
}

claude-eval() {
  command claude-eval "$@" # ~/.local/bin/claude-eval, so non-interactive shells behave the same
}
