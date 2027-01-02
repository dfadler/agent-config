#!/usr/bin/env node
/**
 * Record a demo of a macOS app and draw coachmarks onto the recording.
 *
 *   demo.ts launch <App.app> <work-dir>     clone the app and start the clone
 *   demo.ts controls <work-dir>             list the controls a step can name
 *   demo.ts record <steps.json> <work-dir>  run the steps; write clean.mp4 and coachmarks.mp4
 *   demo.ts stop <work-dir>                 stop the instance `launch` started
 *
 * Every command finds the instance by its work-dir, because an app can restart itself under a
 * new pid during first-run setup.
 *
 * The demo runs from a clone in <work-dir>, so an update the instance applies replaces the
 * clone, and with --user-data-dir so an app that honours the flag keeps its profile there.
 * The clone is not a sandbox: it runs as the user and can reach whatever the installed app can.
 * Needs macOS, swiftc, ffmpeg, and Accessibility and Screen Recording permission.
 * Exit codes: 0 ok, 1 failed, 2 usage.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export const EXIT = { ok: 0, failed: 1, usage: 2 } as const;

const FONT = "/System/Library/Fonts/Helvetica.ttc";
const COLOR = "0xD97757";
/** About 12 minutes at the capture rate; the capture loop also ends when the steps do. */
const MAX_FRAMES = 3000;
const USAGE = `usage:
  demo.ts launch <App.app> <work-dir>
  demo.ts controls <work-dir>
  demo.ts record <steps.json> <work-dir>
  demo.ts stop <work-dir>`;

export interface Run {
  status: number;
  stdout: string;
  stderr: string;
}

export interface Deps {
  platform: string;
  home: string;
  /** Path of ax.swift. */
  helperSource: string;
  exec(cmd: string, args: string[]): Promise<Run>;
  /** Epoch seconds. */
  now(): number;
  sleep(seconds: number): Promise<void>;
  out(text: string): void;
  /** Frames `record` captures before it stops the run; a test sets a small one. */
  maxFrames?: number;
}

export interface Step {
  control: string;
  caption: string;
  click: boolean;
  /** Seconds the coachmark stays up. */
  hold: number;
  /** Seconds to wait after the step, so the screen can change. */
  settle: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  winW: number;
}

export interface Mark extends Box {
  show: number;
  hide: number;
  caption: string;
}

export interface Frame {
  file: string;
  t: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseSteps(text: string): Step[] {
  const data: unknown = JSON.parse(text);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("the steps file must hold a non-empty JSON array");
  }
  return data.map((item: unknown, index): Step => {
    const where = `step ${String(index + 1)}`;
    if (!isRecord(item) || typeof item.control !== "string" || typeof item.caption !== "string") {
      throw new Error(`${where} needs a string "control" and a string "caption"`);
    }
    const seconds = (key: string, fallback: number): number => {
      const value = item[key];
      if (value === undefined) return fallback;
      if (typeof value !== "number" || value < 0 || value > 60) {
        throw new Error(`${where}: "${key}" must be a number of seconds from 0 to 60`);
      }
      return value;
    };
    const click = item.click === true;
    return {
      control: item.control,
      caption: item.caption,
      click,
      hold: seconds("hold", 2.2),
      settle: seconds("settle", click ? 1.5 : 0.2),
    };
  });
}

/** The frame `ax frame` printed. */
export function parseBox(json: string): Box {
  const data: unknown = JSON.parse(json);
  if (!isRecord(data)) throw new Error("the helper returned no frame");
  const number = (key: string): number => {
    const value = data[key];
    if (typeof value !== "number") throw new Error(`the helper's frame lacks "${key}"`);
    return value;
  };
  return { x: number("x"), y: number("y"), w: number("w"), h: number("h"), winW: number("win_w") };
}

/** The id of the first on-screen window in `ax windows` output. */
export function onscreenWindow(stdout: string): number | undefined {
  for (const line of stdout.split("\n")) {
    if (line.trim() === "") continue;
    const data: unknown = JSON.parse(line);
    if (isRecord(data) && data.onscreen === true && typeof data.id === "number") return data.id;
  }
  return undefined;
}

/** The folder `launch` clones the app into, as `ps` prints it (symlinks resolved). */
export function appDir(work: string): string {
  const dir = join(work, "app");
  return existsSync(dir) ? realpathSync(dir) : dir;
}

/**
 * Pids in `ps -axo pid=,command=` output of the main processes of an app that runs from
 * `dir` (see `appDir`) on `profile`. The executable's folder identifies the work-dir; the
 * profile flag alone does not, because a path can contain spaces.
 */
export function mainPids(ps: string, dir: string, profile: string): number[] {
  const flag = `--user-data-dir=${profile}`;
  return ps.split("\n").flatMap((line) => {
    const match = /^\s*(\d+)\s+(.*)$/.exec(line);
    const pid = match?.[1];
    const command = match?.[2];
    if (pid === undefined || command === undefined) return [];
    const ours =
      command.startsWith(`${dir}/`) &&
      command.includes(".app/Contents/MacOS/") &&
      !command.includes("Helper") &&
      (command.includes(`${flag} `) || command.endsWith(flag));
    return ours ? [Number(pid)] : [];
  });
}

/** ffmpeg concat list that holds each still until the next was taken, so video time is wall time. */
export function concatList(frames: Frame[]): string {
  const lines = frames.map((frame, index) => {
    const next = frames[index + 1];
    const hold = next === undefined ? 0.5 : next.t - frame.t;
    return `file '${frame.file}'\nduration ${hold.toFixed(3)}`;
  });
  const last = frames.at(-1);
  return `${lines.join("\n")}\nfile '${last === undefined ? "" : last.file}'\n`;
}

/**
 * ffmpeg filters for one coachmark: an outline round the control, and a caption above it
 * (below it when there is no room). `scale` is capture pixels per window point; `t0` is the
 * first frame's time; the caption text is read from `<dir>/cap_<index>.txt`.
 */
export function coachmark(mark: Mark, index: number, scale: number, t0: number, dir: string): string[] {
  const pad = 8;
  const size = 30;
  const x = Math.round(mark.x * scale) - pad;
  const y = Math.round(mark.y * scale) - pad;
  const w = Math.round(mark.w * scale) + 2 * pad;
  const h = Math.round(mark.h * scale) + 2 * pad;
  const captionHeight = size + 24;
  const above = y - captionHeight - 10;
  const captionY = above >= 0 ? above : y + h + 22;
  const on = `enable='between(t,${(mark.show - t0).toFixed(2)},${(mark.hide - t0).toFixed(2)})'`;
  const text = join(dir, `cap_${String(index)}.txt`);
  return [
    `drawbox=x=${String(x)}:y=${String(y)}:w=${String(w)}:h=${String(h)}:color=${COLOR}:t=6:${on}`,
    // expansion=none: a caption prints as written, "%" included.
    `drawtext=fontfile=${FONT}:textfile=${text}:expansion=none:fontsize=${String(size)}:fontcolor=white:` +
      `box=1:boxcolor=${COLOR}:boxborderw=12:x=${String(x + 12)}:y=${String(captionY + 12)}:${on}`,
  ];
}

async function run(deps: Deps, cmd: string, args: string[]): Promise<string> {
  const result = await deps.exec(cmd, args);
  if (result.status !== 0) {
    throw new Error(`${basename(cmd)} ${args[0] ?? ""} failed: ${result.stderr.trim()}`);
  }
  return result.stdout;
}

/** Path of the compiled helper, built on first use into a cache outside the plugin folder. */
async function helper(deps: Deps): Promise<string> {
  const hash = createHash("sha256").update(readFileSync(deps.helperSource)).digest("hex");
  const bin = join(deps.home, "Library/Caches/demo-recording", `ax-${hash.slice(0, 12)}`);
  if (!existsSync(bin)) {
    mkdirSync(dirname(bin), { recursive: true });
    await run(deps, "swiftc", ["-O", "-o", bin, deps.helperSource]);
  }
  return bin;
}

async function pidsOn(work: string, deps: Deps): Promise<number[]> {
  return mainPids(await run(deps, "ps", ["-axo", "pid=,command="]), appDir(work), join(work, "profile"));
}

/** The pid of the instance `launch` started in `work`, looked up fresh because it can change. */
async function demoPid(work: string, deps: Deps): Promise<string> {
  const pid = (await pidsOn(work, deps))[0];
  if (pid === undefined) throw new Error(`no demo instance is running in ${work}; run launch first`);
  return String(pid);
}

async function stop(work: string, deps: Deps): Promise<number> {
  const pids = await pidsOn(work, deps);
  const failed: number[] = [];
  for (const pid of pids) {
    if ((await deps.exec("kill", [String(pid)])).status !== 0) failed.push(pid);
  }
  deps.out(`stopped ${String(pids.length - failed.length)} demo instance(s)`);
  if (failed.length > 0) throw new Error(`could not stop pid ${failed.join(", ")}`);
  return EXIT.ok;
}

async function launch(app: string, work: string, deps: Deps): Promise<number> {
  if (!app.endsWith(".app") || !existsSync(app)) throw new Error(`${app} is not an app bundle`);
  const ax = await helper(deps);
  const clone = join(work, "app", basename(app));
  const profile = join(work, "profile");
  if (!existsSync(clone)) {
    mkdirSync(dirname(clone), { recursive: true });
    // Copy beside the final path and rename, so a copy that failed never passes for a clone.
    const partial = `${clone}.partial`;
    rmSync(partial, { recursive: true, force: true });
    await run(deps, "cp", ["-Rc", app, partial]);
    renameSync(partial, clone);
  }
  // A profile left by an earlier run cannot show what this launch wrote: an app need not
  // touch an existing profile in its first seconds, so file times prove nothing either way.
  const reused = existsSync(profile) && readdirSync(profile).length > 0;
  // -g: the instance opens behind the user's windows.
  await run(deps, "open", ["-g", "-n", "-a", clone, "--args", `--user-data-dir=${profile}`]);
  // An app can restart itself during first-run setup, so wait for one pid that keeps a window.
  let last: number | undefined;
  let steady = 0;
  for (let second = 0; second < 60; second++) {
    await deps.sleep(1);
    const pid = (await pidsOn(work, deps))[0];
    const shown =
      pid !== undefined && onscreenWindow((await deps.exec(ax, ["windows", String(pid)])).stdout) !== undefined;
    steady = shown && pid === last ? steady + 1 : 0;
    last = pid;
    if (pid !== undefined && steady >= 8) {
      // An app that ignores --user-data-dir would use the installed app's profile. A non-empty
      // folder shows only that the flag was honoured, not that all of the app's data is separate.
      if (!reused && (!existsSync(profile) || readdirSync(profile).length === 0)) {
        await stop(work, deps);
        throw new Error(
          `${basename(app)} wrote nothing to ${profile}, so it would share the installed app's data; ` +
            "demo-recording needs an app that keeps its data in the folder --user-data-dir names",
        );
      }
      if (reused) deps.out("the profile folder was already in use, so this launch was not checked for writing to it");
      deps.out(`demo instance running (pid ${String(pid)})`);
      return EXIT.ok;
    }
  }
  await stop(work, deps);
  throw new Error("the demo instance showed no steady window within 60 seconds");
}

async function render(frames: Frame[], marks: Mark[], work: string, deps: Deps): Promise<void> {
  const first = frames[0];
  if (first === undefined) throw new Error("no frame was captured; check Screen Recording permission");
  const ffmpeg = ["-hide_banner", "-loglevel", "error", "-y"];
  const clean = join(work, "clean.mp4");
  const list = join(work, "concat.txt");
  writeFileSync(list, concatList(frames));
  await run(deps, "ffmpeg", [
    ...ffmpeg,
    ...["-f", "concat", "-safe", "0", "-i", list],
    // pad: libx264 needs even dimensions; the extra column or row goes right or bottom, so
    // coachmark positions keep their origin.
    ...["-vf", "fps=30,pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p", "-c:v", "libx264", clean],
  ]);
  const width = Number(
    await run(deps, "ffprobe", [
      ...["-v", "error", "-select_streams", "v:0"],
      // The first still, not the padded video: the scale is captured pixels per window point.
      ...["-show_entries", "stream=width", "-of", "csv=p=0", first.file],
    ]),
  );
  if (!Number.isFinite(width) || width <= 0) throw new Error("ffprobe reported no frame width");
  const filters = marks.flatMap((mark, index) => {
    writeFileSync(join(work, `cap_${String(index)}.txt`), mark.caption);
    return coachmark(mark, index, width / mark.winW, first.t, work);
  });
  const out = join(work, "coachmarks.mp4");
  await run(deps, "ffmpeg", [
    ...ffmpeg,
    ...["-i", clean, "-vf", filters.join(","), "-c:v", "libx264", "-pix_fmt", "yuv420p", out],
  ]);
  deps.out(`${out}\n${clean}`);
}

async function record(stepsFile: string, work: string, deps: Deps): Promise<number> {
  // ponytail: the work-dir path goes into an ffmpeg filter unescaped; escape it if such paths are needed.
  if (/[:',;[\]\\]/.test(work)) throw new Error("the work-dir path must not contain : ' , ; [ ] or \\");
  const steps = parseSteps(readFileSync(stepsFile, "utf8"));
  // Check before any step runs: a missing filter would otherwise fail the render after the clicks.
  const available = await run(deps, "ffmpeg", ["-hide_banner", "-filters"]);
  if (!/\bdrawtext\b/.test(available) || !/\bdrawbox\b/.test(available)) {
    throw new Error("this ffmpeg build lacks the drawtext or drawbox filter, which coachmarks need");
  }
  const ax = await helper(deps);
  const pid = await demoPid(work, deps);
  const window = onscreenWindow(await run(deps, ax, ["windows", pid]));
  if (window === undefined) throw new Error(`process ${pid} has no on-screen window`);
  mkdirSync(join(work, "frames"), { recursive: true });

  const frames: Frame[] = [];
  const marks: Mark[] = [];
  const maxFrames = deps.maxFrames ?? MAX_FRAMES;
  const state = { done: false, full: false };
  const checkLimit = (): void => {
    if (state.full) {
      throw new Error(`the recording reached its limit of ${String(maxFrames)} frames; no further step was run`);
    }
  };
  // ponytail: polls window stills (about 4 a second, no cursor); use a ScreenCaptureKit
  // window stream if a demo needs smooth motion.
  const capture = async (): Promise<void> => {
    for (let index = 1; index <= maxFrames && !state.done; index++) {
      const file = join(work, "frames", `f_${String(index).padStart(5, "0")}.png`);
      const t = deps.now();
      const shot = await deps.exec("screencapture", ["-x", "-o", "-l", String(window), file]);
      if (shot.status === 0) frames.push({ file, t });
      await deps.sleep(0.05);
    }
    if (!state.done) state.full = true;
  };
  const drive = async (): Promise<void> => {
    try {
      await deps.sleep(1);
      for (const step of steps) {
        checkLimit();
        // A click step is outlined on the control the click will press.
        const lookup = step.click ? "target" : "frame";
        const box = parseBox(await run(deps, ax, [lookup, pid, step.control, String(window)]));
        const show = deps.now();
        await deps.sleep(step.hold);
        // The click comes as the coachmark leaves, so the caption never covers the result.
        if (step.click) {
          // A click needs the demo app in front, and the user may have brought another app
          // forward since the last step, so bring it forward for each click.
          checkLimit();
          const script = `tell application "System Events" to set frontmost of (first process whose unix id is ${pid}) to true`;
          await run(deps, "osascript", ["-e", script]);
          await deps.sleep(0.5);
          checkLimit();
          await run(deps, ax, ["click", pid, step.control, String(window)]);
        }
        marks.push({ ...box, show, hide: deps.now(), caption: step.caption });
        await deps.sleep(step.settle);
      }
      await deps.sleep(1);
    } finally {
      state.done = true;
    }
  };
  await Promise.all([capture(), drive()]);
  // The limit can also be reached during the last step's wait, after the driver's last check.
  checkLimit();
  await render(frames, marks, work, deps);
  return EXIT.ok;
}

export async function main(argv: string[], deps: Deps): Promise<number> {
  const [command, a, b] = argv;
  try {
    if (deps.platform !== "darwin") throw new Error("demo-recording runs on macOS only");
    if (command === "launch" && a !== undefined && b !== undefined) {
      return await launch(resolve(a), resolve(b), deps);
    }
    if (command === "controls" && a !== undefined) {
      const pid = await demoPid(resolve(a), deps);
      const ax = await helper(deps);
      // List the window `record` captures, so a step can only name a control that is in the video.
      const window = onscreenWindow(await run(deps, ax, ["windows", pid]));
      if (window === undefined) throw new Error(`process ${pid} has no on-screen window`);
      deps.out((await run(deps, ax, ["dump", pid, String(window)])).trimEnd());
      return EXIT.ok;
    }
    if (command === "record" && a !== undefined && b !== undefined) {
      return await record(a, resolve(b), deps);
    }
    if (command === "stop" && a !== undefined) return await stop(resolve(a), deps);
  } catch (error) {
    deps.out(error instanceof Error ? error.message : String(error));
    return EXIT.failed;
  }
  deps.out(USAGE);
  return EXIT.usage;
}

/* v8 ignore start -- process wiring */
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2), {
    platform: process.platform,
    home: homedir(),
    helperSource: fileURLToPath(new URL("../swift/ax.swift", import.meta.url)),
    exec: (cmd, args) =>
      new Promise((done) => {
        execFile(cmd, args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
          const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
          done({ status: code, stdout, stderr });
        });
      }),
    now: () => Date.now() / 1000,
    sleep: async (seconds) => {
      await delay(seconds * 1000);
    },
    out(text) {
      console.log(text);
    },
  });
}
/* v8 ignore stop */
