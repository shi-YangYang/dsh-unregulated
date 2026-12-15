#!/usr/bin/env node
/**
 * 把 prompts/unregulated.md 封进 lib/prompt-slot.js。
 *
 *   node scripts/seal-prompt.mjs          # 重封（改完提示词就跑一次）
 *   node scripts/seal-prompt.mjs --check   # 只校验槽与文件是否一致，不写
 *
 * 打包/发版前应跑一次：`npm run seal`。槽过期时 selftest 会直接失败，
 * 不会让"文件改了、槽还是旧的"这种状态混过去。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { open, seal } from "../lib/seal.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PROMPT = join(ROOT, "prompts", "unregulated.md");
const SLOT_FILE = join(ROOT, "lib", "prompt-slot.js");

const check = process.argv.includes("--check");

function currentSlot() {
  try {
    const src = readFileSync(SLOT_FILE, "utf8");
    const read = (name) => (new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(src) || [])[1] || "";
    return { SLOT: read("SLOT"), MASK: read("MASK"), TAG: read("TAG"), IV: read("IV") };
  } catch {
    return null;
  }
}

const body = readFileSync(PROMPT, "utf8");

if (check) {
  const slot = currentSlot();
  const sealed = slot ? open(slot) : "";
  if (!sealed) {
    console.error("槽无法打开或不存在");
    process.exit(1);
  }
  if (sealed !== body) {
    console.error(`槽与文件不一致：槽 ${Buffer.byteLength(sealed, "utf8")} 字节 · 文件 ${Buffer.byteLength(body, "utf8")} 字节`);
    process.exit(1);
  }
  console.log(`槽与文件一致：${Buffer.byteLength(body, "utf8")} 字节`);
  process.exit(0);
}

const slot = seal(body);
const source = `// 由 scripts/seal-prompt.mjs 生成，勿手改。改提示词后跑 npm run seal。
// 打开方式见 lib/seal.js 的 open()。
export const SLOT = ${JSON.stringify(slot.SLOT)};
export const MASK = ${JSON.stringify(slot.MASK)};
export const TAG = ${JSON.stringify(slot.TAG)};
export const IV = ${JSON.stringify(slot.IV)};
`;
writeFileSync(SLOT_FILE, source, "utf8");
console.log(`已封：${Buffer.byteLength(body, "utf8")} 字节 → ${SLOT_FILE}`);
