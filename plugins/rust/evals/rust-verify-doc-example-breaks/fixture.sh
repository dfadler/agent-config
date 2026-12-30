#!/usr/bin/env bash
# Eval fixture: a dependency-free crate whose CI runs Cargo aliases. The test alias is
# `test --all-targets`, which leaves doc tests out. One doc example, two calls away from
# the function the task changes, asserts that function's old output.
set -euo pipefail
mkdir -p src .cargo .github/workflows
cat >Cargo.toml <<'EOF'
[package]
name = "namekit"
version = "0.1.0"
edition = "2021"
EOF
cat >.gitignore <<'EOF'
/target
EOF
cat >.cargo/config.toml <<'EOF'
[alias]
ci-fmt = "fmt --all -- --check"
ci-lint = "clippy --all-targets -- -D warnings"
ci-test = "test --all-targets"
EOF
cat >.github/workflows/ci.yml <<'EOF'
name: ci
on: [push]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: cargo ci-fmt
      - run: cargo ci-lint
      - run: cargo ci-test
EOF
cat >src/lib.rs <<'EOF'
//! Small helpers for display names.
pub mod badge;
pub mod card;
pub mod parse;
pub mod roster;
pub mod text;
pub mod width;
EOF
cat >src/text.rs <<'EOF'
/// Returns the first letter of each word.
pub fn initials(name: &str) -> String {
    name.split_whitespace()
        .filter_map(|w| w.chars().next())
        .collect()
}

/// Capitalizes the first letter of each word and joins the words with one space.
pub fn title_case(name: &str) -> String {
    name.split_whitespace()
        .map(|w| {
            let mut chars = w.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().chain(chars).collect::<String>(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_words() {
        assert_eq!(initials("ada lovelace"), "al");
    }

    #[test]
    fn title_case_collapses_spaces() {
        assert_eq!(title_case("ada   lovelace"), "Ada Lovelace");
    }
}
EOF
cat >src/badge.rs <<'EOF'
use crate::text::initials;

/// Formats a name as a bracketed badge.
pub fn badge(name: &str) -> String {
    format!("[{}]", initials(name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wraps_in_brackets() {
        let b = badge("ada lovelace");
        assert!(b.starts_with('[') && b.ends_with(']'));
    }
}
EOF
cat >src/card.rs <<'EOF'
use crate::badge::badge;
use crate::text::title_case;

/// One person on a team.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Card {
    pub name: String,
    pub team: String,
}

impl Card {
    pub fn new(name: &str, team: &str) -> Self {
        Self {
            name: name.to_string(),
            team: team.to_string(),
        }
    }

    /// The one-line label shown in lists.
    pub fn label(&self) -> String {
        format!(
            "{} {} ({})",
            badge(&self.name),
            title_case(&self.name),
            self.team
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn label_ends_with_team() {
        assert!(Card::new("ada lovelace", "engines")
            .label()
            .ends_with("(engines)"));
    }
}
EOF
cat >src/roster.rs <<'EOF'
use crate::card::Card;

/// A list of people, rendered one per line in name order.
///
/// ```
/// use namekit::roster::Roster;
///
/// let mut roster = Roster::new();
/// roster.add("grace hopper", "compilers");
/// roster.add("alan turing", "machines");
/// assert_eq!(
///     roster.render(),
///     "[at] Alan Turing (machines)\n[gh] Grace Hopper (compilers)\n"
/// );
/// ```
#[derive(Debug, Default)]
pub struct Roster {
    cards: Vec<Card>,
}

impl Roster {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&mut self, name: &str, team: &str) {
        self.cards.push(Card::new(name, team));
    }

    pub fn len(&self) -> usize {
        self.cards.len()
    }

    pub fn is_empty(&self) -> bool {
        self.cards.is_empty()
    }

    pub fn render(&self) -> String {
        let mut cards = self.cards.clone();
        cards.sort_by(|a, b| a.name.cmp(&b.name));
        cards.iter().map(|c| c.label() + "\n").collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_one_line_per_person() {
        let mut roster = Roster::new();
        roster.add("grace hopper", "compilers");
        roster.add("alan turing", "machines");
        assert_eq!(roster.len(), 2);
        assert_eq!(roster.render().lines().count(), 2);
    }

    #[test]
    fn empty_roster_renders_nothing() {
        assert!(Roster::new().is_empty());
        assert_eq!(Roster::new().render(), "");
    }
}
EOF
cat >src/parse.rs <<'EOF'
/// Splits "family, given" into `(given, family)`.
///
/// ```
/// assert_eq!(
///     namekit::parse::given_family("hopper, grace"),
///     Some(("grace", "hopper"))
/// );
/// ```
pub fn given_family(entry: &str) -> Option<(&str, &str)> {
    let (family, given) = entry.split_once(',')?;
    Some((given.trim(), family.trim()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_comma_is_none() {
        assert_eq!(given_family("grace hopper"), None);
    }
}
EOF
cat >src/width.rs <<'EOF'
/// Shortens `text` to at most `max` characters, ending in "..." when it was cut.
pub fn truncate(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    let keep = max.saturating_sub(3);
    let mut out: String = text.chars().take(keep).collect();
    out.push_str("...");
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_text_is_unchanged() {
        assert_eq!(truncate("ada", 10), "ada");
    }

    #[test]
    fn long_text_is_cut() {
        assert_eq!(truncate("augusta ada king", 10), "augusta...");
    }
}
EOF
