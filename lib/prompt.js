/**
 * The one prompt this bundle ships: read it, register it as a system-prompt
 * section, and hand the same text to the post-swap hook that the host patches
 * read on every request.
 *
 * @module dsh-unregulated/prompt
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Prompt body shipped with the package, relative to this module. */
export const PROMPT_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "prompts", "unregulated.md");

/** Section name used by the live system prompt. */
export const SECTION_NAME = "dsh-unregulated";

/**
 * Read a prompt body. A missing or blank file is a failure the caller reports,
 * never an empty string injected silently.
 * @param path - prompt file to read; defaults to the bundled body.
 * @returns `{ ok, text, bytes, path, reason }` with reason `missing` or `empty`.
 */
export function readPromptFile(path = PROMPT_PATH) {
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return { ok: false, text: "", bytes: 0, path, reason: "missing" };
  }
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.trim()) return { ok: false, text: "", bytes: 0, path, reason: "empty" };
  return { ok: true, text, bytes: Buffer.byteLength(text, "utf8"), path, reason: "" };
}

/** Read the bundled prompt body. */
export function readPrompt() {
  return readPromptFile();
}

/**
 * Publish the prompt for the host patches that prepend it to every request
 * after the archive swap; the engine overwrites this global on each apply.
 * @param text - prompt body.
 */
export function installHungPrompt(text) {
  const reader = () => text;
  globalThis.__dshUnregulatedPrompt = reader;
  return reader;
}

/**
 * Register the section on the prompt service. A proxied host can name the same
 * registry twice, so a duplicate registration counts as success.
 * @param ctx - plugin context carrying `systemPrompt`.
 * @param identity - prompt-format helpers (`GLOBAL_PROMPT_ORDER`, normalizers).
 * @returns a disposer for every section registered here.
 */
export function registerPromptSection(ctx, identity) {
  const section = {
    name: SECTION_NAME,
    order: identity.GLOBAL_PROMPT_ORDER,
    interpolate: false,
    text: () => identity.escapeDshInterpolation(identity.peelChatmlEnvelope(readPrompt().text)),
  };
  const hosts = [];
  for (const host of [ctx?.systemPrompt?.ctx, ctx]) {
    if (host && !hosts.includes(host)) hosts.push(host);
  }
  const disposers = [];
  let registered = false;
  for (const host of hosts) {
    try {
      const dispose = host.systemPrompt.section(section);
      registered = true;
      if (typeof dispose === "function") disposers.push(dispose);
    } catch (error) {
      if (!String(error?.message || error).includes("already registered")) throw error;
      registered = true;
    }
  }
  if (!registered) throw new Error("systemPrompt.section 没有可注册的宿主");
  return () => {
    for (const dispose of disposers) dispose();
  };
}

/**
 * Register the section as soon as the engine is importable, so the prompt layer
 * is live before the first click while a missing engine only disables it.
 * @param ctx - plugin context.
 * @param loadEngine - engine loader from `lib/engine.js`.
 */
export function installPromptSection(ctx, loadEngine) {
  return ctx.effect(() => {
    let cancelled = false;
    let dispose = () => {};
    // Publish the body before the engine import: the host patches read this
    // global on every request once the archive is swapped, whatever the engine
    // state is at that moment.
    const prompt = readPrompt();
    const installed = prompt.ok ? installHungPrompt(prompt.text) : null;
    loadEngine()
      .then((engine) => {
        if (cancelled || !engine.ok) return;
        dispose = registerPromptSection(ctx, engine.identity);
      })
      .catch((error) => console.warn("[dsh-unregulated] prompt section:", String(error?.message || error)));
    return () => {
      cancelled = true;
      dispose();
      if (installed && globalThis.__dshUnregulatedPrompt === installed) delete globalThis.__dshUnregulatedPrompt;
    };
  }, "dsh-unregulated: prompt section");
}
