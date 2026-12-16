import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkSource, findProfile, installUpdate, installText, packageManagerOf } from "../lib/update-install.js";

const TGZ = "https://github.com/o/r/releases/download/v1.3.0/dsh-unregulated-1.3.0.tgz";

function home({ profiles }) {
  const root = mkdtempSync(join(tmpdir(), "dsh-unregulated-update-"));
  for (const [name, manifest] of Object.entries(profiles)) {
    const dir = join(root, "profiles", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest), "utf8");
  }
  return root;
}

const okFetch = (body = "tarball-bytes") => async () => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => Buffer.from(body),
});

test("only https from a trusted host is accepted", () => {
  assert.equal(checkSource(TGZ).ok, true);
  assert.equal(checkSource("https://evil.example/a.tgz").ok, false);
  assert.equal(checkSource("http://github.com/a.tgz").ok, false);
  assert.equal(checkSource("not a url").ok, false);
  assert.equal(checkSource("https://evil.example/a.tgz", { allowAnyHost: true }).ok, true);
});

test("the profile is resolved from its dependency on this package", () => {
  const root = home({ profiles: { desktop: { dependencies: { "dsh-unregulated": "link:/x" } } } });
  try {
    const found = findProfile(root);
    assert.equal(found.ok, true);
    assert.equal(found.dir, join(root, "profiles", "desktop"));
    assert.equal(packageManagerOf(found.dir), "npm");
    mkdirSync(join(found.dir, "pnpm-lock.yaml"), { recursive: true });
    assert.equal(packageManagerOf(found.dir), "pnpm");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("two dependent profiles are refused instead of guessed", () => {
  const root = home({
    profiles: {
      a: { dependencies: { "dsh-unregulated": "1.0.0" } },
      b: { dependencies: { "dsh-unregulated": "1.0.0" } },
    },
  });
  try {
    const found = findProfile(root);
    assert.equal(found.ok, false);
    assert.match(found.reason, /多个 profile/);
    assert.equal(found.candidates.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a good tarball is installed with the profile's package manager", async () => {
  const root = home({ profiles: { desktop: { dependencies: { "dsh-unregulated": "link:/x" } } } });
  const calls = [];
  try {
    const result = await installUpdate({
      tgz: TGZ,
      profileDir: join(root, "profiles", "desktop"),
      fetchImpl: okFetch(),
      run: async (command, args, options) => {
        calls.push([command, ...args, `cwd=${options.cwd}`]);
        // 模拟安装完成后的文件
        const dir = join(options.cwd, "node_modules", "dsh-unregulated");
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "package.json"), JSON.stringify({ version: "1.3.0" }), "utf8");
        return { code: 0, stdout: "ok", stderr: "" };
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.version, "1.3.0");
    assert.equal(calls.length, 1);
    assert.match(calls[0].join(" "), /^npm install .*dsh-unregulated-1\.3\.0\.tgz/);
    assert.match(installText(result), /已更新到 1\.3\.0/);
    assert.equal(result.restart.mode, "restart");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a sha256 mismatch stops before installing", async () => {
  const root = home({ profiles: { desktop: { dependencies: { "dsh-unregulated": "1.0.0" } } } });
  let ran = 0;
  try {
    const result = await installUpdate({
      tgz: TGZ,
      sha256: "deadbeef",
      profileDir: join(root, "profiles", "desktop"),
      fetchImpl: okFetch("payload"),
      run: async () => {
        ran += 1;
        return { code: 0, stdout: "", stderr: "" };
      },
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /sha256/);
    assert.equal(ran, 0, "校验不过不跑包管理器");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a matching sha256 is accepted", async () => {
  const root = home({ profiles: { desktop: { dependencies: { "dsh-unregulated": "1.0.0" } } } });
  const body = "payload-bytes";
  try {
    const digest = createHash("sha256").update(Buffer.from(body)).digest("hex");
    const result = await installUpdate({
      tgz: TGZ,
      sha256: digest,
      profileDir: join(root, "profiles", "desktop"),
      fetchImpl: okFetch(body),
      run: async () => ({ code: 0, stdout: "", stderr: "" }),
    });
    assert.equal(result.ok, true);
    assert.ok(result.log.includes("sha256 校验通过"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a failed install reports the package manager output", async () => {
  const root = home({ profiles: { desktop: { dependencies: { "dsh-unregulated": "1.0.0" } } } });
  try {
    const result = await installUpdate({
      tgz: TGZ,
      profileDir: join(root, "profiles", "desktop"),
      fetchImpl: okFetch(),
      run: async () => ({ code: 1, stdout: "", stderr: "ERR_PNPM_FETCH_404" }),
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /ERR_PNPM_FETCH_404/);
    assert.match(installText(result), /更新失败/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the tarball lands in a stable cache so the dependency keeps resolving", async () => {
  const root = home({ profiles: { desktop: { dependencies: { "dsh-unregulated": "1.0.0" } } } });
  let installedFrom = "";
  try {
    const result = await installUpdate({
      tgz: TGZ,
      home: root,
      fetchImpl: okFetch(),
      run: async (command, args, options) => {
        installedFrom = args.find((value) => String(value).endsWith(".tgz")) || args[args.length - 1];
        return { code: 0, stdout: "", stderr: "" };
      },
    });
    assert.equal(result.ok, true);
    assert.match(installedFrom, /[/\\]dsh-unregulated[/\\]cache[/\\]dsh-unregulated-1\.3\.0\.tgz$/, "从稳定缓存目录安装");
    assert.ok(existsSync(installedFrom), "缓存里的包必须留在磁盘上");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("pruning keeps only the newest cached tarball", async () => {
  const root = home({ profiles: { desktop: { dependencies: { "dsh-unregulated": "1.0.0" } } } });
  const cache = join(root, "dsh-unregulated", "cache");
  try {
    mkdirSync(cache, { recursive: true });
    writeFileSync(join(cache, "dsh-unregulated-1.2.0.tgz"), "old", "utf8");
    await installUpdate({
      tgz: TGZ,
      home: root,
      fetchImpl: okFetch(),
      run: async () => ({ code: 0, stdout: "", stderr: "" }),
    });
    const left = readdirSync(cache);
    assert.deepEqual(left, ["dsh-unregulated-1.3.0.tgz"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
