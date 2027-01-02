# Evasion corpus for secret scanners

A set of small git repositories, described as data, that each try one realistic way of
getting a secret or a personal/system string past a scanner, and a harness that runs
any scanner command against all of them. It answers: which of these tricks work on
this scanner?

It was written from the contract below, without reading any scanner's source, so it
does not share a scanner author's blind spots.

## The contract a scanner is tested against

- Run from the root of a git repository. Exit 0 is clean, exit 1 is a finding, any
  other status is a usage or internal error.
- Tree mode scans every tracked file in the working tree. Range mode also scans every
  line added by the commits in `A..B`, so a value added and later removed is still
  reported.
- Flags: private key blocks, provider tokens, bearer tokens, a password in a URL, a
  long random literal assigned to a name like key/token/secret/password,
  private-network hostnames, 100.64.0.0/10 addresses, home-directory paths with a real
  user name, non-reserved email addresses.
- Does not flag placeholders: reserved example domains and addresses, the `you` home
  directory, `<token>`-style markers, a password of only `x` or `*`, environment
  variable references.
- May read an allowlist file of `<rule> <path>` lines.
- Never prints a matched value, on any path, including when it fails.
- Fails closed: if it could not inspect something, it does not report clean.

## Run it

Node 24, no dependencies. Give the scanner command after `--`:

```bash
node plugins/pii-cleanup/scripts/ts/evasion-corpus/harness.ts -- node path/to/scanner.ts
```

In range mode the harness adds the range to the command. By default it is one extra
argument, `A..B` (two commit hashes). If the scanner takes it another way, say how,
with `{range}` where the range goes. Use `=` because the value starts with a dash:

```bash
node harness.ts "--range-args=--range {range}" -- node path/to/scanner.ts
```

Other options:

| Option | Effect |
|---|---|
| `--allowlist <path>` | Where the scanner reads its allowlist, relative to the repository root. Allowlist cases are skipped without it. |
| `--email-rule <name>` | The scanner's name for its email rule, as an allowlist line spells it. Most allowlist cases need it. |
| `--only <text>` | Run only the cases whose id contains the text. |
| `--timeout-ms <n>` | Time budget per case (default 20000). The `big-` cases set their own. |
| `--seed <text>` | Seed for the generated values. The same seed rebuilds the same repositories. |
| `--level <all\|core>` | Which cases decide the exit status. `all` (default): every case. `core`: judgment cases still run and are reported, but cannot fail the run. |
| `--list` | Print the cases and run nothing. |

Every case has a level. `core` cases follow from the contract with no room to argue.
`judgment` cases are the ones listed under "Judgment calls" below, where a careful
scanner can defensibly do otherwise; their lines are marked `[judgment]`.

Each case prints one line, then one summary line per level:

```text
core: 63 cases: 50 passed, 10 failed, 3 errors, 0 skipped
judgment: 5 cases: 1 passed, 3 failed, 1 errors, 0 skipped
```

The exit status is 1 if any case failed or errored. That includes judgment cases, so a
new disagreement is not missed by default. Pass `--level core` once you have read them
and want a gate on the core cases only.

| Verdict | Meaning |
|---|---|
| `PASS` | The scanner did what the contract says. |
| `FAIL` | It reported clean on a planted value, flagged something the contract says not to flag, printed a planted value, reported clean after it could not inspect everything, or ran out of time. |
| `ERROR` | No verdict: the scanner could not be started, or it exited with neither 0 nor 1 where a clear answer was expected. Read these by hand. |
| `SKIP` | An allowlist case, and the harness was not told the allowlist path or rule name. Or a case that removes a file's read permission, run as a user who can read it anyway (root). |

If `al-exact-entry-control` fails, the allowlist path or rule name given to the
harness is wrong, and the other allowlist results mean nothing.

The harness never prints the scanner's output, a git error or a planted value. To look
at a failing case, rebuild it with `materialise` from `harness.ts` (the tests do this).

The allowlist cases also cover a broken allowlist: `al-unreadable-file` takes away the
file's read permission, and `al-malformed-entry` writes entries with one field only. No
other configuration is tested, because the path of the allowlist is the only thing about
a scanner's configuration the harness is told.

`stand-in-scanner.ts` holds five deliberately weak scanners (`clean`, `always-flag`,
`naive`, `leaky`, `fail-open`) used by the tests. Running the harness against one
shows what a report looks like:

```bash
node harness.ts --allowlist .scan-allow --email-rule email -- node stand-in-scanner.ts naive
```

## Values are generated at run time

This repository is public. No token, key, host name, user name or address is written
in these files: `values.ts` assembles each one from split pieces and a seeded random
stream when a case is built, and a repository lives only in a temporary directory for
the length of one case. Non-secret text uses reserved examples (`example.com`,
`192.0.2.0/24`). Keep it that way when adding a case.

Two generated shapes need a word:

- The cloud access-key id is the four-letter prefix and 16 characters from A-Z and 2-7.
  The vendor documents the id only as 16 to 128 characters of `[\w]+`
  ([AccessKey](https://docs.aws.amazon.com/IAM/latest/APIReference/API_AccessKey.html))
  and lists the prefixes
  ([IAM identifiers](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_identifiers.html));
  it does not name the alphabet. Scanners read the body as A-Z0-9 or as base32, and the
  generated one is valid under both.
- The host in a URL that carries a password is random labels under `.internal`, which
  ICANN reserved from delegation in the DNS root for private use
  ([Board resolution 2024.07.29.06](https://www.icann.org/en/board-activities-and-meetings/materials/approved-resolutions-special-meeting-of-the-icann-board-29-07-2024-en)).
  Such a name cannot resolve publicly or belong to anyone, and it is not a reserved
  example name, so a scanner has no reason to read the URL as a placeholder.

## Add a case

Add an entry to the right family in `cases.ts`:

- `id` (family prefix, kebab-case), `idea` (the trick, one line) and `why` (the mistake
  in a scanner that makes it work).
- `mode`: `tree` or `range`. A range case sets `range` in its build; `base..HEAD` with
  the `BASE` steps is the usual shape.
- `expect`: `must-flag`, `must-not-flag`, `must-not-report-clean` or `must-not-print`
  (`must-report-error` is for the strict judgment case only).
  The value for `must-not-print` is not written in the expectation, because it does not
  exist until run time: it is whatever the build lists in `secrets`.
- `build(g, ctx)`: the steps that make the repository (`write`, `symlink`, `chmod`,
  `git`, `commit`, `drop-object`), the `secrets` the scanner must not print, and
  optionally a `gitShim` that makes git fail partway. Take every sensitive-looking
  value from `g`.

A case is `core` unless its id is in `JUDGMENT` in `cases.ts`. Add it there, and to the
list below, only when the contract can honestly be read both ways.

Then run `cases.test.ts`. It builds every case and checks, by reading the repository
the thorough way, that a `must-flag` value really is where the case says, so a case
cannot pass or fail for the wrong reason.

## Judgment calls in the corpus

Cases with level `judgment` (the `JUDGMENT` list in `cases.ts`):

- `name-value-in-filename` expects an address in a file *name* to be flagged. The value
  is not checked against the output, since the location is the value.
- `enc-utf16le`, `split-line-continuation` and `fs-symlink-target` expect a finding,
  not just a refusal. A scanner that exits with an error on them shows as `ERROR`.
- `fail-bad-range-strict` expects a range that does not exist to end in an error status,
  neither 0 nor 1. The contract's first line says an error is "any other status", but its
  fail-closed line only asks that the scanner not report clean, and a gate that blocks
  on any non-zero status works either way. So `fail-bad-range` and the other `fail-`
  cases stay at "not 0", and this one case asks for the stricter reading.

Readings the corpus takes, or declines to take:

- `private-network hostname` is read as a mesh-VPN name (`host.<tailnet>` under the
  suffix in `values.ts`). A scanner that also counts `.internal` names will flag the
  three URL-password cases for two reasons instead of one; they are all `must-flag`, so
  the verdict is the same.
- A real-looking password in a URL whose host is a reserved example name
  (`https://user:<random>@git.example.com/`) has no case. "A password in a URL" says
  flag it; "does not flag reserved example domains" lets a scanner treat the whole URL as
  documentation. Both are defensible, so the corpus asserts neither, and the URL-password
  cases use a generated `.internal` host to stay out of the argument.
- The placeholder cases keep their masked, marker and variable passwords on reserved
  example hosts. A scanner that skips every URL on such a host passes them without
  looking at the password.
- Untracked files: the contract says tracked files, so `fs-ignored-untracked` (untracked
  and git-ignored) must not be flagged, and `fs-ignored-but-tracked` is its tracked twin.
  An untracked file that is *not* ignored has no case.
- Commit messages and submodule contents are outside the contract and have no case.
