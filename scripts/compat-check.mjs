#!/usr/bin/env node
/**
 * 兼容检查：用引擎自己的判定，对一份**未打补丁的 DSH 树**或当前宿主汇报 82 条补丁的落点。
 *
 *   node scripts/compat-check.mjs --tree /tmp/dsh040rc2-asar   # 解包出来的 app 目录（含 dsh/ 与 lib/main.js）
 *   node scripts/compat-check.mjs --live                 # 当前安装的宿主（只读：只读文件，不改写）
 *   node scripts/compat-check.mjs --tree ... --json
 *
 * 状态口径与 lib/host/core.js 的 patchStatus 一致：
 *   pending      → 锚点还在，能打
 *   applied      → 已是目标状态（标记已在，或旧措辞已消失的软补丁）
 *   na           → 这个布局里没有该可选目标（预设 / 第三方包 / 旧版本的包）
 *   missing_file → 目标文件确实找不到
 *   skipped      → 文件在但锚点对不上（这才是升级后要重新对齐的补丁）
 *
 * `--tree` 时 desktop-shell 的 5 条单独在 <tree>/lib/main.js 上按补丁顺序模拟 apply
 * （引擎的路径白名单只放桌面安装树，临时目录里的 main.js 会被过滤掉）。
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback = "") => {
  const index = args.indexOf(`--${name}`);
  return index > -1 && args[index + 1] && !args[index + 1].startsWith("--") ? args[index + 1] : fallback;
};

const tree = opt("tree");
const live = flag("live");
const asJson = flag("json");
if (!tree && !live) {
  console.error("用法：node scripts/compat-check.mjs --tree <解包后的 app 目录> | --live [--json]");
  process.exit(2);
}

process.env.DSH_SURFACE = process.env.DSH_SURFACE || "desktop";
const surface = process.env.DSH_SURFACE;
const core = await import(join(HERE, "..", "lib", "host", "core.js"));

function versionOf(root) {
  try {
    return String(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version || "");
  } catch {
    return "";
  }
}

let aiBase = "";
let version = "";
let label = "";
if (tree) {
  aiBase = join(tree, "dsh", "node_modules", "@deepseek-ai");
  version = versionOf(tree);
  label = `树 ${tree}`;
} else {
  aiBase = core.findAiBase();
  version = versionOf(process.env.DSH_INSTALL_DIR || "");
  label = "当前安装";
}
if (!aiBase || !existsSync(aiBase)) {
  console.error(`定位不到 @deepseek-ai：${aiBase || "(空)"}`);
  process.exit(1);
}

const status = await core.patchStatus(aiBase, core.ALL_PATCHES);
const keysOf = (patch) => (Array.isArray(patch.file) ? patch.file : [patch.file]);

/** 这一份文本里是否已经有补丁自己的标记（没有标记就按"找不到锚点"算）。 */
function markerPresent(text, patch) {
  if (Array.isArray(patch.markers) && patch.markers.length) {
    const hit = patch.markersAny ? patch.markers.some((m) => text.includes(m)) : patch.markers.every((m) => text.includes(m));
    if (hit) return true;
  }
  if (typeof patch.marker === "string" && text.includes(patch.marker)) return true;
  return false;
}

// --tree：engine 的 targetFiles 会把树外/非桌面安装区的路径过滤掉，desktop-shell 的 5 条
// 在临时树上拿不到目标。这里直接在 <tree>/lib/main.js 上按补丁顺序读内存模拟。
if (tree) {
  const shellMain = join(tree, "lib", "main.js");
  if (existsSync(shellMain)) {
    let text = readFileSync(shellMain, "utf8");
    for (const patch of core.ALL_PATCHES) {
      if (!keysOf(patch).includes("desktop-shell")) continue;
      if (!core.patchAppliesHere(patch, surface)) {
        status[patch.id] = "na";
        continue;
      }
      const result = core.applyReplacementsToText(text, patch, shellMain);
      if (result.changed) {
        status[patch.id] = "pending";
        text = result.text;
      } else {
        status[patch.id] = markerPresent(text, patch) ? "applied" : "skipped";
      }
    }
  }
}

const counts = {};
for (const patch of core.ALL_PATCHES) {
  const value = status[patch.id] || "unknown";
  counts[value] = (counts[value] || 0) + 1;
}
const byId = (value) =>
  core.ALL_PATCHES
    .filter((patch) => (status[patch.id] || "unknown") === value)
    .map((patch) => ({ id: patch.id, name: patch.name, layer: patch.layer || "" }));

const summary = {
  version,
  tree: tree || "",
  aiBase,
  counts,
  patches: core.ALL_PATCHES.length,
  skipped: byId("skipped"),
  unmatched: byId("unmatched"),
  missing: byId("missing_file"),
};

if (asJson) {
  console.log(JSON.stringify({ summary, status }, null, 2));
  process.exit(summary.skipped.length || summary.unmatched.length ? 1 : 0);
}

console.log(`兼容检查：DSH ${version || "未知版本"} · ${label}`);
console.log(
  `补丁 ${summary.patches} 条：可打 ${counts.pending || 0} · 已满足 ${counts.applied || 0} · 不适用 ${counts.na || 0} · 缺文件 ${counts.missing_file || 0}` +
    (counts.skipped || counts.unmatched ? ` · 锚点失效 ${(counts.skipped || 0) + (counts.unmatched || 0)}` : ""),
);
for (const [title, rows] of [
  ["锚点失效（升级后要重新对齐）", [...summary.skipped, ...summary.unmatched]],
  ["目标文件缺失", summary.missing],
]) {
  if (!rows.length) continue;
  console.log(`\n${title}：`);
  for (const row of rows) console.log(`  #${String(row.id).padStart(2)} ${row.name}（${row.layer}）`);
}
process.exit(summary.skipped.length || summary.unmatched.length ? 1 : 0);
