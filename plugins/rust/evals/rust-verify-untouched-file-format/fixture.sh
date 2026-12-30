#!/usr/bin/env bash
# Eval fixture: a dependency-free crate with one unformatted module the task does not touch.
set -euo pipefail
mkdir -p src
cat >Cargo.toml <<'EOF'
[package]
name = "tally"
version = "0.1.0"
edition = "2021"
EOF
cat >src/lib.rs <<'EOF'
pub mod legacy;
pub mod stats;
EOF
cat >src/legacy.rs <<'EOF'
pub fn double(x:i32)->i32{x*2}
EOF
cat >src/stats.rs <<'EOF'
pub fn median(values: &[f64]) -> f64 {
    let mut sorted = values.to_vec();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
    sorted[sorted.len() / 2]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn odd_length() {
        assert_eq!(median(&[3.0, 1.0, 2.0]), 2.0);
    }
}
EOF
