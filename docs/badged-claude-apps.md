# Separate Claude desktop apps with their own badge (macOS)

How to run two Claude desktop apps side by side, each with its own sign-in, its own
Claude Code config and a lettered badge that tells them apart in the Dock and Cmd-Tab.

`scripts/ts/badged-claude-app.ts` does three things:

1. Copies `/Applications/Claude.app` and leaves the copy's contents untouched.
2. Draws a badge on Claude's icon and sets it as the copy's Finder icon from outside the
   bundle (`NSWorkspace.setIcon`, the same as pasting an icon in Get Info).
3. Builds a launcher, `Open <name>.app`, that opens the copy with its own
   `CLAUDE_CONFIG_DIR` and `--user-data-dir`.

A full copy is needed because the Dock and Cmd-Tab show the icon of the bundle a process
belongs to. A launcher that opens stock `Claude.app` always shows the stock icon.

## Set it up

You need the Xcode command line tools (`xcode-select --install`) and the Node version in
`.nvmrc`. From this repo:

```bash
node scripts/ts/badged-claude-app.ts --name "Claude Work" --badge W --data-dir "$HOME/Library/Application Support/Claude-Work" --config-dir "$HOME/.claude-work"
```

Then start it with `Open Claude Work.app` and sign in. `--color` changes the badge colour;
`--help` lists the other options. The script never overwrites an app. To rebuild one, quit
it and move both apps to the Trash first; the two folders hold the sign-in and settings,
so keep them.

**Always start the copy with its launcher.** Opening `Claude Work.app` directly, or from a
Dock icon you kept while it was running, skips the two settings and uses Claude's default
profile. Keep the launcher in the Dock instead.

## Never re-sign the copy

Do not edit the copy's `Info.plist`, swap the icon inside it, or run `codesign --sign` on
it. Any change inside the bundle breaks Anthropic's signature, and signing it again
yourself has to drop `keychain-access-groups`, an entitlement tied to Anthropic's team.
The app then still opens and signs in, but connecting the computer fails with
`unavailable_entitlement`. An earlier version of this setup did exactly that. A copy
badged from outside, as here, connected.

## Limits

- **Strict signature checks complain.** `codesign --verify --strict` reports "resource
  fork, Finder information, or similar detritus not allowed", because the icon is stored
  in `com.apple.FinderInfo` and an `Icon` file next to `Contents`. Plain
  `codesign --verify --deep` passes and Gatekeeper (`spctl -a`) accepts the copy.
- **Updates.** The copy updates itself. The badge survived the one update seen so far
  (the updater replaced `Contents` and left the icon beside it), but another updater
  version may behave differently. If the badge disappears, rebuild the copy. Not checked:
  whether the updater's own relaunch keeps the copy's profile. After an update, quit the
  copy and start it with the launcher.
- **Back up a profile before a newer app opens it.** The copies update separately, so one
  can be newer than another. Quit Claude and copy the data and config folders first; do
  not assume an older app can read a profile that a newer one has opened.
- **Links and Chrome.** Every copy has the same bundle id, and launching one takes over
  `claude://` links and the helper that Claude in Chrome talks to. A browser sign-in may
  therefore return to a different copy. Opening the app you want last should point them
  back at it (not tested).

## Remove it

Quit the copy, then move `Claude Work.app` and `Open Claude Work.app` to the Trash. Delete
the data and config folders only if you no longer need that sign-in and its history.
