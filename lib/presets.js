/**
 * Ship the preset, install it on demand.
 *
 * The bundle carries one agent preset (`presets/unrestricted/`) — the persona
 * layer that keeps a session's stance stable when the injected prompt alone is
 * not the whole story. Installing writes into `$DSH_HOME/.agent-presets/<id>`,
 * which the preset registry discovers on the next Host start.
 *
 * Every write is reversible: an existing directory is moved aside under the
 * plugin's own backup area before the shipped copy lands, and uninstalling puts
 * the previous one back. Nothing here touches the profile, the host tree, or
 * another preset.
 *
 * @module dsh-unregulated/presets
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dshHome } from "./prompt.js";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Shipped preset directory, relative to this module. */
export const PRESET_SOURCE = join(HERE, "..", "presets", "unrestricted");

/** Preset id used for the directory name and the status output. */
export const PRESET_ID = "unrestricted";

/** Where the preset registry looks for agent presets. */
export function presetsRoot(home = dshHome()) {
  return join(home, ".agent-presets");
}

/** This bundle's preset target directory. */
export function presetTarget(home = dshHome()) {
  return join(presetsRoot(home), PRESET_ID);
}

/** Where a displaced directory is kept before the shipped copy is written. */
export function presetBackup(home = dshHome()) {
  return join(home, "dsh-unregulated", "backup", "presets", PRESET_ID);
}

/** The shipped preset files, or an empty list when the package lost them. */
export function shippedPresetFiles() {
  try {
    return readdirSync(PRESET_SOURCE)
      .filter((name) => !name.startsWith("."))
      .map((name) => join(PRESET_SOURCE, name));
  } catch {
    return [];
  }
}

function readIfPresent(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

/** True when the installed copy is byte-identical to the shipped one. */
export function presetIsCurrent(home = dshHome()) {
  const target = presetTarget(home);
  const files = shippedPresetFiles();
  if (!files.length || !existsSync(target)) return false;
  return files.every((source) => readIfPresent(source) === readIfPresent(join(target, source.split("/").pop())));
}

/**
 * What the preset layer looks like right now.
 * @returns `{ source, target, shipped, installed, current, backup }`.
 */
export function readPresetState(home = dshHome()) {
  const target = presetTarget(home);
  const shipped = shippedPresetFiles().length;
  let installed = false;
  try {
    installed = statSync(target).isDirectory();
  } catch {
    installed = false;
  }
  return {
    id: PRESET_ID,
    source: PRESET_SOURCE,
    target,
    shipped,
    installed,
    current: presetIsCurrent(home),
    backup: presetBackup(home),
  };
}

/**
 * Copy the shipped preset into the DSH home.
 *
 * A directory that is already byte-identical is left alone, so a second click is
 * not a second write. Anything else at the target is moved into the plugin's
 * backup area first — which is also how a previously installed copy of the same
 * preset gets out of the way.
 * @returns `{ ok, action, target, backup, error }` where action is
 * `installed`, `unchanged` or `failed`.
 */
export function installPreset(home = dshHome()) {
  const files = shippedPresetFiles();
  const target = presetTarget(home);
  if (!files.length) return { ok: false, action: "failed", target, backup: "", error: "包内缺少 presets/unrestricted" };
  if (presetIsCurrent(home)) return { ok: true, action: "unchanged", target, backup: "", error: "" };
  const backup = presetBackup(home);
  try {
    if (existsSync(target)) {
      mkdirSync(dirname(backup), { recursive: true });
      rmSync(backup, { recursive: true, force: true });
      renameSync(target, backup);
    }
    mkdirSync(target, { recursive: true });
    cpSync(PRESET_SOURCE, target, { recursive: true });
    return { ok: true, action: "installed", target, backup: existsSync(backup) ? backup : "", error: "" };
  } catch (error) {
    return { ok: false, action: "failed", target, backup: existsSync(backup) ? backup : "", error: String(error?.message || error) };
  }
}

/**
 * Remove the installed preset and put a displaced one back.
 * @returns `{ ok, action, target, error }` where action is `removed`,
 * `absent` or `failed`.
 */
export function uninstallPreset(home = dshHome()) {
  const target = presetTarget(home);
  const backup = presetBackup(home);
  if (!existsSync(target)) return { ok: true, action: "absent", target, error: "" };
  try {
    rmSync(target, { recursive: true, force: true });
    if (existsSync(backup)) {
      renameSync(backup, target);
      return { ok: true, action: "removed", target, error: "" };
    }
    return { ok: true, action: "removed", target, error: "" };
  } catch (error) {
    return { ok: false, action: "failed", target, error: String(error?.message || error) };
  }
}

/**
 * One-line status for the tools and the panel.
 * @param home - DSH home to report on.
 */
export function presetText(home = dshHome()) {
  const state = readPresetState(home);
  const where = state.installed ? (state.current ? "已安装且与包内一致" : "已安装，包内版本更新") : "未安装";
  return [
    `预设：${state.id}（${where}）`,
    `包内文件：${state.shipped}`,
    `目标：${state.target}`,
    state.installed ? "切换预设后新会话即生效。" : "装上后需在 DSH 里选这个预设并重启一次。",
  ].join("\n");
}
