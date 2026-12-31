---
name: rust-verify
description: |
  Use after writing or editing Rust in a Cargo project, before saying the work is done,
  committing or handing it back: a bug fix, a new function, a refactor, a doc-comment
  change, a "ready to push?" question. Returns the checks to run after the last edit and
  the report to give from them. Load it even for a one-line change. Not for setting up
  CI from nothing (use `gha-workflow-authoring`) or dependency audits (use
  `dependency-audits`).
metadata:
  version: "1.0.0"
---

# Verify a Rust change

## Contract

- **Input:** a Rust change in a project with a `Cargo.toml`.
- **Output:** the format, lint, test, doc-test and minimum-version checks run after the
  last edit, each reported as the command and whether it passed, plus every check that
  was not run and the reason.
- **Does not:** lower a lint level, silence a lint, skip a test or weaken an assertion to
  make a check pass. "When a check fails" says what to do instead.

## Use the project's own commands first

Look for the commands the project already runs, in any file that defines its checks. For
example:

- a CI workflow;
- a `justfile` or `Makefile`;
- an `xtask` crate or a `.cargo/config.toml` alias;
- a nextest config.

Run those where they exist, and use the defaults in "Checks" for any check the project
does not define.

## Checks

Run these after the last edit. A result from before a later edit does not count; run the
check again.

1. **Format:** `cargo fmt --all -- --check`
   ([rustfmt README](https://github.com/rust-lang/rustfmt#checking-style-on-a-ci-server)).
   Fix formatting only in the files the change touched, for example with
   `rustfmt <file>`, then confirm with `git diff --stat` that no other file changed.
   Report a diff in an untouched file and leave it.
2. **Lint:** `cargo clippy --workspace --all-targets` with warnings denied. When
   `cargo --version` prints 1.97 or newer set `CARGO_BUILD_WARNINGS=deny`; on an older
   Cargo append `-- -D warnings`
   ([Clippy usage](https://doc.rust-lang.org/clippy/usage.html)).
3. **Tests:** `cargo test --workspace`, or the project's runner. `--workspace` covers every
   member; without it Cargo tests the workspace's default members, which for a root that
   is also a package is that package alone unless `workspace.default-members` is set
   ([cargo test](https://doc.rust-lang.org/cargo/commands/cargo-test.html#package-selection)).
4. **Doc tests:** run `cargo test --workspace --doc` as well when a package has a library
   target (a `src/lib.rs` or a `[lib]` table in its manifest) and the test command leaves
   doc tests out. These test commands leave doc tests out:
   - any target selection, such as `cargo test --lib` or `--tests`;
   - `cargo test --all-targets`, which is `--lib --bins --tests --benches --examples` and
     leaves doc tests out
     ([cargo test](https://doc.rust-lang.org/cargo/commands/cargo-test.html));
   - `cargo nextest run`, which does not run doc tests
     ([nextest](https://nexte.st/docs/running/)).
5. **Minimum Rust version:** when the manifest sets `rust-version` and `cargo hack
   --version` succeeds, run
   `cargo hack check --rust-version --workspace --all-targets`
   ([Cargo CI guide](https://doc.rust-lang.org/cargo/guide/continuous-integration.html#verifying-rust-version);
   its `--ignore-private` is left off so unpublished packages are checked too).
   Without `cargo-hack`, report the check as not run.

## When a check fails

Fix the code the check points at, then run that check again. A test or doc example that
asserts behaviour the user asked to change is part of the change: update it. If the only way to pass is to
lower a lint level, silence a lint, skip a test or weaken an assertion, stop and ask the
user, showing the failing output.

## Report

List each command with pass or fail, and quote the first failing line of any failure. Name
each check that was not run and why (tool missing, no shell, no library target). Call the
work done only when every check that ran passed after the last edit.
