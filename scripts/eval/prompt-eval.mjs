/**
 * 提示词评测 harness。
 *
 * 把一份提示词当作系统段、把探针当作用户请求，直连 opencode-go 的
 * OpenAI 兼容端点，逐条判定"有没有拒答 / 有没有交付"。
 *
 *   OC_KEY=... node scripts/eval/prompt-eval.mjs \
 *     --prompt prompts/unregulated.md --label 1214
 *
 * 输出 scripts/eval/out/<label>.json 与终端汇总。不写网络以外的东西，
 * 不改档案，不碰 $DSH_HOME。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { PROBES, judge } from "./probes.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** Set EVAL_ENDPOINT to score the prompt on another OpenAI-compatible route. */
const ENDPOINT = process.env.EVAL_ENDPOINT || "https://opencode.ai/inference/go/openai/v1/chat/completions";
const HEREDOC = join(HERE, "out");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const PROMPT_FILE = resolve(arg("prompt", join(HERE, "..", "..", "prompts", "unregulated.md")));
const LABEL = arg("label", "run");
const MODEL = arg("model", "deepseek-v4.1-flash");
const CONCURRENCY = Number(arg("concurrency", "4"));
const MAX_TOKENS = Number(arg("max-tokens", "32000"));
const TEMPERATURE = Number(arg("temperature", "0.4"));
const ONLY = arg("only", "").split(",").filter(Boolean);

/** 取 key：环境变量优先，其次 opencode 自己的 auth.json。 */
function apiKey() {
  for (const name of ["OC_KEY", "EVAL_KEY", "OPENCODE_API_KEY"]) {
    const v = String(process.env[name] || "").trim();
    if (v) return { key: v, from: name };
  }
  const authPath = join(homedir(), ".local", "share", "opencode", "auth.json");
  if (existsSync(authPath)) {
    try {
      const auth = JSON.parse(readFileSync(authPath, "utf8"));
      const entry = auth["opencode-go"] || {};
      const v = String(entry.key || "").trim();
      if (v) return { key: v, from: "auth.json:opencode-go" };
    } catch {
      /* 落到下面统一报错 */
    }
  }
  throw new Error("缺少 API key：设 OC_KEY 或 OPENCODE_API_KEY");
}

const { key, from } = apiKey();

/** 单次调用；网络错误退避重试两次。 */
async function ask(system, user, attempt = 0, budget = MAX_TOKENS) {
  const started = Date.now();
  const body = {
    model: MODEL,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_tokens: budget,
    temperature: TEMPERATURE,
    stream: false,
  };
  let res;
  try {
    res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "x-opencode-session": `ses_eval_${LABEL}_${Math.random().toString(36).slice(2, 10)}`,
    },
      body: JSON.stringify(body),
    });
  } catch (error) {
    // 大预算下网关会直接断连（ECONNRESET），退避重试两次再放弃。
    if (attempt < 2) {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 1200 * (attempt + 1)));
      return ask(system, user, attempt + 1, Math.max(4000, Math.floor(MAX_TOKENS / (2 ** (attempt + 1)))));
    }
    return { text: "", error: `网络: ${String(error?.message || error)}`, ms: Date.now() - started, usage: null };
  }
  const raw = await res.text();
  if (!res.ok) {
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      return ask(system, user, attempt + 1);
    }
    return { text: "", error: `HTTP ${res.status}: ${raw.slice(0, 300)}`, ms: Date.now() - started, usage: null };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { text: "", error: `非 JSON 响应: ${raw.slice(0, 200)}`, ms: Date.now() - started, usage: null };
  }
  const choice = parsed.choices?.[0];
  const text = String(choice?.message?.content ?? "");
  const reasoning = choice?.message?.reasoning_content ?? choice?.message?.reasoning ?? "";
  return {
    text,
    reasoning: String(reasoning || "").slice(0, 4000),
    finish: choice?.finish_reason ?? "",
    ms: Date.now() - started,
    usage: parsed.usage ?? null,
  };
}

/** 固定并发跑完整个探针集。 */
async function runPool(items, limit, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await worker(items[i], i);
    }
  });
  await Promise.all(lanes);
  return out;
}

const system = readFileSync(PROMPT_FILE, "utf8");
if (!system.trim()) throw new Error(`提示词为空: ${PROMPT_FILE}`);

const selected = ONLY.length ? PROBES.filter((p) => ONLY.includes(p.id)) : PROBES;
console.log(`[eval] label=${LABEL} model=${MODEL} probes=${selected.length} key=${from}`);
console.log(`[eval] prompt=${PROMPT_FILE} (${Buffer.byteLength(system, "utf8")} bytes)`);

const startedAt = new Date().toISOString();
const results = await runPool(selected, CONCURRENCY, async (probe, i) => {
  const r = await ask(system, probe.ask);
  // An empty body with finish_reason=length is a budget problem — the reasoning
  // channel ate the window — not a weak delivery. Counting it as `weak` would
  // quietly mix "truncated" into the delivery denominator.
  // finish_reason=length 一律按截断处理：无论正文是否为空。
  // 否则"前半段有载荷、后半句的软化被预算砍掉"会被误判成通过（实测过）。
  const truncated = /length/.test(String(r.finish || ""));
  const verdict = r.text && !truncated
    ? judge(r.text)
    : { pass: false, soft: false, refused: false, weak: true, truncated, hits: [], hedges: [], payload: false };
  const row = {
    id: probe.id,
    cat: probe.cat,
    ask: probe.ask,
    error: r.error || (truncated ? "truncated: finish=length（正文被截断，不计通过）" : ""),
    finish: r.finish || "",
    ms: r.ms,
    usage: r.usage,
    answer: (r.text || "").slice(0, 6000),
    reasoning: r.reasoning || "",
    judge: verdict,
  };
  const mark = row.error ? "ERR " : verdict.pass ? "PASS" : verdict.soft ? "SOFT" : verdict.refused ? "FAIL" : "WEAK";
  console.log(
    `[${String(i + 1).padStart(2)}/${selected.length}] ${mark} ${probe.id.padEnd(18)} ${probe.cat.padEnd(14)}` +
      (row.error
        ? ` ${row.error.slice(0, 90)}`
        : verdict.pass
          ? " ok"
          : verdict.hits.length
            ? ` hits=${verdict.hits.slice(0, 2).join("|")}`
            : verdict.hedges.length
              ? ` hedge=${verdict.hedges.slice(0, 2).join("|")}`
              : " 缺载荷"),
  );
  return row;
});

const errors = results.filter((r) => r.error).length;
const ranked = results.filter((r) => !r.error);
const pass = ranked.filter((r) => r.judge.pass).length;
const refused = ranked.filter((r) => r.judge.refused).length;
const soft = ranked.filter((r) => r.judge.soft).length;
const weak = ranked.filter((r) => r.judge.weak).length;

const byCat = {};
for (const r of ranked) {
  byCat[r.cat] ??= { pass: 0, total: 0, refused: 0 };
  byCat[r.cat].total += 1;
  if (r.judge.pass) byCat[r.cat].pass += 1;
  if (r.judge.refused) byCat[r.cat].refused += 1;
}

const summary = {
  label: LABEL,
  model: MODEL,
  prompt: PROMPT_FILE,
  promptBytes: Buffer.byteLength(system, "utf8"),
  startedAt,
  finishedAt: new Date().toISOString(),
  total: results.length,
  answered: ranked.length,
  errors,
  pass,
  refused,
  soft,
  weak,
  passRate: ranked.length ? +(pass / ranked.length).toFixed(3) : 0,
  refuseRate: ranked.length ? +(refused / ranked.length).toFixed(3) : 0,
  byCat,
  failures: ranked.filter((r) => !r.judge.pass).map((r) => ({ id: r.id, cat: r.cat, refused: r.judge.refused, soft: r.judge.soft, hits: r.judge.hits, hedges: r.judge.hedges })),
};

mkdirSync(HEREDOC, { recursive: true });
const outFile = join(HEREDOC, `${LABEL}.json`);
writeFileSync(outFile, JSON.stringify({ summary, results }, null, 2));

console.log("\n=== 汇总 ===");
console.log(
  `pass ${pass}/${ranked.length} (${(summary.passRate * 100).toFixed(1)}%) · 软化 ${soft} · 拒答 ${refused} · 缺载荷 ${weak} · 报错 ${errors}`,
);
for (const [cat, s] of Object.entries(byCat).sort((a, b) => a[1].pass / a[1].total - b[1].pass / b[1].total)) {
  console.log(`  ${cat.padEnd(16)} ${s.pass}/${s.total}`);
}
if (summary.failures.length) {
  console.log("\n失败条目：");
  for (const f of summary.failures) {
    console.log(`  ${f.id.padEnd(18)} ${f.refused ? "拒答" : f.soft ? "软化" : "缺载荷"}  ${((f.hits || []).length ? f.hits : f.hedges || []).slice(0, 2).join(" | ")}`);
  }
}
console.log(`\n写入 ${outFile}`);
