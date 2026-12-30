---
name: rust-gotchas
description: |
  Use when a Cargo workspace member inherits a dependency with `workspace = true` and
  sets, or wants to set, `default-features` on it: editing such a `Cargo.toml` line, or
  answering whether it takes effect or where the setting belongs. Returns the manifest
  the setting goes in for that package's edition and Rust version. Load it even when the
  answer looks obvious. Not for dependency audits (use `dependency-audits`) or the checks
  to run after a change (use `rust-verify`).
metadata:
  version: "1.0.0"
---

# Rust gotchas

## Contract

- **Input:** a workspace member's `Cargo.toml` with a dependency inherited through
  `workspace = true`, and the root manifest's `[workspace.dependencies]` entry for it.
- **Output:** whether the member's `default-features` setting takes effect, and the line
  to change in the member or the root manifest.
- **Does not:** change `edition` or `rust-version` to make the member line work, unless
  the user asked for that change.

## Inherited `default-features`

1. Read `edition` and `rust-version` in the member's `Cargo.toml`. A value of
   `{ workspace = true }` is set under `[workspace.package]` in the workspace root.
   When `rust-version` is absent, use the version `cargo --version` prints or the pinned
   toolchain. With no version from either, say so and leave the root entry unchanged.
2. In an edition 2024 package whose Rust version (declared, or the Cargo in use when none
   is declared) is 1.99 or newer,
   `serde = { workspace = true, default-features = false }` in the member overrides the
   workspace value. Leave the root entry as it is.
3. In any other package the member line may be ignored or rejected
   ([specifying dependencies](https://doc.rust-lang.org/stable/cargo/reference/specifying-dependencies.html)). Set
   `default-features = false` on the `[workspace.dependencies]` entry, and add the
   features back in each member that needs them.
