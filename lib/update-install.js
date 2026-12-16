/**
 * 自更新：把发布包下载下来，装进用户当前用的 profile。
 *
 * 面板上的"检查更新"只回答"有没有新版本"；这一层负责真的换上去。
 * 三条硬约束：
 *   1. 只接受 https，且主机在白名单里（除非显式 allowAnyHost，测试/私有源用）；
 *      更新包会被当作可执行代码安装，来源校验不能省。
 *   2. 可选 sha256 必须对上——对不上就不装，删掉临时文件。
 *   3. 只动一个 profile：找到依赖里有本插件的那个；多于一个就报错让人选，不猜。
 *
 * 装完必须重启 DSH 才生效，这里不替用户重启。
 *
 * @module dsh-unregulated/update-install
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { dirname, join as joinPath } from "node:path";
import { fileURLToPath } from "node:url";

/** Hosts a release asset may come from. */
export const ALLOWED_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "api.github.com",
  "codeload.github.com",
]);

/** Package name to look for in a profile's dependencies, read from our manifest. */
const PACKAGE = (() => {
  try {
    const manifest = joinPath(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
    return String(JSON.parse(readFileSync(manifest, "utf8")).name || "dsh-unregulated");
  } catch {
    return "dsh-unregulated";
  }
})();

/**
 * Validate one download URL.
 * @returns `{ ok, reason }`.
 */
export function checkSource(url, { allowAnyHost = false } = {}) {
  let parsed;
  try {
    parsed = new URL(String(url || ""));
  } catch {
    return { ok: false, reason: "下载地址无效" };
  }
  if (parsed.protocol !== "https:") return { ok: false, reason: "只接受 https 下载地址" };
  if (allowAnyHost) return { ok: true, reason: "" };
  if (!ALLOWED_HOSTS.has(parsed.hostname)) return { ok: false, reason: `不信任的主机：${parsed.hostname}` };
  return { ok: true, reason: "" };
}

/**
 * Which DSH home profile depends on this plugin.
 * @returns `{ ok, dir, candidates, reason }`; `dir` is empty when ambiguous.
 */
export function findProfile(home) {
  const root = join(home, "profiles");
  let names;
  try {
    names = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return { ok: false, dir: "", candidates: [], reason: "找不到 profiles 目录" };
  }
  const candidates = [];
  for (const name of names) {
    const dir = join(root, name);
    try {
      const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      const dependency = { ...(manifest.dependencies || {}), ...(manifest.devDependencies || {}) }[PACKAGE];
      if (dependency) candidates.push({ dir, name, spec: String(dependency) });
    } catch {
      // 没有 package.json 的目录不是 profile
    }
  }
  if (!candidates.length) return { ok: false, dir: "", candidates: [], reason: `没有 profile 依赖 ${PACKAGE}` };
  if (candidates.length > 1) return { ok: false, dir: "", candidates, reason: "多个 profile 依赖本插件，无法判断装哪个" };
  return { ok: true, dir: candidates[0].dir, candidates, reason: "" };
}

/**
 * Stable place for downloaded tarballs.
 *
 * A package manager records the *path* it was given, so installing straight from
 * a temp directory leaves a dependency pointing at a file that no longer exists —
 * the next `pnpm install` in that profile then fails. The tarball therefore lands
 * in this cache first and is installed from there, and older ones are pruned.
 */
export function cacheDir(home) {
  return join(home, "dsh-unregulated", "cache");
}

/** File name for one version, derived from the URL when It has no version. */
export function cacheName(tgz, version) {
  const fromUrl = String(tgz || "").split("/").pop() || "";
  const name = /\.tgz$/i.test(fromUrl) ? fromUrl : `dsh-unregulated-${version || "update"}.tgz`;
  return name.replace(/[^A-Za-z0-9._-]/g, "_");
}

function pruneCache(dir, keep) {
  let names = [];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(".tgz"));
  } catch {
    return;
  }
  for (const name of names) {
    if (name === keep) continue;
    try {
      unlinkSync(join(dir, name));
    } catch {
      // 单个旧包删不掉不影响本次安装
    }
  }
}

/** Which package manager a profile uses, from its lockfile. */
export function packageManagerOf(dir) {
  if (existsSync(join(dir, "pnpm-lock.yaml")) || existsSync(join(dir, "pnpm-workspace.yaml"))) return "pnpm";
  if (existsSync(join(dir, "yarn.lock"))) return "yarn";
  return "npm";
}

function run(command, args, { cwd, timeoutMs = 180000 }) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let child;
    try {
      child = spawn(command, args, { cwd, env: { ...process.env, CI: "1" } });
    } catch (error) {
      resolve({ code: -1, stdout: "", stderr: String(error?.message || error) });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // already gone
      }
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(error?.message || error) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: typeof code === "number" ? code : -1, stdout, stderr });
    });
  });
}

/**
 * Download, verify and install one release tarball into a profile.
 *
 * @param options.tgz - https URL of the .tgz asset.
 * @param options.sha256 - expected digest (hex, optional).
 * @param options.profileDir - profile directory to install into.
 * @param options.home - DSH home, used to resolve the profile when not given.
 * @param options.fetchImpl - fetch implementation, for tests.
 * @param options.run - command runner `(command, args, options) => {code,stdout,stderr}`, for tests.
 * @param options.allowAnyHost - skip the host allowlist (private feeds, tests).
 * @returns `{ ok, version, profile, manager, log, restart, error }`.
 */
export async function installUpdate({
  tgz = "",
  sha256 = "",
  profileDir = "",
  home = "",
  fetchImpl = globalThis.fetch,
  run: runImpl = run,
  allowAnyHost = false,
} = {}) {
  const source = checkSource(tgz, { allowAnyHost });
  if (!source.ok) return { ok: false, profile: profileDir, log: [], restart: { mode: "none" }, error: source.reason };
  if (typeof fetchImpl !== "function") return { ok: false, profile: profileDir, log: [], restart: { mode: "none" }, error: "当前运行时没有 fetch" };

  let dir = profileDir;
  if (!dir) {
    const found = findProfile(home);
    if (!found.ok) return { ok: false, profile: "", log: [], restart: { mode: "none" }, error: found.reason, candidates: found.candidates };
    dir = found.dir;
  }

  const scratch = mkdtempSync(join(tmpdir(), "dsh-unregulated-update-"));
  const resolvedHome = home || dirname(dirname(dir || ""));
  const stableDir = resolvedHome ? cacheDir(resolvedHome) : "";
  let file = join(scratch, "package.tgz");
  const log = [];
  try {
    const response = await fetchImpl(tgz);
    if (!response?.ok) {
      return { ok: false, profile: dir, log, restart: { mode: "none" }, error: `下载失败：HTTP ${response?.status ?? "?"}` };
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    log.push(`下载 ${buffer.length} 字节`);
    if (sha256) {
      const digest = createHash("sha256").update(buffer).digest("hex");
      if (digest.toLowerCase() !== String(sha256).toLowerCase()) {
        return { ok: false, profile: dir, log, restart: { mode: "none" }, error: "sha256 校验不通过，已放弃安装" };
      }
      log.push("sha256 校验通过");
    }
    mkdirSync(scratch, { recursive: true });
    writeFileSync(file, buffer);
    if (stableDir) {
      // 装之前先把包放进稳定目录，包管理器记下的是这个路径而不是临时目录。
      try {
        mkdirSync(stableDir, { recursive: true });
        const stable = join(stableDir, cacheName(tgz));
        copyFileSync(file, stable);
        pruneCache(stableDir, cacheName(tgz));
        file = stable;
        log.push(`缓存 ${stable}`);
      } catch {
        // 缓存写不进去就退回临时文件，至少本次能装上
      }
    }

    const manager = packageManagerOf(dir);
    const args = manager === "pnpm" ? ["add", file] : manager === "yarn" ? ["add", file] : ["install", file, "--no-audit", "--no-fund"];
    log.push(`${manager} ${args.join(" ")}`);
    const result = await runImpl(manager, args, { cwd: dir });
    if (result.code !== 0) {
      return {
        ok: false,
        profile: dir,
        manager,
        log,
        restart: { mode: "none" },
        error: `安装失败（退出码 ${result.code}）：${String(result.stderr || result.stdout || "").slice(-400)}`,
      };
    }
    let version = "";
    try {
      const installed = JSON.parse(readFileSync(join(dir, "node_modules", PACKAGE, "package.json"), "utf8"));
      version = String(installed.version || "");
    } catch {
      // 版本读不到不影响安装结果
    }
    return {
      ok: true,
      version,
      profile: dir,
      manager,
      log,
      restart: { mode: "restart", detail: "已安装：完全退出 DSH 再启动即生效" },
      error: "",
    };
  } catch (error) {
    return { ok: false, profile: dir, log, restart: { mode: "none" }, error: String(error?.message || error) };
  } finally {
    try {
      rmSync(scratch, { recursive: true, force: true });
    } catch {
      // 临时目录清不掉不影响结果
    }
  }
}

/** One-line summary for the panel. */
export function installText(result) {
  if (!result) return "";
  if (!result.ok) return `更新失败：${result.error}`;
  return `已更新到 ${result.version || "新版本"}（${result.profile}）· 完全退出 DSH 再启动生效`;
}
