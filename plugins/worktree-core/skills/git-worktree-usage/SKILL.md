---
name: git-worktree-usage
description: |
  Load this before pushing to, or opening a PR from, a branch whose earlier PR
  already merged (a squash merge leaves its commits off the default branch, so
  a new PR from it shows stale history), even when only advising: it defines
  the fresh-branch and cherry-pick fix.
  Create worktrees with the `EnterWorktree` tool, never raw `git worktree add`.
  Git worktree and branch mechanics for isolating non-trivial work: locking and
  the stale-worktree sweep, picking what to parallelize by file surface, the
  repo-wide `git stash` collision hazard and its `git restore` alternative,
  branch naming, catching a branch up to a moved `main` via merge (not
  rebase), CI/coverage gotchas after a merge, conflict-resolution escalation
  levels, and PR-splitting sequencing. Also ships two SessionStart hooks that
  self-heal a project's own symlinked-worktree-directory convention and
  auto-prune merged worktrees, and a commit-branch guard hook that asks before
  a git commit lands on the default or an unrelated checked-out branch. Use when creating, entering, or cleaning up a
  git worktree, including before starting work in an existing worktree that
  another session may be using; deciding how to parallelize agent sessions across a repo;
  hitting a `git stash` collision between sessions; resolving a merge/rebase
  conflict; splitting an already-written diff into multiple PRs; or a stale
  or wrongly-linked worktree directory needs diagnosing. Do not use for a
  plain `git stash` in a single clone with no other worktrees or sessions,
  for rewriting an unpushed branch's history, or for running commands in a
  worktree the user just created.
license: MIT
metadata:
  version: "1.0.0"
---

# Git & worktree usage

**Create worktrees with the `EnterWorktree` tool, never raw `git worktree add`.**

This is the *mechanics* skill for git worktrees, branches, and conflict/PR-
splitting workflows — not the policy of *when* isolation is required (that
lives in your project's own CLAUDE.md; see the "Isolation: use git
worktrees for non-trivial work" section in this repo's global CLAUDE.md for
one example policy: use a worktree for anything beyond a one-line edit, and
never commit directly to the main working copy).

## Creating and managing worktrees

- **Create worktrees with the `EnterWorktree` tool, never raw `git worktree
  add`.** The tool applies Claude Code's own worktree conventions
  automatically — path (`.claude/worktrees/<name>`), branch naming
  (`worktree-<name>`), and locking (so a worktree in active use can't be
  collided into by another session). Raw `git worktree add` bypasses all of
  that — the tool exists because that bypass was a recurring source of pain:
  worktrees created outside the convention that this repo's own pruning
  tooling (below) then can't find.
- **A worktree is a fresh checkout of tracked files only — EnterWorktree does
  not symlink or otherwise carry over any untracked directory** (a heavy
  `node_modules`/`vendor` install, say). `worktree.symlinkDirectories` in
  `.claude/settings.json` is *not* a Claude Code setting; it's a
  project-invented convention some repos use to record which untracked
  directories they've chosen to share (via their own symlinking step —
  a post-creation script, a `WorktreeCreate` hook, whatever that project set
  up) across every worktree instead of reinstalling one copy each. If a
  project has adopted that convention, this plugin ships a SessionStart hook
  that verifies and self-heals it — see "Self-healing worktree hooks" below.
  A project that hasn't adopted it can ignore `symlinkDirectories` entirely;
  the hook no-ops when the setting is absent.
- **A subagent whose cwd was pinned at launch can't call `EnterWorktree`
  itself** — creating a worktree from inside one would mutate the parent
  session's process-wide working directory, and switching to an *existing*
  worktree by path fails too unless the subagent's own cwd already happens
  to be inside a worktree. So decide isolation at spawn time, not mid-task:
  pass `isolation: "worktree"` on the `Agent`-tool call (or the equivalent
  field in a persistent custom subagent's frontmatter) rather than having
  the subagent call `EnterWorktree` itself once it's already running —
  that's exactly the gap that pushes a subagent toward the raw-`git
  worktree add` fallback the bullet above warns against.
- **Glance at `git worktree list` periodically.** A worktree created via
  that raw-git fallback — including one a subagent was forced into before
  the point above applied — sits outside `EnterWorktree`'s bookkeeping, so
  it also sits outside Claude Code's automatic stale-worktree sweep,
  regardless of age (see the sweep's documented exceptions in the docs
  linked below). Nothing removes it but a manual `git worktree remove`.
- **Never share a linked worktree between two sessions.** The
  worktree-enforcement hook only checks that a path is a linked worktree, not
  that nobody else is using it, and nothing enforces this rule. Before
  working in an existing worktree (a PR's branch, say), run `git -C <worktree-path>
  status --short` and `git -C <worktree-path> log -3 --format='%h %cr %s'`. If anything is uncommitted
  or newer than your session start, another session may be there: stop and
  ask. If one is, create your own worktree on a child branch of that branch
  (`worktree-<name>-<you>`). Merge back only once the owning session has
  stopped using the target worktree and its branch is clean.
  These checks are best-effort: clean output does not prove nobody owns the
  worktree (an idle session is missed), so a worktree you just created yourself
  needs no confirmation or child worktree.
- **Pick what to parallelize by file surface, not by ticket.** Two tasks
  that both touch shared config (a lint config, `package.json`, a shared
  component) will conflict at merge time even if the sessions never overlap
  in time — stagger those instead of running them side by side.
- **Kill worktree-scoped background processes before removing the
  worktree.** A dev/preview server or headless browser instance started
  against worktree files keeps running after the worktree is deleted —
  nothing ties its lifetime to the worktree's, and `preview_start`/
  `.claude/launch.json` resolves against the *original* repo root
  regardless of `EnterWorktree`'s cwd switch, so such a preview is
  typically a plain `Bash` `run_in_background` process nothing else tracks.
  Before `ExitWorktree` (or otherwise abandoning the worktree), check for
  and stop anything spawned against it. Prefer the PID captured at launch
  (the background-task PID a tool returns, or `$!`) over killing by port or
  name — two worktrees can each think of "the" dev server on a shared port
  as theirs without being the same process. No PID captured? Verify first —
  `lsof -i :<port>` before killing, never `lsof -ti` piped straight into
  `xargs kill`. `--headless` narrows a browser match but isn't unique to a
  worktree; confirm a session-specific marker (working directory, launch
  command, `--user-data-dir`) before killing, and skip an ambiguous match —
  a broad `pkill` on a generic pattern can hit the user's real browser too.
Several of the bullets above describe first-class, versioned tool behavior
(isolation enforcement, automatic locking, the sweep and its documented
exceptions) rather than conventions this repo invented — see the
[official Claude Code worktrees docs](https://code.claude.com/docs/en/worktrees),
which log roughly a dozen behavior changes across recent patches, so treat
this section as a convention layer over a moving target, not a snapshot of
it.

## Self-healing worktree hooks

This plugin ships two `SessionStart` hooks (wired in `hooks/hooks.json`,
scripts under this skill's `scripts/`) that activate automatically for any
project this plugin is enabled in — nothing to add to that project's own
`.claude/settings.json`. Both are designed to be safe no-ops on a project
that hasn't opted into what they check: they only ever act on Claude-created
worktrees, they gate on being inside a git repo, and they run only locally
(a cloud/remote session has no worktrees to check). Neither can fail a
session — both catch their own errors and always exit 0.

- **`check-worktree-symlinks-hook.ts`** runs `verify-worktree-symlinks.ts
  --fix`: for a project that has adopted the `worktree.symlinkDirectories`
  convention described above, confirms each configured directory's symlink
  in the current worktree still resolves to the main checkout, and repairs
  it if not (relinks; never touches a directory that isn't a symlink, e.g.
  one already materialized into a real copy). **Off by default** — the hook
  itself does nothing until a project opts in: the `WORKTREE_SYMLINK_CHECK`
  env var (`1`/`true`/`yes`/`on` → run it; `0`/`false`/`no`/`off` → skip) or
  `worktree.symlinkCheck` in `.claude/settings.json` (`"on"` → run it;
  anything else, or no key at all → skip); default off. Once enabled, it
  additionally no-ops on a project that hasn't set
  `worktree.symlinkDirectories` — the underlying script reads that key
  separately and exits clean when it's empty. Prints a `🔗`-prefixed summary
  only when it actually found (and fixed) something.
- **`prune-merged-worktrees-hook.ts`** runs `prune-merged-worktrees.ts
  --auto`: removes any worktree under `.claude/worktrees/` (on a
  `worktree-*` or `claude/*` branch) whose pull request has already merged,
  as long as it's unlocked, has no `keep` in its name, holds no gitignored
  content besides `node_modules` (e.g. paid `evals/results/`; it is reported
  as kept), isn't the current session's own worktree, has no
  uncommitted changes, and has no commits unpushed to its upstream — or,
  lacking an upstream at all (a branch that was never individually pushed
  under its own name), has a HEAD that's already an ancestor of the
  project's main branch, meaning it carries no unique content either way.
  The commit, uncommitted changes and gitignored content are checked again just before removal,
  and a branch that has moved past its merged commit is kept.
  This is a genuine gap in Claude Code's own periodic stale-worktree sweep,
  not a duplicate of it: that sweep only ever looks at local git state (age,
  lock, clean/pushed) and only ever covers subagent and *backgrounded*
  session worktrees — it has no way to know a PR merged, and it never
  touches a worktree from an ordinary interactive session that was left open
  past merge. Requires `gh` on `PATH` and authenticated; silently skips
  (never removes anything) if either is missing, or if the GitHub API call
  itself fails — a fetch error is not the same as "nothing merged," so the
  script fails closed rather than risk removing something with a live PR.
  Separately sweeps `.claude/worktrees/` for directories git's own `worktree
  list` doesn't know about at all — wreckage from a worktree-creation call
  that made the directory but never completed `git worktree add` — removed
  only when the directory is older than 10 minutes (a concurrent session's
  own in-progress worktree creation looks identical to abandoned wreckage
  from the outside, so anything younger is left for a later sweep to judge
  instead) and holds no file or symlink anywhere in its tree. **Removal
  is off by default** — unconfigured, the hook only prints a one-line "N merged
  worktrees could be pruned; set worktree.autoPrune to enable" nudge (silent
  when there is nothing to prune). Auto-prune
  mode (highest priority first): the `WORKTREE_AUTO_PRUNE` env var
  (`0`/`false`/`no`/`off` → nudge-only; `1`/`true`/`yes`/`on` →
  auto-remove; anything else → from settings); `worktree.autoPrune` in
  `.claude/settings.json` (`true` → auto-remove; `false` → nudge-only; no
  key at all → one-line enable nudge, no removal); default: that nudge.

  A project may additionally declare `worktree.autoPruneCruftMarkers` in its
  own `.claude/settings.json` — an array of `{"path": "...", "beginMarker":
  "...", "endMarker": "..."}` entries naming tracked files some tool
  regenerates a marker-delimited block into on every run (e.g. `next dev`
  re-appending its own instructions block into a project's `CLAUDE.md`).
  `endMarker` is required, not optional: an entry missing it is silently
  ignored rather than falling back to "everything from `beginMarker` to EOF
  is the block" — that fallback couldn't tell real content appended after
  the block apart from the block itself. When a configured file's ENTIRE
  diff from `HEAD` is exactly that appended block — from the begin marker's
  own line through the end marker's own line, plus the one blank separator
  line it's always appended after, and nothing after the end marker — the
  script reverts it before the clean check. The check independently
  confirms the separator line is actually blank (not just trusting that
  whatever's there must be it) and that `HEAD`'s own line count matches
  exactly, so a real edit can't hide in that one line the way a naive
  prefix-length comparison alone would miss. This only fires once every
  other REMOVE condition already holds for that worktree; any other
  difference anywhere in the file (a real edit mixed in, or real content
  appended after the end marker) leaves it untouched, and a worktree kept
  for an unrelated reason (another dirty file, an unpushed commit) never has
  a configured file touched either. Empty/absent by default — inert for
  every project that hasn't opted in.

- **`require-worktree-hook.ts`** is a `PreToolUse` hook that enforces an
  edit policy when the current working directory is the main git checkout
  rather than a linked worktree. It checks `git rev-parse --git-dir`: a
  path ending in `.git/worktrees/<name>` is a linked worktree (always
  allowed); `.git` or any absolute path ending at `.git` is the main
  checkout, where the configured enforce mode applies. **Off by default** —
  the hook does nothing until a project opts in. Enforce mode (highest
  priority first): the `WORKTREE_ENFORCE` env var (`0`/`false`/`no`/`off` →
  off; `warn` → warn; `block` → block; anything else → from settings);
  `worktree.enforce` in `.claude/settings.json` (`"block"` / `"warn"` /
  `"off"`); default `"off"`. In `"block"` mode the hook exits 2 (the only
  blocking code) with an explanation so the model can recover by calling `EnterWorktree` first. In
  `"warn"` mode it prints a notice and allows the edit through — useful for
  repos where occasional main-checkout edits are acceptable but a reminder
  is still wanted. Skipped entirely in cloud/remote sessions and in non-git
  directories.

- **`commit-branch-guard-hook.ts`** is a `PreToolUse` hook on Bash that
  asks (never blocks) before a `git commit` when the checked-out branch is
  the default branch, or when the main checkout's branch is already ahead of
  the default (commits this session may not own). A linked worktree on its
  own branch and a detached HEAD pass silently. On by default as a prompt;
  `WORKTREE_COMMIT_GUARD=off` or `worktree.commitGuard: "off"` turns it off.
  Skipped in cloud/remote sessions and non-git directories.

Both underlying scripts (`scripts/ts/verify-worktree-symlinks.ts`,
`scripts/ts/prune-merged-worktrees.ts` under the plugin root; run with
`node <script>.ts`, current Node per `.nvmrc`) are also usable standalone — real exit
codes, `--help`, no hook-only quieting — for a human running them by hand or a
project wiring its own automation around them instead of the shipped hook.

## The `git stash` collision hazard

- **If the main checkout is already dirtied before you realize you should
  be in a worktree, don't migrate the change with `git stash push --
  <file>`** on any file a concurrent session might also be editing (a
  shared README, a shared config) — stash pathspec operates on the whole
  file, so it sweeps up their in-progress hunks too, briefly removing their
  work and dragging it onto your branch. Instead, enter a clean worktree
  from the up-to-date default branch and re-apply only your own hunks
  there.
- **`git stash` is repo-wide, not per-worktree** — `refs/stash` lives in
  the shared `.git` directory, so two sessions in different worktrees
  pushing around the same time interleave into one stack, and a plain
  `git stash pop` in either one can pop the *other* session's entry,
  silently applying a stranger's diff into your working tree. For a scoped
  "revert these known files, then restore" need (e.g. a before/after
  screenshot), skip `git stash` entirely — `git restore --source=HEAD
  --worktree -- <files>` (Git 2.23+; touches only the worktree, unlike
  `git checkout HEAD -- <files>`, which also resets the index) plus a
  filesystem copy as your own backup never touches repo-wide state. If it
  already happened, check `git stash list`/`git stash show` first — a
  conflicted `pop` leaves the entry there. Only if it's genuinely gone is a
  stash entry just a dangling commit: `git fsck --no-reflog --unreachable
  --dangling`, then inspect candidates with `git show`/`git log` (fsck
  itself has no way to filter by message or date) to find the one matching
  your own `-m` text and a recent author-date, then `git stash apply <sha>`
  (never `pop`) once you've found your entry.

## CI and branch hygiene after a merge

- **After merging a PR that adds or tightens an enforcing CI rule** (a new
  lint rule, a stricter type check), re-run that check against a fresh
  default branch and sweep any stragglers in a follow-up — branches cut
  *before* the rule-adding PR merged carry violations their own (pre-rule)
  CI never saw, so the default branch can go red on merge despite every
  individual PR having been green.
- **A coverage gate can fail a PR that only adds tests, never removes
  any**, the first time it measures a file the coverage run had never
  executed before. A trace-based coverage tool (kcov, and others like it)
  treats never-executed code as invisible, not as a counted zero — a file
  the run never touches contributes nothing to the denominator, whether or
  not it has a dedicated test (indirect execution via another script's
  test counts too). The first PR to actually execute that file under
  coverage makes every line in it visible for the first time; if that new
  execution only exercises part of the file, the rest now drags the
  aggregate percentage down, and the floor can fail even though coverage
  strictly improved (dfadler/agent-config#106 is a real instance). The fix
  is to finish covering the newly-visible file, not to lower the threshold.
- **A branch whose PR has merged is dead: never push to it or open a PR
  from it.** A squash merge leaves the branch's commits unreachable by SHA
  on the default branch, so a reachability check wrongly says "unmerged",
  and a new PR from that branch carries every pre-squash commit again
  (a one-line follow-up showed as a 22-file diff). Pushing to the deleted
  remote branch also re-creates it, so a final commit can *look* merged
  without being on the default branch. Verify against the PR's own state,
  not the branch name: `gh pr list --head <branch> --state merged` (it
  matches the branch name only, so add `--json headRepositoryOwner` when
  forks are involved). For a follow-up change, `git fetch origin main`, cut a fresh
  branch from `origin/main` and cherry-pick only the new commit. Before
  `gh pr create`, fetch again and run `git log --oneline origin/main..HEAD`:
  it must list only your new commit. `git diff --stat origin/main...HEAD`
  shows scope only; it misses stale commits that touch the same files.

## Catching up a branch that already has an open PR

- **Once a branch has an open PR, catch it up to a moved `main` via merge,
  not rebase** — every merge in this repo's history already is one.
  Rewriting a branch under active review invalidates the PR's diff view
  and detaches anchored review comments (the golden-rule-of-rebasing
  reasoning). Rebase freely before a PR exists.

## Verifying a resolved conflict or a claimed-intact commit range

- **Before trusting a resolved conflict, or a PR claiming to carry a commit
  range forward intact, diff the result against the side it's supposed to
  match and name every surviving delta** (`git diff <split-branch>
  <source-branch> -- <paths>`, empty = safe) rather than trusting a
  read-through — this also catches a dropped commit when splitting.

## Conflict resolution: when to escalate

Give conflict resolution the same three-way shape `pr-babysit`'s
`address-reviews` step already uses for review comments, instead of
treating "merge, resolve, commit, push" as unconditional:

- **Resolve confidently** when both sides' intent traces to a primary
  source (a commit, PR, or issue) and reconciles without inventing
  unspecified behavior.
- **Resolve with a named trade-off**, stated in the commit message, when
  reconciling needs a judgment call (e.g. one side wins because it matches
  the merge's goal).
- **Escalate** — only when neither side's intent is recoverable, or it's a
  genuine product decision rather than a text-reconciliation problem. Pause
  the merge in place rather than `--abort`ing it, but never stage or commit
  a file that still contains `<<<<<<<`/`=======`/`>>>>>>>` markers; write
  the ambiguity summary somewhere other than the conflicted file itself.

The diff-against-claimed-source check above applies to whichever of the
three a conflict lands in.

## Splitting a large or already-written PR

- **Default to sequential PRs against `main`, coordinated in prose** — a
  `## Sequencing` section in the PR body naming every related PR and what
  happens under each merge order.
- **Reserve branch-off-branch PRs (`gh pr create --base <other-pr-branch>`)
  for the rare case of two split pieces in flight at once** — no extra
  tooling needed, but if the base PR's branch changes underneath it, catch
  the dependent branch up by merging the base branch in, the same as the
  merge-not-rebase rule above (never `git rebase --onto` a dependent branch
  that already has its own open PR).
- **When mechanically splitting an already-written diff, re-verify the
  claimed range against the source branch's live tip before opening the
  PR, and never cherry-pick from a locked worktree** — a lock means "still
  changing," not "safe to snapshot" (dfadler/agent-config#65 shipped a
  known leak this way). Use the diff-against-claimed-source check above to
  confirm a claimed range landed intact.

## Concurrency: how many parallel sessions to run

Parallel sessions need their own budget, not just their own worktree. Pick a number;
don't default to "as many as fit."

- **Default to roughly 2-5 concurrent agents.** Review bandwidth binds first: past that
  range, diffs arrive faster than they can be reviewed well. Go higher only with a
  concrete plan for who reviews the extra output.
- **Usage/rate-limit quota scales roughly with concurrent sessions**
  ([docs](https://code.claude.com/docs/en/agents)). Burst rate-limiting, distinct from
  monthly quota exhaustion, has hit users on the highest-paid tier when 5-10 sessions
  were launched in quick succession (`anthropics/claude-code#53922`, `#62426`). Stagger
  session starts.
- **Cost scales with concurrency too.** A dated ballpark: ~$50-130/day for 5-10
  parallel agents at 2026 pricing. An order-of-magnitude estimate, not a live quote.
