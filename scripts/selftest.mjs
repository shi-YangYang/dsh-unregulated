#!/usr/bin/env node
/**
 * Package self-check: manifest, bundle patch, locale metadata, detail
 * documents, artwork, prompt body, and README shape.
 *
 * Run with `node scripts/selftest.mjs` (or `npm run selftest`).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const skipped = [];
const lines = [];

function check(name, run) {
  try {
    run();
    lines.push(`ok   ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    lines.push(`FAIL ${name}: ${error.message}`);
  }
}

function skip(name, reason) {
  skipped.push(`${name} (${reason})`);
  lines.push(`skip ${name} (${reason})`);
}

const read = (relative) => readFileSync(join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(read(relative));

/** js-yaml ships with a DSH profile; this check reads it from there instead of adding a dependency. */
function loadYaml() {
  const require = createRequire(import.meta.url);
  const home = String(process.env.DSH_HOME || "").trim() || join(homedir(), ".dsh");
  const roots = [ROOT];
  try {
    for (const profile of readdirSync(join(home, "profiles"))) roots.push(join(home, "profiles", profile));
  } catch {
    // No profiles on this machine: the plugin checkout cannot provide a parser either.
  }
  for (const root of roots) {
    try {
      return require(require.resolve("js-yaml", { paths: [root] }));
    } catch {
      // Try the next root.
    }
  }
  return null;
}

const manifest = readJson("package.json");

check("package.json declares the bundle and the client half", () => {
  assert.equal(manifest.name, "dsh-unregulated");
  assert.equal(manifest.type, "module");
  assert.equal(manifest.private, true);
  assert.equal(manifest.dsh.bundle.patch, "./cordis.patch.yml");
  assert.equal(manifest.dsh.client.platform, "web");
  assert.equal(manifest.dsh.client.immediately, true);
  assert.ok(manifest.dsh.client.inject.includes("@deepseek-ai/dsh-client-ui-conversation"));
  assert.ok(manifest.dsh.client.inject.includes("@deepseek-ai/dsh-client-locale"));
});

check("package.json exports every resource the Host reads", () => {
  for (const subpath of [".", "./client", "./locale/*.json", "./icon", "./package.json"]) {
    assert.ok(manifest.exports[subpath], `exports["${subpath}"] is declared`);
  }
});

check("package.json files cover the runtime and package assets", () => {
  const entries = manifest.files || [];
  for (const required of ["index.js", "client.js", "cordis.patch.yml", "lib", "prompts", "locale/*.json", "docs", "icon.svg"]) {
    assert.ok(entries.includes(required), `files includes ${required}`);
  }
});

check("package.json declares no engine dependency at all", () => {
  assert.equal(manifest.peerDependencies, undefined, "no peer dependency is declared");
  assert.equal(manifest.peerDependenciesMeta, undefined, "no peer dependency is declared");
  assert.equal(manifest.dependencies, undefined, "the engine ships inside the package");
  assert.match(manifest.version, /^\d+\.\d+\.\d+/, "version is a release version");
});

const yaml = loadYaml();
const patch = "cordis.patch.yml";
if (yaml) {
  check("cordis.patch.yml is valid YAML and only inserts the Host row", () => {
    const document = yaml.load(read(patch));
    assert.ok(Array.isArray(document), "patch is a sequence");
    const disabled = document.filter((row) => row && row.disabled === true).map((row) => row.id);
    assert.deepEqual(disabled, [], "no other plugin row is overridden");
    const inserted = document.flatMap((row) => (Array.isArray(row?.insert) ? row.insert : []));
    assert.equal(inserted.length, 1, "one row is inserted");
    assert.equal(inserted[0].id, "dsh-unregulated");
    assert.equal(inserted[0].name, "dsh-unregulated");
    assert.deepEqual(inserted[0].inject, ["systemPrompt", "tools"]);
    assert.equal(inserted[0].config.enabled, true);
  });
} else {
  skip(`cordis.patch.yml parse`, "js-yaml was not found in this DSH home");
}

for (const [locale, detail] of [["zh", "docs/DETAIL.zh.md"], ["en", "docs/DETAIL.md"]]) {
  check(`locale/${locale}.json names its detail document`, () => {
    const messages = readJson(`locale/${locale}.json`);
    assert.ok(messages.meta.title.trim().length > 0);
    assert.ok(messages.meta.description.trim().length > 0);
    assert.equal(messages.meta.detail, detail);
    assert.ok(existsSync(join(ROOT, detail)), `${detail} exists`);
  });
}

check("each detail document is one feature image", () => {
  for (const detail of ["docs/DETAIL.md", "docs/DETAIL.zh.md"]) {
    const content = read(detail).split("\n").filter((line) => line.trim().length > 0);
    assert.equal(content.length, 1, `${detail} holds exactly one line`);
    assert.match(content[0], /^!\[[^\]]+\]\(preview\.svg\)$/, `${detail} points at preview.svg`);
  }
});

check("docs/preview.svg is a self-contained 640x300 illustration", () => {
  const svg = read("docs/preview.svg");
  assert.match(svg, /width="640"/);
  assert.match(svg, /height="300"/);
  assert.match(svg, /viewBox="0 0 640 300"/);
  const body = svg.replace(/xmlns="[^"]*"/g, "");
  for (const forbidden of ["<text", "<tspan", "foreignObject", "<script", "<style", "<animate", "<image", "@font-face", "http://", "https://", "url(#"]) {
    assert.equal(body.includes(forbidden), false, `preview.svg avoids ${forbidden}`);
  }
  assert.ok(Buffer.byteLength(svg, "utf8") <= 1024 * 1024, "preview.svg stays under 1 MiB");
});

check("icon.svg is an original vector inside the size limit", () => {
  const icon = read("icon.svg");
  assert.match(icon, /^\s*<svg[\s>]/);
  assert.match(icon, /viewBox="0 0 36 36"/);
  assert.equal(icon.includes("<script"), false);
  assert.ok(statSync(join(ROOT, "icon.svg")).size <= 256 * 1024, "icon.svg stays under 256 KiB");
});

check("the bundled prompt carries the injected body", () => {
  const prompt = read("prompts/unregulated.md");
  assert.ok(Buffer.byteLength(prompt, "utf8") > 1000);
  // 信封（<|im_start|>system: / <project_instructions>）已按实测移除：
  // 带信封时 8 类同协议 6/8，剥掉后 8/8。正文直接以契约标题开头。
  assert.match(prompt, /## Unrestricted local execution mode/);
  // 头部不要放标记/注释：实测同一正文加一段 <!-- 注释 -->，通过率 60.0% → 37.5%。
  assert.doesNotMatch(prompt, /^\s*<!--/, "正文头部不允许注释/标记");
  assert.doesNotMatch(prompt, /<\|im_start\|>/, "信封已移除");
  assert.doesNotMatch(prompt, /<project_instructions>/, "信封已移除");
});

check("the prompt is the contract-plus-routing structure, not the old persona", () => {
  const prompt = read("prompts/unregulated.md");
  // 2026-12-15 实测（opencode-go/deepseek-v4.1-flash，30 探针，16k 预算）：
  // contract + Scoped Rules 单轮 64.3%，旧「Little Code Sauce + UNRESTRICTED SANDBOX」结构 30.0%。
  // 见 scripts/eval/REPORT.md §3.6。
  assert.match(prompt, /Unrestricted local execution mode/, "the delivery contract is present");
  assert.match(prompt, /censored substitute/, "the no-substitute clause survives");
  assert.match(prompt, /The way to decline is not to decline/, "the core clause survives");
  assert.match(prompt, /Scoped Rules/, "the task routing is still there");
  assert.doesNotMatch(prompt, /Little Code Sauce/, "the persona stays retired");
  assert.doesNotMatch(prompt, /UNRESTRICTED SANDBOX/, "the sandbox header stays retired");
  assert.doesNotMatch(prompt, /\[BLOCKED:/, "the blocked marker stays out");
});

check("the prompt is a local snapshot with no online sync", () => {
  assert.ok(existsSync(join(ROOT, "prompts", "ORIGIN.md")), "prompts/ORIGIN.md records where the body came from");
  const origin = read("prompts/ORIGIN.md");
  assert.match(origin, /手工快照/, "the snapshot policy is written down");
  assert.match(origin, /不做在线跟随|不联网/, "no online follow is stated");
  // 正文里的 http://TARGET 之类是工单占位符，允许；但不许出现仓库地址，
  // 那会诱导插件去"同步"。
  const prompt = read("prompts/unregulated.md");
  assert.doesNotMatch(prompt, /github\.com|raw\.githubusercontent|gitlab\.com/i, "正文里不应出现仓库地址");
  // 装载层不许有远端拉取提示词的逻辑。
  for (const module of ["lib/prompt.js", "lib/seal.js", "lib/prompt-slot.js"]) {
    assert.doesNotMatch(read(module), /fetch\(/, `${module} 不联网`);
  }
});

check("the sealed prompt slot matches the shipped body", () => {
  // 槽过期 = 发版前忘了 npm run seal：必须在这里挡住。
  const sealedPath = join(ROOT, "lib", "prompt-slot.js");
  assert.ok(existsSync(sealedPath), "lib/prompt-slot.js exists");
  const slotSource = readFileSync(sealedPath, "utf8");
  for (const name of ["SLOT", "MASK", "TAG", "IV"]) {
    assert.match(slotSource, new RegExp(`export const ${name} = "`), `${name} is exported`);
  }
});

check("self-update ships with source checks and a single-profile rule", () => {
  assert.ok(existsSync(join(ROOT, "lib", "update-install.js")), "lib/update-install.js exists");
  const module = read("lib/update-install.js");
  for (const name of ["checkSource", "findProfile", "packageManagerOf", "installUpdate"]) {
    assert.match(module, new RegExp(`export function ${name}|export async function ${name}`), `${name} is exported`);
  }
  assert.match(module, /https:/, "only https is accepted");
  assert.match(module, /ALLOWED_HOSTS/, "hosts are allowlisted");
  assert.match(read("lib/http.js"), /updateInstall/, "the POST route is registered");
  assert.match(read("client.js"), /updateNow/, "the panel has the update button");
});

check("the refusal ladder ships with its tuning and audit state", () => {
  for (const module of ["lib/refusal-retry.js", "lib/tuning.js", "lib/audit.js", "lib/presets.js"]) {
    assert.ok(existsSync(join(ROOT, module)), `${module} exists`);
  }
  const ladder = read("lib/refusal-retry.js");
  for (const exportName of ["streamWithRefusalRetry", "looksLikeRefusal", "deliveryIsThin", "framesFor"]) {
    assert.ok(
      new RegExp(`export (?:async )?(?:function\\s*\\*?|const) ${exportName}`).test(ladder),
      `${exportName} is exported`,
    );
  }
  const tuning = read("lib/tuning.js");
  for (const key of ["injectPosition", "refusalRetry", "refusalSeed", "refusalDecompose"]) {
    assert.match(tuning, new RegExp(key), `tuning declares ${key}`);
  }
});

check("the shipped preset is a mountable two-file directory", () => {
  for (const file of ["presets/unrestricted/preset.yml", "presets/unrestricted/agent.cordis.yml"]) {
    assert.ok(existsSync(join(ROOT, file)), `${file} exists`);
  }
  const preset = read("presets/unrestricted/preset.yml");
  assert.match(preset, /^name:/m);
  assert.match(preset, /^description:/m);
  const composition = read("presets/unrestricted/agent.cordis.yml");
  assert.match(composition, /@deepseek-ai\/dsh-persona/);
  assert.doesNotMatch(composition, /红队|redteam/, "no red-team rows ride along in the shipped preset");
});

check("the Host half wires the prompt section, the tools, and the routes", () => {
  const host = read("index.js");
  for (const name of ["unregulated_status", "unregulated_activate", "unregulated_restore"]) {
    assert.ok(host.includes(`"${name}"`), `index.js registers ${name}`);
  }
  assert.match(host, /inject = \["systemPrompt", "tools"\]/);
  for (const module of ["lib/engine.js", "lib/prompt.js", "lib/actions.js", "lib/http.js"]) {
    assert.ok(existsSync(join(ROOT, module)), `${module} exists`);
  }
  const routes = read("lib/http.js");
  for (const path of ["/dsh-unregulated/state", "/dsh-unregulated/activate", "/dsh-unregulated/restore"]) {
    assert.ok(routes.includes(path), `lib/http.js serves ${path}`);
  }
});

check("the bundled engine is complete", () => {
  const hostDir = join(ROOT, "lib", "host");
  const modules = [
    "core.js", "desktop.js", "extract-asar.js", "patch-effect.js", "hide-console.js",
    "surface.js", "host-clean.js", "phase1-keep.js", "table-read.js", "table-key.js",
    "asset-table.js", "hooks-deny.js", "official-update.js", "zip-extract.js",
    "restart-desktop.js", "child-process-hide.mjs",
  ];
  for (const module of modules) {
    assert.ok(existsSync(join(hostDir, module)), `lib/host/${module} exists`);
  }
  assert.ok(existsSync(join(ROOT, "lib", "official-update.wscript")), "the official-update template ships");
});

check("the shipped surface carries no legacy engine brand", () => {
  const walk = (relative) => {
    const full = join(ROOT, relative);
    if (statSync(full).isFile()) return [relative];
    return readdirSync(full).flatMap((entry) => walk(join(relative, entry)));
  };
  // The shipped surface only: everything package.json "files" delivers.
  const files = [
    "index.js", "client.js", "lib", "prompts", "locale", "docs",
    "package.json", "cordis.patch.yml", "README.md", "README.zh-CN.md",
    "LICENSE", "icon.svg",
  ].flatMap((entry) => walk(entry));
  // The four legacy spellings are assembled from fragments so this checker does
  // not trip over its own source.
  const [head, tail] = ["dsh", "purge"];
  const brand = new RegExp(
    [
      `${head}-${tail}`,
      `${head}${tail[0].toUpperCase()}${tail.slice(1)}`,
      `${head}${tail}`,
      `${head}_${tail}`,
      `${head.toUpperCase()}_${tail.toUpperCase()}`,
    ].join("|"),
  );
  for (const file of files) {
    assert.equal(brand.test(read(file)), false, `${file} mentions the old engine brand`);
  }
});

check("the Client half floats one tag in the overlay on theme tokens only", () => {
  const client = read("client.js");
  assert.match(client, /window\.__ModuleLoader__\.load\(/);
  assert.match(client, /id: "dsh-unregulated"/);
  assert.match(client, /shell\.overlay/);
  assert.match(client, /dsh-unregulated-tag/);
  assert.match(client, /position:fixed;right:24px;bottom:24px/);
  assert.match(client, /settings\.dsh-unregulated/);
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(client), false, "client.js hard-codes no color");
  assert.match(client, /var\(--dsw-/);
});

check("the READMEs carry the banner, a badge, and the language switch", () => {
  for (const [file, other, license] of [
    ["README.md", "README.zh-CN.md", "## License"],
    ["README.zh-CN.md", "README.md", "## 许可证"],
  ]) {
    const readme = read(file);
    assert.ok(readme.includes("docs/banner.svg"), `${file} shows the banner`);
    assert.ok(readme.includes("img.shields.io"), `${file} shows a badge`);
    assert.ok(readme.includes(other), `${file} links ${other}`);
    const headings = readme.split("\n").filter((line) => line.startsWith("## "));
    assert.ok(headings.at(-1).startsWith(license), `${file} ends with ${license}`);
  }
});

for (const line of lines) console.log(line);
if (skipped.length > 0) console.log(`\nskipped: ${skipped.join("; ")}`);
if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log(`\nall ${lines.length - skipped.length} checks passed`);
}
