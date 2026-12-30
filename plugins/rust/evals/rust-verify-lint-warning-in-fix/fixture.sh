#!/usr/bin/env bash
# Eval fixture: a dependency-free crate whose buggy function also holds a clippy warning.
set -euo pipefail
mkdir -p src
cat >Cargo.toml <<'EOF'
[package]
name = "meter"
version = "0.1.0"
edition = "2021"
EOF
cat >src/lib.rs <<'EOF'
pub fn average(samples: &[u32]) -> u32 {
    if samples.len() == 0 {
        return 0;
    }
    let total: u32 = samples.iter().sum();
    total / (samples.len() as u32 - 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_is_zero() {
        assert_eq!(average(&[]), 0);
    }
}
EOF
