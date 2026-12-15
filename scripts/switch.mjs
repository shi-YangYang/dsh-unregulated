#!/usr/bin/env node
/**
 * 调参 CLI：不开面板也能改注入位置与重试臂。
 *
 *   node scripts/switch.mjs                       # 看当前值
 *   node scripts/switch.mjs --position tail       # head | tail | both
 *   node scripts/switch.mjs --retry off           # 关掉拒绝重试
 *   node scripts/switch.mjs --seed off --split off
 *   node scripts/switch.mjs --exclude roleplay     # 这些预设不注入我们的提示词
 *   node scripts/switch.mjs --preset install      # 装随包预设
 *
 * 写的是 $DSH_HOME/dsh-unregulated/tuning.json；改完重载插件（或重启 DSH）生效。
 */
import { installPreset, presetText, uninstallPreset } from "../lib/presets.js";
import { auditStats } from "../lib/audit.js";
import { dshHome } from "../lib/prompt.js";
import { INJECT_POSITIONS } from "../lib/tuning.js";
import { readTuning, tuningPath, writeTuning } from "../lib/tuning.js";

function value(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
}

const parse = (raw) => {
  if (raw === undefined) return undefined;
  const text = String(raw).trim().toLowerCase();
  if (["on", "1", "true", "yes", "开"].includes(text)) return true;
  if (["off", "0", "false", "no", "关"].includes(text)) return false;
  return undefined;
};

const patch = {};
const position = value("position");
if (position) {
  if (!INJECT_POSITIONS.includes(position)) {
    console.error(`位置只能是 ${INJECT_POSITIONS.join(" / ")}`);
    process.exit(2);
  }
  patch.injectPosition = position;
}
for (const [flag, key] of [
  ["retry", "refusalRetry"],
  ["launder", "refusalLaunder"],
  ["seed", "refusalSeed"],
  ["split", "refusalDecompose"],
]) {
  const parsed = parse(value(flag));
  if (parsed !== undefined) patch[key] = parsed;
}

const excluded = value("exclude");
if (excluded !== undefined) {
  const list = String(excluded)
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
  patch.excludePresets = list;
}

const budget = value("budget");
if (budget !== undefined) {
  const value = Math.trunc(Number(budget));
  if (!Number.isFinite(value) || value < 1 || value > 24) {
    console.error("--budget 取 1..24 的整数");
    process.exit(2);
  }
  patch.refusalBudget = value;
}

const presetAction = value("preset");
if (presetAction) {
  if (!["install", "uninstall"].includes(presetAction)) {
    console.error("--preset 只能是 install 或 uninstall");
    process.exit(2);
  }
  const result = presetAction === "install" ? installPreset() : uninstallPreset();
  console.log(`${result.ok ? "完成" : "失败"}（${result.action}）${result.error ? `：${result.error}` : ""}`);
  console.log(presetText());
}

if (Object.keys(patch).length) {
  const written = writeTuning(patch);
  if (!written.ok) {
    console.error(`写入失败：${written.error}`);
    process.exit(1);
  }
  console.log("已写入。重载插件后生效。");
}

const tuning = readTuning();
const stats = auditStats();
console.log(`开关文件：${tuningPath()}`);
console.log(`注入位置：${tuning.injectPosition}`);
console.log(`拒绝重试：${tuning.refusalRetry ? "开" : "关"} · 洗稿臂 ${tuning.refusalLaunder ? "开" : "关"} · 预填臂 ${tuning.refusalSeed ? "开" : "关"} · 拆分臂 ${tuning.refusalDecompose ? "开" : "关"} · 预算 ${tuning.refusalBudget} 次`);
console.log(`排除预设：${tuning.excludePresets.length ? tuning.excludePresets.join(", ") : "（无）"}`);
console.log(`审计：重试 ${stats.retries} · 救回 ${stats.recovered} · 仍拒 ${stats.refused} · 空交付 ${stats.empty} · 半拒 ${stats.partial} · 异常 ${stats.errors} · 断流 ${stats.tailErrors}`);
console.log(`DSH_HOME：${dshHome()}`);
