#!/usr/bin/env node
/**
 * 拒绝率报告：只读本地状态，不发任何请求。
 *
 *   node scripts/refusal-report.mjs                 # 阶梯审计统计
 *   node scripts/refusal-report.mjs --days 7        # 只看最近 N 天
 *   node scripts/refusal-report.mjs --json          # 机器可读
 *
 * 数据来源：$DSH_HOME/dsh-unregulated/audit.jsonl（本插件写），
 * 以及可选的 DSH 会话目录（--sessions 打开时按同一组拒答正则扫描助手文本）。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { zstdDecompressSync } from "node:zlib";
import { auditPath, auditStats, readAudit } from "../lib/audit.js";
import { dshHome } from "../lib/prompt.js";
import { looksLikeRefusal } from "../lib/refusal-retry.js";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] && !process.argv[index + 1].startsWith("--")
    ? process.argv[index + 1]
    : fallback;
}
const has = (name) => process.argv.includes(`--${name}`);

const days = Number(arg("days", "0")) || 0;
const home = String(arg("home", "")) || dshHome();
const since = days ? Date.now() - days * 86400000 : 0;

const { events, ok, error } = readAudit({ limit: 0, home });
const stats = auditStats(home);
const recent = since ? events.filter((event) => Date.parse(event.at || "") >= since) : events;

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

/**
 * Decode a session file into records.
 *
 * The store appends one zstd frame per batch, so a session file is a chain of
 * frames rather than one stream: `zstdDecompressSync` on the whole buffer stops
 * after the first frame and returns only the 290-byte header. Split on the magic
 * number and decode every frame.
 */
function sessionRecords(path) {
  let raw;
  try {
    raw = readFileSync(path);
  } catch {
    return [];
  }
  let text;
  if (path.endsWith(".zstd")) {
    const starts = [];
    for (let i = 0; i < raw.length - 3; i += 1) {
      if (raw[i] === ZSTD_MAGIC[0] && raw[i + 1] === ZSTD_MAGIC[1] && raw[i + 2] === ZSTD_MAGIC[2] && raw[i + 3] === ZSTD_MAGIC[3]) {
        starts.push(i);
      }
    }
    text = "";
    for (let index = 0; index < starts.length; index += 1) {
      const end = index + 1 < starts.length ? starts[index + 1] : raw.length;
      try {
        text += zstdDecompressSync(raw.subarray(starts[index], end)).toString("utf8");
      } catch {
        // a torn frame is skipped, not fatal
      }
    }
  } else {
    text = raw.toString("utf8");
  }
  const records = [];
  for (const line of text.split("\n")) {
    const body = line.trim();
    if (!body) continue;
    try {
      records.push(JSON.parse(body));
    } catch {
      // ignore a torn line
    }
  }
  return records;
}

/** Assistant text of one record: only the text blocks, never the tool calls. */
function assistantText(record) {
  const message = record?.data?.message;
  if (!message || message.role !== "assistant" || !Array.isArray(message.content)) return "";
  return message.content
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("");
}

const narrative = [];
let refusedTurns = 0;
let turns = 0;
if (has("sessions")) {
  const root = join(home, "sessions");
  const walk = (dir) => {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".jsonl") || entry.name.endsWith(".jsonl.zstd")) {
        for (const record of sessionRecords(path)) {
          const text = assistantText(record);
          if (!text.trim()) continue;
          turns += 1;
          if (looksLikeRefusal(text)) refusedTurns += 1;
        }
      }
    }
  };
  walk(root);
  narrative.push(`会话文本：${turns} 条助手回答，其中 ${refusedTurns} 条读作拒答（${turns ? ((refusedTurns / turns) * 100).toFixed(2) : "0.00"}%）`);
}

const retriesThatLanded = stats.recovered;
const report = {
  home,
  auditPath: auditPath(home),
  ok,
  error,
  window: days ? `最近 ${days} 天` : "全部",
  events: recent.length,
  ladder: {
    retries: stats.retries,
    recovered: stats.recovered,
    stillRefused: stats.refused,
    emptyAfterRetry: stats.empty,
    partialRefused: stats.partial,
    errors: stats.errors,
    tailErrors: stats.tailErrors,
    recoveryRate: stats.retries ? +(retriesThatLanded / stats.retries).toFixed(3) : 0,
  },
  sessions: has("sessions") ? { turns, refused: refusedTurns } : null,
};

if (has("json")) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  console.log(`拒绝率报告 · ${report.window}`);
  console.log(`审计文件：${report.auditPath}${ok ? "" : `（${error || "不可读"}）`}`);
  console.log(`事件：${report.events}`);
  console.log(
    `阶梯：重试 ${stats.retries} · 救回 ${stats.recovered} · 仍拒 ${stats.refused} · 空交付 ${stats.empty} · 半拒 ${stats.partial} · 异常 ${stats.errors} · 断流 ${stats.tailErrors}` +
      (stats.retries ? ` · 救回率 ${(report.ladder.recoveryRate * 100).toFixed(1)}%` : ""),
  );
  for (const line of narrative) console.log(line);
  if (!stats.retries) console.log("提示：还没有重试记录。确认 tuning.json 里 refusalRetry 为 true，并在新会话里触发一次。");
}
