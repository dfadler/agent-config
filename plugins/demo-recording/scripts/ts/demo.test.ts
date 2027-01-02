import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EXIT,
  appDir,
  coachmark,
  concatList,
  main,
  mainPids,
  onscreenWindow,
  parseBox,
  parseSteps,
  type Deps,
  type Run,
} from "./demo.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "demo-recording-test-"));
  writeFileSync(join(root, "ax.swift"), "// helper source\n");
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

interface Call {
  cmd: string;
  args: string[];
}

const ok = (stdout = ""): Run => ({ status: 0, stdout, stderr: "" });
const FRAME = JSON.stringify({ x: 8, y: 151, w: 271, h: 32, win_w: 1200, win_h: 800 });

/** Deps whose commands succeed; `reply` overrides the answer to one command. */
function fake(reply: (call: Call) => Run | undefined = () => undefined) {
  const calls: Call[] = [];
  const lines: string[] = [];
  /** Helper calls and step waits, in the order they happened. */
  const events: string[] = [];
  let clock = 100;
  const deps: Deps = {
    platform: "darwin",
    home: root,
    helperSource: join(root, "ax.swift"),
    exec(cmd, args) {
      const call = { cmd: basename(cmd).replace(/^ax-.*/, "ax"), args };
      calls.push(call);
      if (call.cmd === "osascript") events.push("bring to front");
      if (call.cmd === "ax") events.push(`${args[0] ?? ""} ${args[2] ?? ""}`.trim());
      const custom = reply(call);
      if (custom !== undefined) return Promise.resolve(custom);
      if (call.cmd === "swiftc") writeFileSync(args[2] ?? "", "");
      // cp makes the copy; open makes the app write into its profile folder.
      if (call.cmd === "cp") mkdirSync(args[2] ?? "", { recursive: true });
      if (call.cmd === "open") {
        mkdirSync(join(root, "work", "profile"), { recursive: true });
        writeFileSync(join(root, "work", "profile", "Preferences"), "{}");
      }
      if (call.cmd === "ffmpeg" && args[1] === "-filters") {
        return Promise.resolve(ok(" T.. drawbox  V->V  Draw a box.\n T.. drawtext  V->V  Draw text.\n"));
      }
      if (call.cmd === "ax" && args[0] === "windows") return Promise.resolve(ok('{"id":7,"onscreen":true}\n'));
      if (call.cmd === "ax" && args[0] === "dump") return Promise.resolve(ok("AXButton | Plugins | 8 151 271 32\n"));
      if (call.cmd === "ax") return Promise.resolve(ok(FRAME));
      if (call.cmd === "ffprobe") return Promise.resolve(ok("2400\n"));
      if (call.cmd === "ps") {
        const work = join(root, "work");
        const command = `${appDir(work)}/Demo.app/Contents/MacOS/Demo --user-data-dir=${join(work, "profile")}`;
        return Promise.resolve(ok(`  321 ${command}\n`));
      }
      return Promise.resolve(ok());
    },
    now() {
      clock += 0.25;
      return clock;
    },
    sleep(seconds) {
      // 0.05 is the capture loop's pause between stills, which interleaves with the steps.
      if (seconds !== 0.05) events.push(`wait ${String(seconds)}`);
      return Promise.resolve();
    },
    out(text) {
      lines.push(text);
    },
  };
  const ran = (cmd: string, first?: string) =>
    calls.filter((call) => call.cmd === cmd && (first === undefined || call.args[0] === first));
  return { deps, calls, lines, events, ran };
}

function stepsFile(steps: unknown): string {
  const file = join(root, "steps.json");
  writeFileSync(file, JSON.stringify(steps));
  return file;
}

describe("parseSteps", () => {
  it("fills in hold and settle, with a longer settle after a click", () => {
    const steps = parseSteps(
      JSON.stringify([
        { control: "Prompt", caption: "1. Describe the task" },
        { control: "Plugins", caption: "2. Browse plugins", click: true, hold: 3 },
      ]),
    );
    expect(steps).toEqual([
      { control: "Prompt", caption: "1. Describe the task", click: false, hold: 2.2, settle: 0.2 },
      { control: "Plugins", caption: "2. Browse plugins", click: true, hold: 3, settle: 1.5 },
    ]);
  });

  it.each([
    ["{}", "non-empty JSON array"],
    ["[]", "non-empty JSON array"],
    ['[{"control":"Prompt"}]', 'step 1 needs a string "control" and a string "caption"'],
    ['[{"control":"a","caption":"b","hold":-1}]', 'step 1: "hold" must be a number'],
    ['[{"control":"a","caption":"b","settle":"1"}]', 'step 1: "settle" must be a number'],
  ])("rejects %s", (text, message) => {
    expect(() => parseSteps(text)).toThrow(message);
  });
});

describe("helper output", () => {
  it("reads a control frame", () => {
    expect(parseBox(FRAME)).toEqual({ x: 8, y: 151, w: 271, h: 32, winW: 1200 });
  });

  it("rejects a frame that lacks a number", () => {
    expect(() => parseBox('{"x":1,"y":2,"w":3,"h":"4","win_w":5}')).toThrow('lacks "h"');
    expect(() => parseBox("[]")).toThrow("no frame");
  });

  it("picks the on-screen window", () => {
    const out = '{"id":1,"onscreen":false}\n\n{"id":2,"onscreen":true}\n{"id":3,"onscreen":true}\n';
    expect(onscreenWindow(out)).toBe(2);
    expect(onscreenWindow('{"id":1,"onscreen":false}\n')).toBeUndefined();
  });
});

describe("mainPids", () => {
  it("keeps main processes of the work-dir's clone and drops helpers and other instances", () => {
    const ps = [
      "  10 /w/app/Demo.app/Contents/MacOS/Demo --user-data-dir=/w/profile",
      "  11 /w/app/Demo.app/Contents/Frameworks/Demo Helper.app/Contents/MacOS/Demo Helper --type=gpu --user-data-dir=/w/profile --x",
      "  12 /w/app/Demo.app/Contents/MacOS/Demo --user-data-dir=/w/profile-3p",
      "  13 /Applications/Demo.app/Contents/MacOS/Demo",
      "  14 /w/app/Demo.app/Contents/MacOS/Demo --user-data-dir=/w/profile --flag",
      "  15 grep --user-data-dir=/w/profile",
      // The installed app started on this profile by hand is not the clone.
      "  16 /Applications/Demo.app/Contents/MacOS/Demo --user-data-dir=/w/profile",
    ].join("\n");
    expect(mainPids(ps, "/w/app", "/w/profile")).toEqual([10, 14]);
  });

  it("tells apart work-dirs whose paths differ only after a space", () => {
    const ps = "  20 /w/profile copy/app/Demo.app/Contents/MacOS/Demo --user-data-dir=/w/profile copy/profile";
    expect(mainPids(ps, "/w/app", "/w/profile")).toEqual([]);
    expect(mainPids(ps, "/w/profile copy/app", "/w/profile copy/profile")).toEqual([20]);
  });
});

describe("concatList", () => {
  it("holds each still until the next was taken", () => {
    const list = concatList([
      { file: "/w/f_1.png", t: 10 },
      { file: "/w/f_2.png", t: 10.25 },
    ]);
    expect(list).toBe(
      "file '/w/f_1.png'\nduration 0.250\nfile '/w/f_2.png'\nduration 0.500\nfile '/w/f_2.png'\n",
    );
  });
});

describe("coachmark", () => {
  const mark = { x: 100, y: 50, w: 40, h: 20, winW: 1200, show: 11, hide: 13, caption: "c" };

  it("scales the control frame to capture pixels and times it from the first frame", () => {
    const [box, text] = coachmark(mark, 0, 2, 10, "/w");
    expect(box).toBe("drawbox=x=192:y=92:w=96:h=56:color=0xD97757:t=6:enable='between(t,1.00,3.00)'");
    expect(text).toContain("textfile=/w/cap_0.txt:expansion=none:");
    // Caption box: 54 high, 10 above the outline.
    expect(text).toContain(":x=204:y=40:");
  });

  it("puts the caption below a control that sits at the top of the window", () => {
    const [, text] = coachmark({ ...mark, y: 4 }, 3, 2, 10, "/w");
    expect(text).toContain("textfile=/w/cap_3.txt");
    // Outline spans y=0..56, so the caption starts 22 below it.
    expect(text).toContain(":y=90:");
  });
});

describe("record", () => {
  it("captures the window, clicks as the coachmark leaves, and renders both videos", async () => {
    const { deps, lines, events, ran } = fake();
    const work = join(root, "work");
    const steps = stepsFile([
      { control: "Prompt", caption: "1. Describe the task" },
      { control: "Plugins", caption: "2. Browse plugins", click: true },
    ]);

    expect(await main(["record", steps, work], deps)).toBe(EXIT.ok);

    expect(ran("swiftc")).toHaveLength(1);
    expect(ran("osascript")[0]?.args[1]).toContain("unix id is 321");
    expect(ran("screencapture")[0]?.args).toEqual(["-x", "-o", "-l", "7", join(work, "frames", "f_00001.png")]);
    expect(events).toEqual([
      "windows",
      "wait 1",
      "frame Prompt",
      "wait 2.2",
      "wait 0.2",
      "target Plugins",
      "wait 2.2",
      "bring to front",
      "wait 0.5",
      "click Plugins",
      "wait 1.5",
      "wait 1",
    ]);

    // The first still is measured, and frames are padded to even dimensions for libx264.
    expect(ran("ffprobe")[0]?.args.at(-1)).toBe(join(work, "frames", "f_00001.png"));
    expect(ran("ffmpeg")[1]?.args.join(" ")).toContain("pad=ceil(iw/2)*2:ceil(ih/2)*2");
    // Each step is looked up in the captured window (id 7), not anywhere in the app.
    expect(ran("ax", "frame")[0]?.args).toEqual(["frame", "321", "Prompt", "7"]);
    // A click step is outlined on the control the click presses: same lookup, headings excluded.
    expect(ran("ax", "target")[0]?.args).toEqual(["target", "321", "Plugins", "7"]);
    expect(ran("ax", "click")[0]?.args).toEqual(["click", "321", "Plugins", "7"]);
    const filter = ran("ffmpeg")[2]?.args.join(" ") ?? "";
    // 2400 capture pixels over a 1200-point window: scale 2.
    expect(filter).toContain("drawbox=x=8:y=294:w=558:h=80:");
    expect(filter.match(/drawbox=/g)).toHaveLength(2);
    expect(readFileSync(join(work, "cap_1.txt"), "utf8")).toBe("2. Browse plugins");
    expect(readFileSync(join(work, "concat.txt"), "utf8")).toContain("f_00001.png");
    expect(lines.at(-1)).toBe(`${join(work, "coachmarks.mp4")}\n${join(work, "clean.mp4")}`);
  });

  it("leaves the app in the background when no step clicks", async () => {
    const { deps, ran } = fake();
    const steps = stepsFile([{ control: "Prompt", caption: "1. Describe the task" }]);
    expect(await main(["record", steps, join(root, "work")], deps)).toBe(EXIT.ok);
    expect(ran("osascript")).toHaveLength(0);
    expect(ran("ax", "click")).toHaveLength(0);
  });

  it("builds the helper once per source", async () => {
    const { deps, ran } = fake();
    await main(["controls", join(root, "work")], deps);
    await main(["controls", join(root, "work")], deps);
    expect(ran("swiftc")).toHaveLength(1);
    expect(existsSync(ran("swiftc")[0]?.args[2] ?? "")).toBe(true);
  });

  it.each([
    ["no window", (call: Call) => (call.args[0] === "windows" ? ok("") : undefined), "no on-screen window"],
    [
      "no captured frame",
      (call: Call) => (call.cmd === "screencapture" ? { status: 1, stdout: "", stderr: "" } : undefined),
      "no frame was captured",
    ],
    [
      "a control that is missing",
      (call: Call) => (call.args[0] === "frame" ? { status: 1, stdout: "", stderr: "no control matching Prompt\n" } : undefined),
      "frame failed: no control matching Prompt",
    ],
    ["no frame width", (call: Call) => (call.cmd === "ffprobe" ? ok("\n") : undefined), "no frame width"],
  ])("fails on %s", async (_name, reply, message) => {
    const { deps, lines } = fake(reply);
    const steps = stepsFile([{ control: "Prompt", caption: "1. Describe the task" }]);
    expect(await main(["record", steps, join(root, "work")], deps)).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain(message);
  });

  it("stops before any step when ffmpeg cannot draw text", async () => {
    const { deps, lines, ran } = fake((call) =>
      call.cmd === "ffmpeg" && call.args[1] === "-filters" ? ok(" T.. drawbox  V->V  Draw a box.\n") : undefined,
    );
    const steps = stepsFile([{ control: "Plugins", caption: "c", click: true }]);
    expect(await main(["record", steps, join(root, "work")], deps)).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain("lacks the drawtext or drawbox filter");
    expect(ran("ax")).toHaveLength(0);
    expect(ran("screencapture")).toHaveLength(0);
  });

  it("stops the steps, and fails, when the capture reaches its frame limit", async () => {
    const { deps, lines, ran } = fake();
    const steps = stepsFile([
      { control: "Prompt", caption: "1" },
      { control: "Plugins", caption: "2", click: true },
      { control: "Back", caption: "3", click: true },
    ]);
    expect(await main(["record", steps, join(root, "work")], { ...deps, maxFrames: 1 })).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain("reached its limit of 1 frames");
    expect(ran("screencapture")).toHaveLength(1);
    // No click ran after the limit, and no video was rendered from the cut-short capture.
    expect(ran("ax", "click")).toHaveLength(0);
    expect(ran("ffprobe")).toHaveLength(0);
  });

  it("fails without rendering when the limit is reached during the last step's wait", async () => {
    const { deps, lines, ran } = fake();
    const steps = stepsFile([{ control: "Prompt", caption: "1", hold: 0, settle: 0 }]);
    // The capture pauses after its one frame until the driver reaches its closing wait (the
    // second one-second wait), so the limit is reached after the driver's last check.
    let closing: () => void = () => undefined;
    const reachedClosingWait = new Promise<void>((done) => {
      closing = done;
    });
    let waits = 0;
    const gated: typeof deps = {
      ...deps,
      maxFrames: 1,
      sleep(seconds) {
        if (seconds === 0.05) return reachedClosingWait;
        if (seconds !== 1) return Promise.resolve();
        waits += 1;
        if (waits < 2) return Promise.resolve();
        closing();
        return new Promise((done) => setTimeout(done, 20));
      },
    };
    expect(await main(["record", steps, join(root, "work")], gated)).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain("reached its limit of 1 frames");
    // The step itself ran; only the render was refused.
    expect(ran("ax", "frame")).toHaveLength(1);
    expect(ran("ffprobe")).toHaveLength(0);
  });

  it("does not bring the app forward for a click once the limit is reached", async () => {
    const { deps, ran } = fake();
    const steps = stepsFile([{ control: "Plugins", caption: "1", click: true }]);
    // The hold is the only real wait, so the one-frame capture is over before the click.
    const slow: typeof deps = {
      ...deps,
      maxFrames: 1,
      sleep: (seconds) => (seconds === 2.2 ? new Promise((done) => setTimeout(done, 20)) : Promise.resolve()),
    };
    expect(await main(["record", steps, join(root, "work")], slow)).toBe(EXIT.failed);
    expect(ran("osascript")).toHaveLength(0);
    expect(ran("ax", "click")).toHaveLength(0);
  });

  it("refuses a work-dir path that would break the ffmpeg filter", async () => {
    const { deps, lines, calls } = fake();
    const steps = stepsFile([{ control: "Prompt", caption: "c" }]);
    expect(await main(["record", steps, join(root, "a:b")], deps)).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain("must not contain");
    expect(calls).toHaveLength(0);
  });
});

describe("launch and stop", () => {
  it("starts a clone on its own profile, in the background, and prints its pid", async () => {
    const { deps, lines, ran } = fake();
    const app = join(root, "Demo.app");
    mkdirSync(app);
    const work = join(root, "work");

    expect(await main(["launch", app, work], deps)).toBe(EXIT.ok);

    const clone = join(work, "app", "Demo.app");
    // Copied beside the final path, then renamed into place.
    expect(ran("cp")[0]?.args).toEqual(["-Rc", app, `${clone}.partial`]);
    expect(existsSync(clone)).toBe(true);
    expect(existsSync(`${clone}.partial`)).toBe(false);
    expect(ran("open")[0]?.args).toEqual([
      "-g",
      "-n",
      "-a",
      clone,
      "--args",
      `--user-data-dir=${join(work, "profile")}`,
    ]);
    expect(lines).toEqual(["demo instance running (pid 321)"]);
  });

  it("stops the instance and fails when no steady window appears", async () => {
    const { deps, lines, ran } = fake((call) => (call.args[0] === "windows" ? ok("") : undefined));
    const app = join(root, "Demo.app");
    mkdirSync(app);
    expect(await main(["launch", app, join(root, "work")], deps)).toBe(EXIT.failed);
    expect(ran("kill")[0]?.args).toEqual(["321"]);
    expect(lines.at(-1)).toContain("no steady window");
  });

  it("copies again after a copy that failed", async () => {
    let copies = 0;
    const { deps, lines, ran } = fake((call) => {
      if (call.cmd !== "cp") return undefined;
      copies += 1;
      if (copies > 1) return undefined;
      // A failed cp can leave part of the bundle behind.
      mkdirSync(call.args[2] ?? "", { recursive: true });
      return { status: 1, stdout: "", stderr: "No space left on device\n" };
    });
    const app = join(root, "Demo.app");
    mkdirSync(app);
    const work = join(root, "work");
    expect(await main(["launch", app, work], deps)).toBe(EXIT.failed);
    expect(existsSync(join(work, "app", "Demo.app"))).toBe(false);
    expect(await main(["launch", app, work], deps)).toBe(EXIT.ok);
    expect(ran("cp")).toHaveLength(2);
    expect(lines.at(-1)).toBe("demo instance running (pid 321)");
  });

  it("refuses an app that writes nothing to its profile folder, and stops it", async () => {
    // This open leaves the profile folder empty, as an app that ignores --user-data-dir would.
    const { deps, lines, ran } = fake((call) => (call.cmd === "open" ? ok() : undefined));
    const app = join(root, "Demo.app");
    mkdirSync(app);
    expect(await main(["launch", app, join(root, "work")], deps)).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain("would share the installed app's data");
    expect(ran("kill")[0]?.args).toEqual(["321"]);
  });

  it("says a reused profile was not checked, and does not refuse it", async () => {
    const work = join(root, "work");
    mkdirSync(join(work, "profile"), { recursive: true });
    writeFileSync(join(work, "profile", "Preferences"), "{}");
    // An app need not touch an existing profile at once, so this open writes nothing.
    const { deps, lines } = fake((call) => (call.cmd === "open" ? ok() : undefined));
    const app = join(root, "Demo.app");
    mkdirSync(app);
    expect(await main(["launch", app, work], deps)).toBe(EXIT.ok);
    expect(lines).toEqual([
      "the profile folder was already in use, so this launch was not checked for writing to it",
      "demo instance running (pid 321)",
    ]);
  });

  it("reports a process it could not stop", async () => {
    const { deps, lines } = fake((call) =>
      call.cmd === "kill" ? { status: 1, stdout: "", stderr: "Operation not permitted\n" } : undefined,
    );
    expect(await main(["stop", join(root, "work")], deps)).toBe(EXIT.failed);
    expect(lines).toEqual(["stopped 0 demo instance(s)", "could not stop pid 321"]);
  });

  it("refuses a path that is not an app bundle", async () => {
    const { deps, lines, calls } = fake();
    expect(await main(["launch", join(root, "Demo"), join(root, "work")], deps)).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain("is not an app bundle");
    expect(calls).toHaveLength(0);
  });

  it("stops only the instance on the work-dir profile", async () => {
    const { deps, lines, ran } = fake();
    expect(await main(["stop", join(root, "work")], deps)).toBe(EXIT.ok);
    expect(ran("kill").map((call) => call.args)).toEqual([["321"]]);
    expect(lines).toEqual(["stopped 1 demo instance(s)"]);
  });
});

describe("main", () => {
  it("lists the controls of the window that record captures", async () => {
    const { deps, lines, ran } = fake();
    expect(await main(["controls", join(root, "work")], deps)).toBe(EXIT.ok);
    expect(ran("ax", "dump")[0]?.args).toEqual(["dump", "321", "7"]);
    expect(lines).toEqual(["AXButton | Plugins | 8 151 271 32"]);
  });

  it.each([[[]], [["record", "steps.json"]], [["controls"]], [["launch", "Demo.app"]], [["stop"]]])(
    "prints usage for %j",
    async (argv) => {
      const { deps, lines, calls } = fake();
      expect(await main(argv, deps)).toBe(EXIT.usage);
      expect(lines[0]).toContain("usage:");
      expect(calls).toHaveLength(0);
    },
  );

  it("says so when no instance is running in the work-dir", async () => {
    const { deps, lines, ran } = fake((call) => (call.cmd === "ps" ? ok("  9 /usr/bin/other\n") : undefined));
    expect(await main(["controls", join(root, "work")], deps)).toBe(EXIT.failed);
    expect(lines.at(-1)).toContain("no demo instance is running");
    expect(ran("ax")).toHaveLength(0);
  });

  it("refuses to run off macOS", async () => {
    const { deps, lines } = fake();
    expect(await main(["controls", join(root, "work")], { ...deps, platform: "linux" })).toBe(EXIT.failed);
    expect(lines).toEqual(["demo-recording runs on macOS only"]);
  });
});
