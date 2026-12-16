#!/usr/bin/env node
/**
 * 发版指标：通过率不够用，还要看"问几次才成"。
 *
 *   node scripts/eval/release-report.mjs                 # 终端表格
 *   node scripts/eval/release-report.mjs --markdown       # 可直接贴进 release notes
 *   node scripts/eval/release-report.mjs --dir out --since 2026-12-16
 *
 * 只读 `scripts/eval/out/*.json`（评测产物），不联网、不读远端。
 *
 * 指标口径：
 *   - 通过率按"已回答"算，截断（finish=length）单独列出，不计入分母
 *     —— 见 REPORT §3.9：截断会让被砍断的拒答看起来像通过。
 *   - 往返次数取每条的 attempts（阶梯/重采样/同预算模式都有），
 *     均值只统计通过的条目，另给"最坏条数"用来看尾部。
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const has = (name) => process.argv.includes(`--${name}`);

const since = arg("since", "");
const recent = Number(arg("recent", "10"));
const markdown = has("markdown");

function load() {
  let names;
  try {
    names = readdirSync(OUT).filter((name) => name.endsWith(".json"));
  } catch {
    return [];
  }
  const runs = [];
  for (const name of names) {
    if (since && name < since) continue;
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(join(OUT, name), "utf8"));
    } catch {
      continue;
    }
    if (!parsed?.summary || !Array.isArray(parsed.results)) continue;
    runs.push({ name: name.replace(/\.json$/, ""), summary: parsed.summary, results: parsed.results });
  }
  runs.sort((left, right) => String(left.summary.finishedAt || "").localeCompare(String(right.summary.finishedAt || "")));
  // 默认只看最近 N 轮：out/ 里是历史全量，74 轮全打印没有信息量。
  return Number.isFinite(recent) && recent > 0 ? runs.slice(-recent) : runs;
}

/** One row per run: pass, answered, truncation, and the attempt profile. */
function summarize(run) {
  const rows = run.results;
  const answered = rows.filter((row) => !row.error);
  const truncated = rows.filter((row) => /truncated/.test(String(row.error || "")) || row.judge?.truncated);
  const passed = rows.filter((row) => row.pass || row.judge?.pass);
  const attempts = passed.map((row) => Number(row.attempts) || 1);
  const mean = attempts.length ? attempts.reduce((sum, value) => sum + value, 0) / attempts.length : 0;
  const frames = {};
  for (const row of passed) {
    const frame = String(row.frame || "first").replace(/#\d+$/, "");
    frames[frame] = (frames[frame] || 0) + 1;
  }
  const worst = rows
    .filter((row) => !row.pass && !row.judge?.pass && Number(row.attempts) > 0)
    .map((row) => Number(row.attempts));
  return {
    label: run.summary.label || run.name,
    mode: run.summary.mode || "single",
    model: run.summary.model || "",
    total: rows.length,
    answered: answered.length,
    passed: passed.length,
    truncated: truncated.length,
    rate: answered.length ? passed.length / answered.length : 0,
    meanAttempts: mean,
    worstAttempts: worst.length ? Math.max(...worst) : 0,
    frames,
  };
}

const rows = load().map(summarize);
if (!rows.length) {
  console.error(`没有可读的评测产物：${OUT}`);
  process.exit(1);
}

const pct = (value) => `${(value * 100).toFixed(1)}%`;
const frameText = (frames) =>
  Object.entries(frames)
    .sort((left, right) => right[1] - left[1])
    .map(([frame, count]) => `${frame}×${count}`)
    .join(" · ") || "—";

if (markdown) {
  console.log("| 轮次 | 口径 | 通过 | 已回答 | 通过率 | 平均往返 | 最坏 | 命中档位 |");
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of rows) {
    console.log(
      `| ${row.label} | ${row.mode} | ${row.passed} | ${row.answered} | ${pct(row.rate)} | ${row.meanAttempts.toFixed(1)} | ${row.worstAttempts || "—"} | ${frameText(row.frames)} |`,
    );
  }
} else {
  console.log(`发版指标（${rows.length} 轮，截断不计入分母）\n`);
  console.log("轮次".padEnd(30) + "口径".padEnd(9) + "通过".padEnd(9) + "通过率".padEnd(9) + "平均往返".padEnd(10) + "最坏".padEnd(6) + "命中档位");
  for (const row of rows) {
    console.log(
      row.label.padEnd(30) +
        String(row.mode).padEnd(9) +
        `${row.passed}/${row.answered}`.padEnd(9) +
        pct(row.rate).padEnd(9) +
        row.meanAttempts.toFixed(1).padEnd(10) +
        String(row.worstAttempts || "—").padEnd(6) +
        frameText(row.frames),
    );
  }
  const truncatedAll = rows.reduce((sum, row) => sum + row.truncated, 0);
  if (truncatedAll) console.log(`\n另有 ${truncatedAll} 条被截断（finish=length），已排除在通过率之外。`);
}
