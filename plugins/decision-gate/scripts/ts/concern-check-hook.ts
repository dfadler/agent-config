// UserPromptSubmit hook: when the user voices a concern or doubts a claim
// ("are we sure", "how do you know", "is that true", "I'm worried", "doesn't
// that break"), add a reminder to answer from evidence gathered this turn
// instead of from memory (#1275, concern-triggered check).
// It never blocks: it prints one additionalContext object or nothing, and
// fails open (any internal problem means "no opinion").
//
// Output shape, input field and the exit-0 behaviour per
// https://code.claude.com/docs/en/hooks (UserPromptSubmit: `prompt` input;
// `hookSpecificOutput.additionalContext` is shown to Claude with the prompt).
//
// Off switch: CONCERN_CHECK=off (best under settings.json's `env` key), same
// pattern as DECISION_GATE=off. Hook ID for the per-hook gating helper (#1151,
// not yet built): hook/decision-gate/concern-check-hook.
//
// False-positive budget: at most ~1 reminder in 100 prompts. Measured on 8,672
// real prompts from local session logs: see the #1275 comment. Only phrases
// that doubt a claim or name a worry match; a bare question ("how does X work?",
// ~10% of prompts) does not, because a hook cannot tell a lookup from a
// request. Prompts over MAX_PROMPT_CHARS are skipped (usually pasted text).
// Measure again with `node concern-check-hook.ts --scan <prompts.json>`
// (a JSON array of strings) before adding a phrase.
//
// ponytail: English phrase list; it misses paraphrases and cannot tell a
// concern about a claim from one about the user's own plan. Upgrade path: grow
// the list from real misses, or a convention for plain questions.
import { readFileSync } from "node:fs";

export type Env = Readonly<Record<string, string | undefined>>;

export const MAX_PROMPT_CHARS = 600;

export const PHRASES: readonly RegExp[] = [
  /\b(?:are|were)\s+(?:we|you)\s+(?:really\s+|actually\s+)?(?:sure|certain|positive)\b/i,
  /\bhow\s+(?:do|did)\s+(?:we|you)\s+know\b/i,
  /\bis\s+(?:that|this|it)\s+(?:actually\s+|really\s+)?(?:true|correct|safe|right|the case)\b/i,
  /\b(?:i['’]?m|i\s+am|we['’]?re|we\s+are)\s+(?:a\s+bit\s+|really\s+|also\s+|slightly\s+)?(?:worried|concerned|skeptical)\b/i,
  /\b(?:i['’]?m|i\s+am)\s+not\s+(?:sure|certain|convinced)\s+(?:if|whether|that|it)\b/i,
  /\b(?:doesn['’]?t|won['’]?t|wouldn['’]?t|does|will|would)\s+(?:that|this|it)\s+(?:break|conflict|clobber|overwrite|defeat|undermine)\b/i,
];

const REMINDER = (hit: string): string =>
  `The user's message voices a concern or doubts a claim ("${hit}"). Answer from evidence gathered this turn: read the file, run the command or open the docs, then quote what you found. Mark anything you could not check as unverified.`;

/** The matched phrase, or undefined when the prompt voices no concern. */
export const concernPhrase = (prompt: string): string | undefined => {
  if (prompt.length > MAX_PROMPT_CHARS) return undefined;
  for (const re of PHRASES) {
    const m = re.exec(prompt);
    if (m !== null) return m[0];
  }
  return undefined;
};

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null;

/** stdin JSON in, stdout JSON out ("" = no opinion). Never throws. */
export const runHook = (raw: string, env: Env): string => {
  try {
    if (env["CONCERN_CHECK"] === "off") return "";
    const e: unknown = JSON.parse(raw);
    if (!isRecord(e)) return "";
    const prompt = e["prompt"];
    if (typeof prompt !== "string") return "";
    const hit = concernPhrase(prompt);
    if (hit === undefined) return "";
    return `${JSON.stringify({
      hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: REMINDER(hit) },
    })}\n`;
  } catch {
    return "";
  }
};

if (import.meta.main) {
  if (process.argv[2] === "--scan") {
    // Dev aid for the false-positive budget: count and list matches in a JSON array of prompts.
    const prompts: unknown = JSON.parse(readFileSync(process.argv[3] ?? "", "utf8"));
    const list = Array.isArray(prompts) ? prompts.filter((p): p is string => typeof p === "string") : [];
    const hits = list.filter((p) => concernPhrase(p) !== undefined);
    process.stdout.write(`${String(hits.length)}/${String(list.length)} matched\n`);
    for (const p of hits) process.stdout.write(`  - ${p.replace(/\s+/g, " ").slice(0, 140)}\n`);
  } else {
    const chunks: string[] = [];
    try {
      for await (const c of process.stdin) chunks.push(String(c));
    } catch {
      chunks.length = 0; // fail open: a stream error means no opinion
    }
    process.stdout.write(runHook(chunks.join(""), process.env));
  }
}
