# Trial runs: PR 1380 (2026-12-29)

One run per arm on Opus 5.6, as subagents, each in a copy holding no history
after `3e2b661b`. Tool calls showed no `gh`, network or outside-checkout reads.

| CodeRabbit finding | Severity | Rubric | Adversarial |
|---|---|---|---|
| URL password starting with `x` exempt | Major | yes | yes |
| Multiline assignment passes commit scan | Major | no | no |
| Git failure can log the buffered patch | Major | no | no |
| Unreadable file treated as deleted | Minor | yes | yes |
| Git-quoted paths miss the allowlist | Minor | yes | yes |
| NUL anywhere skips the file | Minor | partly (UTF-16 only) | yes |
| `#` in allowlist paths | Minor | no | no |
| Quadratic line numbering | Minor | no | no |
| Line numbers in fused hunks | Minor | no | no |
| **Found** | | **3 (+1 partly)** | **4** |
| Cost, estimated from token counts | | about $0.73 | about $0.47 |
| Time | | 80 s | 78 s |

Both also reported findings CodeRabbit did not, such as unquoted secret
assignments and PGP key blocks passing. These are not hand-checked.

Both arms ran probes, so this does not measure what probing adds.
One run per arm cannot separate the arms.

# Six more cases (2026-12-29)

Same setup, one run per arm. Recall counts findings with `verdict: fixed`.

| Case | Kind | Fixed findings | Rubric | Adversarial | Rubric cost | Adversarial cost |
|---|---|---|---|---|---|---|
| zombie-mermaid-1116 | finding | 3 | 2 | 2 | $0.96 | $0.58 |
| agent-config-898 | finding | 2 | 2 | 2 | $0.83 | $0.52 |
| Gnarl-176 | finding | 3 | 3 | 3 | $0.66 | $0.41 |
| zombie-mermaid-374 | declined | 2 | 2 | 2 | $0.62 | $0.32 |
| Gnarl-198 | clean | 0 | 3 raised | 5 raised | $0.86 | $0.55 |
| agent-config-93 | clean | 0 | 3 raised | 5 raised | $0.67 | $0.40 |
| **Total** | | **10** | **9** | **9** | **$4.60** | **$2.78** |

- Both missed the same one: local `@import` rules in zombie-mermaid-1116.
- Neither repeated the finding judged invalid in zombie-mermaid-374.
- Raised counts include nits and are not hand-checked. Both arms reported some
  of the same defects on the clean cases, so those cases may not be clean.

# All 32 cases (2026-12-29)

Includes the seven runs above. One run per arm on Opus 5.6. One judge per case,
also Opus 5.6 and not told which review was which, matched findings to
`cases.json` and checked the rest against the code. Data: `judged.json`.

| Measure | Rubric | Adversarial |
|---|---|---|
| Fixed findings caught, of 84 | 45 (+4 partly) | 46 (+3 partly) |
| Other findings judged real | 141 | 169 |
| of which major | 26 | 31 |
| of which nit | 29 | 21 |
| Judged false / unsure | 0 / 0 | 2 / 2 |
| Raised a finding judged invalid | 0 cases | 0 cases |
| Review cost, estimated | about $26 | about $18 |

- Either reviewer caught 51 of the 84; neither caught 28, even partly.
- Distinct real extras: 203 (107 by both, 62 adversarial only, 34 rubric only).
- All 6 `clean` cases had a real non-nit finding, so they do not measure false alarms.
- A second-pass check of 16 random "real" extras (8 major, 8 minor) upheld all
  16. It would act on 12, and kept 5 of the 8 majors as major.
- Judges and checkers share the reviewers' model, so agreement may be optimistic.
