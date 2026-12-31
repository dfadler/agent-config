---
name: demo-recording
description: Record a demo video of a macOS desktop app with coachmarks, an outlined control and a caption for each step. Use when the user wants a scripted screen recording or walkthrough of a desktop app with callouts on its controls. Returns a clean video and a coachmarked copy. macOS only. Load it even when the steps look simple. Not for browser pages (use `playwright:playwright`) or still screenshots (use `screen-capture:capture`).
---

# Demo recording

## Contract

- **Input:** the path of an app bundle, and the steps to show: for each, a control's label, a
  caption, and whether to click it.
- **Output:** `coachmarks.mp4` and `clean.mp4` in the work directory, and a note of the
  account details the video shows.
- **Does not:** type into the app, sign in, or record browser pages. For those, say so and name
  `playwright:playwright` (browser recording) when that plugin is installed.

## Ensure the tools

The script is `${CLAUDE_PLUGIN_ROOT}/scripts/ts/demo.ts` (current Node). It needs macOS,
`swiftc`, `ffmpeg` and `ffprobe` on the PATH, and Accessibility and Screen Recording permission
for the app that runs this session. Run `command -v swiftc ffmpeg ffprobe`; if one is missing,
stop and tell the user which.

Coachmarks need the `drawtext` and `drawbox` filters. Run
`ffmpeg -hide_banner -filters | grep -cE ' (drawtext|drawbox) '`; if it prints less than 2,
stop and tell the user that this `ffmpeg` build cannot draw coachmarks. `record` makes the
same check before the first step.

## Start the demo instance

Make the work directory: a new, empty directory in the session scratchpad (or
`mktemp -d /tmp/scratch.XXXXXX`). Then:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/demo.ts" launch "<App.app>" "<work-dir>"
```

The demo instance opens behind the user's windows. Always start the instance through
`launch`: it runs a clone of the app, so an update the instance applies replaces the clone and
leaves the installed bundle alone, and it passes `--user-data-dir` so that an app which
honours that flag keeps its profile in the work directory.

The clone is not a sandbox. It runs as the user and can read and write anything the installed
app can: files outside the profile folder, the keychain, accounts it is signed in to. Before
the first `launch` of an app, tell the user this and wait for their yes. In a demo, show
controls and click only what the user approved.

`launch` stops the instance and fails when the app wrote nothing to a new profile folder: such
an app ignores `--user-data-dir`, so report that the app is not supported. A profile folder
with files in it shows the flag was honoured, not that all of the app's data is separate, and a
work directory reused from an earlier run is not checked at all.

If the instance opens on a sign-in screen, stop and ask the user to sign in in that window;
never type a password or a key into it.

## Write the steps

List the controls a step can name:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/demo.ts" controls "<work-dir>"
```

An app's first-run setup can still be on screen after `launch` returns. Run `controls` again,
up to ten times five seconds apart, until it lists the control the first step names; if it
never does, stop the instance and report the controls it did list.

Write `<work-dir>/steps.json`:

```json
[
  { "control": "<control label>", "caption": "1. <what the viewer should notice>" },
  { "control": "<control label>", "caption": "2. <caption>", "click": true }
]
```

- `control` matches the first control whose label contains it, ignoring case. `controls`
  lists the window that `record` captures, and a step can name only a control in that window.
- A step can click any listed control except an `AXHeading`, which can only carry a coachmark.
- `hold` is the seconds the coachmark stays up (default 2.2).
- `settle` is the seconds to wait after the step (default 1.5 after a click, 0.2 otherwise).

A click on a control that sends a message, submits a form, spends money or deletes something
needs the user's yes for that step, by name, before you record.

## Record

A step with `"click": true` brings the demo app to the front and moves the cursor for the
click, so before recording such a file, tell the user and wait for their yes. Clicks are real
mouse clicks, which reach only the frontmost app; the script refuses to click when another app
is in front.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/demo.ts" record "<work-dir>/steps.json" "<work-dir>"
```

It prints the paths of `coachmarks.mp4` and `clean.mp4`. For each click step, extract the frame
one second after the click and read it; the step is done when that frame shows the changed
screen:

```bash
ffmpeg -y -ss <seconds> -i "<work-dir>/coachmarks.mp4" -frames:v 1 "<work-dir>/check.png"
```

## Stop and report

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/demo.ts" stop "<work-dir>"
```

Report both video paths. Name the account details visible in the frames you read (a username,
folder names, installed plugins), so the user can decide before sharing the video. Delete the
work directory once the user has copied the videos out of it.

## Limits

- The recorder polls stills of the window: about four frames a second, with no cursor.
- A coachmark is an outline and a caption; it has no arrow or animation.
