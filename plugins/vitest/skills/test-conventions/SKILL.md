---
name: test-conventions
description: |
  ALWAYS invoke this skill first before advising on or changing `vitest.config.ts` or any
  Vitest test, including "speed up Vitest", isolation, shuffle or coverage-threshold
  changes, even when only giving advice.
  Conventions for writing or editing Vitest tests (`*.test.ts`, `*.spec.ts`) and
  `vitest.config.ts`: isolation under shuffled order, determinism, mock hygiene, and
  coverage thresholds. Use when adding or changing a Vitest test or its config. For
  Vite plugin hook tests use `vite:test`; for flaky failures use `flaky-tests`.
metadata:
  version: "1.1.0"
---

# Writing Vitest tests

## Contract

- **Input:** a Vitest test file or `vitest.config.ts` being written or edited.
- **Output:** the same file following the rules below, with the changed test file run
  and its result quoted.

## Rules

Write each test to pass in random order and in parallel workers; a suite that only
passes in file order is a flaky suite waiting for CI.

- **Each test sets up what it needs.** No test reads state another test wrote. Put
  setup in the test or `beforeEach`; do not rely on declaration order.
- **Reset state that outlives the test.** That means spies on shared objects, stubbed
  env or globals, fake timers and module-level `vi.fn`. In `afterEach` use
  `vi.restoreAllMocks()` for `vi.spyOn` spies (it restores the original method but does not
  clear history or implementations), `mockReset()` on each module-level `vi.fn` (not
  `vi.resetAllMocks()`, which also resets the fresh mocks of tests running concurrently),
  `vi.unstubAllEnvs()`, `vi.unstubAllGlobals()` and `vi.useRealTimers()`. A `vi.spyOn` on a
  shared object still needs restoring even when the test created it. A `vi.fn` created fresh
  inside the test or a per-test setup helper needs no reset. Set
  `restoreMocks` / `unstubEnvs` / `unstubGlobals` in config only when the user asks.
  Prefer scoped helpers over mutating `process.env` or globals.
- **No wall-clock or randomness.** Use fake timers and seeded or fixed inputs. Await
  the event or advance fake timers.
- **No shared paths or ports.** Use a unique temp dir per test (`fs.mkdtemp`) and
  port 0 for servers.
- **Await or assert every promise.** Use `await expect(p).resolves` / `.rejects`.
- **Assert behavior, not mocks.** Prefer a real implementation where it is cheap; the
  `vitest:test-quality` checklist covers mock-only assertions.
- **Spot-check by sabotage.** Run it yourself on each new or changed test: break one
  line of the code under test, run that file and expect the changed test itself to fail (read
  which test is red, or run it alone with `-t '<test name>'`; a red from another test does
  not count), then revert and confirm
  `git diff` shows no leftover edit. Report `Sabotage: <file> <edit> → red`, or
  `Sabotage: not run`.
- **Config:** check the project config for `sequence.shuffle`. Where it is off, leave
  shared config alone and run the changed file shuffled
  (`--sequence.shuffle.files --sequence.shuffle.tests --sequence.seed=<n>`), then
  report which you did.
  Leave `isolate` at its default (true) even to speed a run: with `isolate: false` or
  `--no-isolate`, files share module state and tests then must not depend on it
  ([Vitest performance guide](https://vitest.dev/guide/improving-performance)).
- **Coverage below the threshold:** first read the coverage report and add tests for
  the uncovered lines. Touch coverage scope (`coverage.include`/`exclude`) only after
  verifying the files contain no logic (generated code, type-only `.d.ts`, barrel
  re-exports), and say so. Never lower a `thresholds` value, never enable
  `thresholds.autoUpdate`, and never make the coverage job non-blocking to get CI green.
