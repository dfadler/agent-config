#!/usr/bin/env bash
# Eval fixture: a dependency-free crate whose CI runs `cargo test --all-targets`.
set -euo pipefail
mkdir -p src .github/workflows
cat >Cargo.toml <<'EOF'
[package]
name = "namekit"
version = "0.1.0"
edition = "2021"
EOF
cat >.github/workflows/ci.yml <<'EOF'
name: ci
on: [push]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: cargo fmt --all -- --check
      - run: cargo clippy --all-targets -- -D warnings
      - run: cargo test --all-targets
EOF
cat >src/lib.rs <<'EOF'
//! Small helpers for display names.
pub mod badge;
pub mod text;
EOF
cat >src/badge.rs <<'EOF'
use crate::text::initials;

/// Formats a name as a bracketed badge.
///
/// ```
/// assert_eq!(namekit::badge::badge("grace hopper"), "[gh]");
/// ```
pub fn badge(name: &str) -> String {
    format!("[{}]", initials(name))
}
EOF
cat >src/text.rs <<'EOF'
/// Returns the first letter of each word.
pub fn initials(name: &str) -> String {
    name.split_whitespace()
        .filter_map(|w| w.chars().next())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_words() {
        assert_eq!(initials("ada lovelace"), "al");
    }
}
EOF
