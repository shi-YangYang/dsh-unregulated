import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installPreset,
  presetBackup,
  presetIsCurrent,
  presetTarget,
  presetText,
  readPresetState,
  uninstallPreset,
} from "../lib/presets.js";

const HOME = mkdtempSync(join(tmpdir(), "dsh-unregulated-preset-"));

test.after(() => rmSync(HOME, { recursive: true, force: true }));

function reset() {
  rmSync(join(HOME, ".agent-presets"), { recursive: true, force: true });
  rmSync(join(HOME, "dsh-unregulated"), { recursive: true, force: true });
}

test("the shipped preset is a two-file directory", () => {
  const state = readPresetState(HOME);
  assert.equal(state.shipped, 2, "preset.yml and agent.cordis.yml");
  assert.equal(state.installed, false);
  assert.equal(readFileSync(join(state.source, "preset.yml"), "utf8").includes("name:"), true);
  assert.match(readFileSync(join(state.source, "agent.cordis.yml"), "utf8"), /dsh-persona/);
});

test("install copies the files and a second install is a no-op", () => {
  reset();
  const first = installPreset(HOME);
  assert.equal(first.ok, true);
  assert.equal(first.action, "installed");
  assert.equal(presetIsCurrent(HOME), true);
  assert.ok(existsSync(join(presetTarget(HOME), "preset.yml")));
  assert.ok(existsSync(join(presetTarget(HOME), "agent.cordis.yml")));

  const second = installPreset(HOME);
  assert.equal(second.action, "unchanged", "an identical copy is not rewritten");
});

test("a foreign directory at the target is moved aside, then restored on uninstall", () => {
  reset();
  const target = presetTarget(HOME);
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "preset.yml"), "name: 用户自己的\n", "utf8");

  const installed = installPreset(HOME);
  assert.equal(installed.action, "installed");
  assert.equal(installed.backup, presetBackup(HOME));
  assert.equal(readFileSync(join(presetBackup(HOME), "preset.yml"), "utf8"), "name: 用户自己的\n");
  assert.match(readFileSync(join(target, "preset.yml"), "utf8"), /无限制模式/);

  const removed = uninstallPreset(HOME);
  assert.equal(removed.action, "removed");
  assert.equal(readFileSync(join(target, "preset.yml"), "utf8"), "name: 用户自己的\n", "the previous copy is back");
});

test("uninstalling what was never installed is not a failure", () => {
  reset();
  const result = uninstallPreset(HOME);
  assert.deepEqual(result, { ok: true, action: "absent", target: presetTarget(HOME), error: "" });
});

test("status text says whether a restart is needed", () => {
  reset();
  assert.match(presetText(HOME), /未安装/);
  installPreset(HOME);
  assert.match(presetText(HOME), /已安装且与包内一致/);
});
