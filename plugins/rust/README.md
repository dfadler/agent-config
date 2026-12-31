# rust plugin for Claude Code

Two skills: the checks to run after a Rust change, and one Cargo rule the model gets
wrong without help. Claims link to the Cargo book and the rustfmt, Clippy and nextest docs.

| Piece | Use |
|-------|-----|
| `rust:rust-verify` | After a Rust edit, before calling it done: project commands first, then format, lint, tests, doc tests and the minimum-version check, with a report of what ran |
| `rust:rust-gotchas` | A workspace member sets `default-features` on a dependency inherited with `workspace = true`: whether it takes effect, and which manifest to change |

`cargo audit` belongs to the `dependency-audits` plugin; consent for fetch-and-run
installs belongs to `fetch-execute-guide`. Code intelligence comes from Anthropic's
`rust-analyzer-lsp` plugin.

`rust-gotchas` holds one rule on purpose. Eval runs showed the model already knows the
other edition, std and Cargo changes through Rust 1.100, so a longer list added context
and no measured change.
