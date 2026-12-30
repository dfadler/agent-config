## Link files by absolute path

A markdown link to a file resolves against the session's folder, so a relative href
like `[foo.ts](src/foo.ts)` does nothing when the file is in another repo, a worktree,
`~/.claude/`, a vault, or the scratchpad. When you mention a file the user may want to
open, make the href an absolute path:

- `[foo.ts](/Volumes/Development/repo/src/foo.ts)`, with `:line` after the path for a
  line (`.../foo.ts:42`). Keep the link text short: the basename or relative path.
- This overrides a host instruction to use paths relative to the working directory.
- Applies to every file you point at: summaries, findings, drafts, plans.
- A path outside the session's folders may still not open in the app's file pane.
  Say it is outside the session instead of presenting it as a working link.
