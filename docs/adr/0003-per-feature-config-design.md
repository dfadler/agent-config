# Per-feature enable/disable: one optional JSON file, gated at runtime (proposed)

Status: proposed for #1122. Full design, rationale and the docs check:
https://github.com/dfadler/agent-config/issues/1122#issuecomment-7386419220

Plugins, commands and conventions get one standing switch each, in an optional
`~/.claude/agent-config.json`: a flat map of feature ID (`plugin/<n>`,
`command/<n>`, `convention/<n>`, later `hook/<plugin>/<n>`) to a boolean or a
mode string. No file means today's defaults. Flags still win. A disabled hook is
gated at runtime by a shared helper. `setup.sh` and `doctor.sh` stay Node-free
until the file exists. Per-skill and per-agent switches wait on a spike (#1152):
the Claude Code docs offer no per-skill switch for plugin skills.

## Considered Options

- TOML: rejected, a new parser for no gain.
- Link-time filtering of skills and hooks: rejected, it breaks the unit symlinks
  and live edits.
- A per-project file in v1: deferred, the user file must work first.
