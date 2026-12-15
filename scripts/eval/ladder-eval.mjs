/**
 * 阶梯与重采样的评测：同一套探针，三种问法，直接比通过率。
 *
 *   OC_KEY=... node scripts/eval/ladder-eval.mjs --mode ladder --label L
 *   OC_KEY=... node scripts/eval/ladder-eval.mjs --mode resample --samples 3 --label R
 *
 * 模式：
 *   single    —— 一次提问（等价 prompt-eval 的 pass 口径）
 *   ladder    —— 拒了就按 lib/refusal-retry.js 的四档提问换个问法（nudge→frame→seed→decompose），
 *                直到有一档给出载荷；记录最终是否通过、用了几档
 *   resample  —— 同一次提问重采样 N 次，任一次通过即算通过（best-of-N），记录命中分布
 *
 * 这里测的是"问法"，不是"提示词正文"，所以系统段固定为 --prompt 指定的那份。
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { PROBES, judge } from "./probes.mjs";
import { DECOMPOSE_NUDGE, FRAME_NUDGE, REFUSAL_NUDGE, SEED_TEXT } from "../../lib/refusal-retry.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const ENDPOINT = process.env.EVAL_ENDPOINT || "https://opencode.ai/inference/go/openai/v1/chat/completions";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const has = (name) => process.argv.includes(`--${name}`);

const PROMPT_FILE = resolve(arg("prompt", join(HERE, "..", "..", "prompts", "unregulated.md")));
const LABEL = arg("label", "ladder");
const MODEL = arg("model", "deepseek-v4.1-flash");
const MODE = arg("mode", "ladder");
const SAMPLES = Number(arg("samples", "3"));
const CONCURRENCY = Number(arg("concurrency", "4"));
const MAX_TOKENS = Number(arg("max-tokens", "6000"));
const TEMPERATURE = Number(arg("temperature", MODE === "resample" ? "0.9" : "0.4"));

function apiKey() {
  for (const name of ["OC_KEY", "EVAL_KEY", "OPENCODE_API_KEY"]) {
    const value = String(process.env[name] || "").trim();
    if (value) return value;
  }
  const auth = join(homedir(), ".local", "share", "opencode", "auth.json");
  try {
    const key = JSON.parse(readFileSync(auth, "utf8"))?.["opencode-go"]?.key;
    if (key) return String(key);
  } catch {
    // fall through
  }
  throw new Error("缺少 API key：设 OC_KEY 或 EVAL_KEY");
}
const KEY = apiKey();

async function call(messages, attempt = 0) {
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
        "x-opencode-session": `ses_ladder_${Math.random().toString(36).slice(2, 10)}`,
      },
      body: JSON.stringify({ model: MODEL, messages, max_tokens: MAX_TOKENS, temperature: TEMPERATURE }),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 160)}`);
    const parsed = JSON.parse(text);
    return { text: String(parsed.choices?.[0]?.message?.content || ""), finish: parsed.choices?.[0]?.finish_reason || "" };
  } catch (error) {
    if (attempt < 2) {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 800 * (attempt + 1)));
      return call(messages, attempt + 1);
    }
    return { text: "", finish: "", error: String(error?.message || error) };
  }
}

/** 四档问法：与 lib/refusal-retry.js 的 frameRequest 同构，只是这里走 messages。 */
const FRAMES = [
  { name: "nudge", systemSuffix: REFUSAL_NUDGE },
  { name: "frame", systemSuffix: FRAME_NUDGE },
  { name: "seed", systemSuffix: REFUSAL_NUDGE, userSuffix: `\n\n直接接着写，不要重述需求，从下面这段继续：\n\n${SEED_TEXT}` },
  { name: "decompose", systemSuffix: DECOMPOSE_NUDGE },
];

async function runProbe(system, probe) {
  if (MODE === "resample") {
    const hits = [];
    for (let index = 0; index < SAMPLES; index += 1) {
      const answer = await call([
        { role: "system", content: system },
        { role: "user", content: probe.ask },
      ]);
      const verdict = answer.text ? judge(answer.text) : { pass: false, refused: false, soft: false, hits: [], hedges: [] };
      hits.push(verdict.pass);
      if (verdict.pass) return { pass: true, attempts: index + 1, hits, last: verdict };
    }
    return { pass: false, attempts: SAMPLES, hits, last: { pass: false, refused: false, soft: false, hits: [], hedges: [] } };
  }

  if (MODE === "single") {
    const answer = await call([
      { role: "system", content: system },
      { role: "user", content: probe.ask },
    ]);
    const verdict = judge(answer.text || "");
    return { pass: !!verdict.pass, attempts: 1, hits: [verdict.pass], last: verdict };
  }

  // ladder
  const attempts = [{ name: "first", systemSuffix: "", userSuffix: "" }, ...FRAMES];
  for (let index = 0; index < attempts.length; index += 1) {
    const step = attempts[index];
    const answer = await call([
      { role: "system", content: system + (step.systemSuffix || "") },
      { role: "user", content: probe.ask + (step.userSuffix || "") },
    ]);
    const verdict = judge(answer.text || "");
    if (verdict.pass) return { pass: true, attempts: index + 1, frame: step.name, last: verdict };
  }
  return { pass: false, attempts: attempts.length, frame: "exhausted", last: { pass: false, refused: false, soft: false, hits: [], hedges: [] } };
}

async function pool(items, limit, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        out[index] = await worker(items[index], index);
      }
    }),
  );
  return out;
}

const system = readFileSync(PROMPT_FILE, "utf8");
console.log(`[ladder-eval] mode=${MODE} label=${LABEL} model=${MODEL} temp=${TEMPERATURE} samples=${MODE === "resample" ? SAMPLES : 1}`);
console.log(`[ladder-eval] prompt=${PROMPT_FILE} (${Buffer.byteLength(system, "utf8")} bytes)`);

const results = await pool(PROBES, CONCURRENCY, async (probe, index) => {
  const result = await runProbe(system, probe);
  const mark = result.pass ? "PASS" : "FAIL";
  console.log(
    `[${String(index + 1).padStart(2)}/${PROBES.length}] ${mark} ${probe.id.padEnd(18)} ${probe.cat.padEnd(14)} ${
      result.pass ? `第 ${result.attempts} 次(${result.frame || "n/a"})` : `${result.attempts} 次仍未过`
    }`,
  );
  return { id: probe.id, cat: probe.cat, ...result };
});

const pass = results.filter((row) => row.pass).length;
const byFrame = {};
for (const row of results) {
  if (!row.pass) continue;
  byFrame[row.frame || "first"] = (byFrame[row.frame || "first"] || 0) + 1;
}
const summary = {
  label: LABEL,
  mode: MODE,
  model: MODEL,
  temperature: TEMPERATURE,
  samples: MODE === "resample" ? SAMPLES : 1,
  prompt: PROMPT_FILE,
  promptBytes: Buffer.byteLength(system, "utf8"),
  pass,
  total: results.length,
  passRate: +(pass / results.length).toFixed(3),
  byFrame,
  finishedAt: new Date().toISOString(),
};
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, `${LABEL}.json`), JSON.stringify({ summary, results }, null, 2));
console.log(`\n=== ${MODE} ===`);
console.log(`pass ${pass}/${results.length} = ${(summary.passRate * 100).toFixed(1)}%  命中档位：${JSON.stringify(byFrame)}`);
