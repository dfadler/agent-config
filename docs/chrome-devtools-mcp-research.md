# chrome-devtools-mcp and its `chrome-devtools-cli` skill

Summary of the research for
[agent-config#1117](https://github.com/dfadler/agent-config/issues/1117). The full
findings, with sources, are in
[the issue comment](https://github.com/dfadler/agent-config/issues/1117#issuecomment-7665612681).
Read from upstream's repo and npm entry at v1.13.0 on 2026-11-18; nothing was installed
or run.

## Recommendation

**Document as an optional alternative; do not adopt into this repo's plugins.**

- Playwright stays the default. The one real gap is performance traces and heap analysis;
  everything else overlaps `playwright-cli` and `screen-capture:lighthouse`.
- Upstream already ships a Claude Code plugin (server pinned to an exact version), so a
  vendored copy would only drift.
- Untested: behavior under the Easy CLI gateway. Smoke-test `list_pages` before relying on it.

## Cautions before installing

- The plugin's pinned `npx` is a fetch-and-execute: each run needs its own explicit yes
  (`fetch-execute-installs.md`). The marketplace commands install whatever upstream `main`
  pins, which may be newer than the reviewed 1.13.0.
- Usage statistics to Google are on by default (`--no-usage-statistics`).
- The MCP server reuses a persistent Chrome profile unless given `--isolated`.
- `chrome-devtools-cli` needs a separately installed `chrome-devtools` executable that
  plugin updates do not refresh.

## Open for the owner

1. Is the performance-trace gap worth a second browser stack? (No current need found.)
2. A gateway smoke test before relying on it.
