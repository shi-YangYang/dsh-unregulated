import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SOURCE = readFileSync(new URL("../client.js", import.meta.url), "utf8");
const STATE_URL = "/dsh-unregulated/state";
const ACTIVATE_URL = "/dsh-unregulated/activate";

function noop() {}

function reactStub() {
  return {
    createElement: () => null,
    useState: () => [null, noop],
    useEffect: noop,
    useCallback: (fn) => fn,
    useRef: (value) => ({ current: value }),
  };
}

/** Evaluate client.js with the browser globals it reads passed in as parameters. */
function loadClient(stubs = {}) {
  let registration = null;
  const windowStub = {
    __ModuleLoader__: {
      load(entry) {
        registration = entry;
      },
    },
  };
  new Function("window", "fetch", "setInterval", "clearInterval", SOURCE)(
    windowStub,
    stubs.fetch || (async () => ({ ok: false, json: async () => ({}) })),
    stubs.setInterval || (() => 0),
    stubs.clearInterval || noop,
  );
  assert.ok(registration, "client.js registers a lazy factory");
  return registration;
}

function loadPlugin() {
  const registration = loadClient();
  const React = reactStub();
  return {
    registration,
    plugin: registration.factory((name) => {
      if (name === "react") return React;
      throw new Error(`unexpected require("${name}")`);
    }),
  };
}

const textOf = (node) => {
  if (node === null || node === undefined || node === false) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  return (node.children || []).map(textOf).join("");
};

function findByClass(node, className) {
  if (!node || typeof node !== "object") return null;
  if (String(node.props?.className || "") === className) return node;
  for (const child of node.children || []) {
    const hit = findByClass(child, className);
    if (hit) return hit;
  }
  return null;
}

function findByType(node, type) {
  if (!node || typeof node !== "object") return null;
  if (node.type === type) return node;
  for (const child of node.children || []) {
    const hit = findByType(child, type);
    if (hit) return hit;
  }
  return null;
}

const settle = async (rounds = 3) => {
  for (let index = 0; index < rounds; index += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

/**
 * Mount the button with a stateful React stand-in: hooks keep their slot order,
 * state updates land in the slots, and a render reads them back.
 */
function setup(options = {}) {
  const effects = [];
  const slots = [];
  let cursor = 0;
  let component = null;
  let zh = null;
  let en = null;
  let mounted = false;

  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const index = cursor;
      cursor += 1;
      if (!(index in slots)) slots[index] = initial;
      return [
        slots[index],
        (next) => {
          slots[index] = typeof next === "function" ? next(slots[index]) : next;
        },
      ];
    },
    useRef(initial) {
      const index = cursor;
      cursor += 1;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useCallback(fn) {
      cursor += 1;
      return fn;
    },
    useEffect(fn) {
      const index = cursor;
      cursor += 1;
      if (!mounted) effects[index] = fn;
    },
  };

  const interpolate = (text, vars) =>
    String(text).replace(/\{(\w+)\}/g, (match, key) => (vars && key in vars ? String(vars[key]) : match));
  const t = (key, vars) => {
    const dictionary = options.lang === "en" ? en : zh;
    assert.ok(dictionary && key in dictionary, `the dictionary carries ${key}`);
    return interpolate(dictionary[key], vars);
  };

  const plugin = loadClient({ ...options }).factory((name) => {
    if (name === "react") return React;
    throw new Error(`unexpected require("${name}")`);
  });
  plugin.apply({
    effect(factory) {
      return factory();
    },
    locale: {
      register(namespace, dictionaries) {
        assert.equal(namespace, "settings.dsh-unregulated");
        zh = dictionaries.zh;
        en = dictionaries.en;
        return noop;
      },
      bind: () => t,
    },
    slots: {
      inject(_key, callback) {
        return callback();
      },
      register(_options, registered) {
        component = registered;
        return noop;
      },
    },
  });

  const render = () => {
    cursor = 0;
    const tree = component({ t });
    if (!mounted) {
      mounted = true;
      for (const effect of effects) if (effect) effect();
    }
    return tree;
  };

  return {
    plugin,
    render,
    dict: () => zh,
    other: () => en,
    status: (tree) => textOf(findByClass(tree, "status")),
    statusNode: (tree) => findByClass(tree, "status"),
    tone: (tree) => findByClass(tree, "status")?.props["data-tone"],
    button: (tree) => findByType(tree, "button"),
    css: (tree) => textOf(findByType(tree, "style")),
  };
}

/** A harness whose `GET /state` answers `view` and whose activate answers `result`. */
function viewHarness(view, result = { ok: true }, extra = {}) {
  const calls = [];
  const harness = setup({
    fetch: async (url) => {
      calls.push(url);
      if (url === STATE_URL) return { ok: true, json: async () => view };
      return { ok: true, json: async () => result };
    },
    ...extra,
  });
  return { harness, calls };
}

test("the client module registers under the package name", () => {
  const { registration } = loadPlugin();
  assert.equal(registration.id, "dsh-unregulated");
  assert.equal(typeof registration.factory, "function");
});

test("the client plugin waits for slots and locale", () => {
  const { plugin } = loadPlugin();
  assert.equal(plugin.name, "dsh-unregulated");
  assert.deepEqual(plugin.inject, ["slots", "locale"]);
  assert.equal(typeof plugin.apply, "function");
});

test("apply registers the dictionary and one button in the composer row", () => {
  const { plugin } = loadPlugin();
  const labels = [];
  const registered = [];
  const ctx = {
    effect(factory, label) {
      labels.push(label);
      return factory();
    },
    locale: {
      register(namespace, dictionaries) {
        assert.equal(namespace, "settings.dsh-unregulated");
        assert.ok(dictionaries.zh.action.startsWith("一键破甲"));
        assert.equal(typeof dictionaries.en.action, "string");
        return () => {};
      },
      bind: (namespace) => (key) => `${namespace}:${key}`,
    },
    slots: {
      inject(key, callback) {
        assert.equal(key, "conversation.input.right");
        return callback();
      },
      register(options, component) {
        registered.push({ options, component });
        return () => {};
      },
    },
  };
  plugin.apply(ctx);
  assert.equal(registered.length, 1);
  const [{ options, component }] = registered;
  assert.equal(options.name, "conversation.input.right");
  assert.equal(options.id, "dsh-unregulated-button");
  assert.equal(options.order, 30);
  assert.equal(typeof component, "function");
  const props = options.inject("session-1");
  assert.equal(props.sessionId, "session-1");
  assert.equal(props.t("action"), "settings.dsh-unregulated:action");
  assert.ok(labels.includes("dsh-unregulated: dictionaries"));
});

test("both dictionaries carry the same keys, including every Host message", () => {
  const { plugin } = loadPlugin();
  let zh = null;
  let en = null;
  plugin.apply({
    effect: (factory) => factory(),
    locale: {
      register: (_namespace, dictionaries) => {
        zh = dictionaries.zh;
        en = dictionaries.en;
        return noop;
      },
      bind: () => noop,
    },
    slots: { inject: (_key, callback) => callback(), register: () => noop },
  });
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const key of ["engine-missing", "missing-ai-base", "state-failed", "pending-restart", "ready", "inactive", "busy", "manual", "partial", "queuedPartial", "manualPartial"]) {
    assert.equal(typeof zh[key], "string", `zh.${key} exists`);
    assert.equal(typeof en[key], "string", `en.${key} exists`);
  }
  for (const step of ["engine", "locate", "patches", "shims", "prompt", "swap", "report"]) {
    assert.equal(typeof zh[`step-${step}`], "string", `zh.step-${step} exists`);
    assert.equal(typeof en[`step-${step}`], "string", `en.step-${step} exists`);
  }
  for (const key of ["running", "restarting", "restartingAction"]) {
    assert.equal(typeof zh[key], "string", `zh.${key} exists`);
  }
});

test("the status line follows the message the Host reports", async () => {
  const cases = [
    ["engine-missing", "引擎不可用"],
    ["missing-ai-base", "未找到宿主"],
    ["state-failed", "读取状态失败"],
    ["pending-restart", "待重启"],
    ["inactive", "未生效 0/60"],
    ["ready", "已生效 60/60"],
  ];
  for (const [message, expected] of cases) {
    const { harness } = viewHarness({ message, effective: message === "ready" ? 60 : 0, total: 60 });
    harness.render();
    await settle();
    assert.equal(harness.status(harness.render()), expected, `message ${message}`);
  }
});

test("a state that cannot be read is not shown as an empty count", async () => {
  const { harness } = viewHarness({ message: "state-failed", effective: 0, total: 0 });
  harness.render();
  await settle();
  const tree = harness.render();
  assert.equal(harness.status(tree), "读取状态失败");
  assert.notEqual(harness.status(tree), "未生效 0/0");
});

test("the tone follows the state", async () => {
  const ready = viewHarness({ message: "ready", effective: 60, total: 60 });
  ready.harness.render();
  await settle();
  assert.equal(ready.harness.tone(ready.harness.render()), "success");

  const pending = viewHarness({ message: "pending-restart", effective: 0, total: 60 });
  pending.harness.render();
  await settle();
  assert.equal(pending.harness.tone(pending.harness.render()), "warn");

  const unavailable = viewHarness({ message: "state-failed" });
  unavailable.harness.render();
  await settle();
  assert.equal(unavailable.harness.tone(unavailable.harness.render()), "");
});

test("a rejected second run reads as busy, not as a failure", async () => {
  const { harness } = viewHarness({ message: "inactive", effective: 0, total: 60 }, { ok: false, busy: true, steps: [] });
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.equal(harness.status(tree), "正在执行");
  assert.equal(harness.tone(tree), "warn");
  assert.notEqual(harness.status(tree), "执行失败");
});

test("a partial run over a queued swap names the misses and keeps restarting", async () => {
  const { harness } = viewHarness(
    { message: "pending-restart", effective: 0, total: 60 },
    { ok: true, partial: true, failed: 2, steps: [], restart: { mode: "queued" } },
  );
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.equal(harness.status(tree), "正在重启，2 条锚点未命中；重启后生效");
  assert.equal(harness.tone(tree), "warn");
  assert.equal(harness.button(tree).props.disabled, true);
  assert.equal(textOf(harness.button(tree)), "重启中…");
});

test("a partial run that needs a manual restart still reports the misses", async () => {
  const { harness } = viewHarness(
    { message: "inactive", effective: 0, total: 60 },
    { ok: true, partial: true, failed: 3, steps: [], restart: { mode: "manual" } },
  );
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.match(harness.status(tree), /3 条锚点未命中/);
  assert.match(harness.status(tree), /重启 DSH 后生效/);
  assert.equal(harness.tone(tree), "warn");
  assert.equal(harness.button(tree).props.disabled, false);
});

test("a partial run without a restart mode keeps the plain partial text", async () => {
  const { harness } = viewHarness(
    { message: "inactive", effective: 0, total: 60 },
    { ok: true, partial: true, failed: 1, steps: [] },
  );
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.equal(harness.status(tree), "完成，1 条锚点未命中");
  assert.equal(harness.button(tree).props.disabled, false);
});

test("an answered failure shows the first failing step in the error tone", async () => {
  const { harness } = viewHarness(
    { message: "inactive", effective: 0, total: 60 },
    { ok: false, steps: [{ id: "engine", status: "failed", detail: "引擎缺失" }] },
  );
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.equal(harness.status(tree), "引擎缺失");
  assert.equal(harness.tone(tree), "error");
});

test("a response that never lands reads as a restart, not as a failure", async () => {
  const harness = setup({
    fetch: async (url) => {
      if (url === STATE_URL) return { ok: true, json: async () => ({ message: "inactive", effective: 0, total: 60 }) };
      throw new TypeError("Failed to fetch");
    },
  });
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.equal(harness.status(tree), "正在重启，DSH 重新打开后生效");
  assert.equal(harness.tone(tree), "warn");
  assert.equal(harness.button(tree).props.disabled, true);
  assert.equal(textOf(harness.button(tree)), "重启中…");
});

test("a queued swap ends in the restarting state instead of a stale count", async () => {
  let stateCalls = 0;
  let activateCalls = 0;
  const harness = setup({
    fetch: async (url) => {
      if (url === STATE_URL) {
        stateCalls += 1;
        if (stateCalls > 1) throw new TypeError("Host is closing");
        return { ok: true, json: async () => ({ message: "inactive", effective: 0, total: 60 }) };
      }
      activateCalls += 1;
      return { ok: true, json: async () => ({ ok: true, partial: false, failed: 0, steps: [], restart: { mode: "queued" } }) };
    },
  });
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.equal(harness.status(tree), "正在重启，DSH 重新打开后生效");
  assert.notEqual(harness.status(tree), "未生效 0/60");
  assert.equal(harness.tone(tree), "warn");
  assert.equal(stateCalls, 1, "a queued swap does not wait for a reload");
  const button = harness.button(tree);
  assert.equal(button.props.disabled, true);
  button.props.onClick();
  await settle();
  assert.equal(activateCalls, 1, "a restarting button cannot start another run");
});

test("a manual restart keeps its notice when the state cannot be reloaded", async () => {
  let stateCalls = 0;
  const harness = setup({
    fetch: async (url) => {
      if (url === STATE_URL) {
        stateCalls += 1;
        if (stateCalls > 1) throw new TypeError("Host is closing");
        return { ok: true, json: async () => ({ message: "inactive", effective: 0, total: 60 }) };
      }
      return { ok: true, json: async () => ({ ok: true, partial: false, failed: 0, steps: [], restart: { mode: "manual" } }) };
    },
  });
  harness.render();
  await settle();
  await harness.button(harness.render()).props.onClick();
  const tree = harness.render();
  assert.equal(harness.status(tree), "完成，重启 DSH 后生效");
  assert.equal(harness.tone(tree), "warn");
  assert.equal(harness.button(tree).props.disabled, false);
  assert.equal(stateCalls, 2, "a manual restart still refreshes the state once");
});

test("a run in flight shows the step name the Host publishes", async () => {
  const harness = setup({
    fetch: async (url) => {
      if (url === STATE_URL) {
        return {
          ok: true,
          json: async () => ({ message: "inactive", effective: 0, total: 60, progress: { id: "patches", label: "应用补丁" } }),
        };
      }
      return new Promise(() => {});
    },
  });
  harness.render();
  await settle();
  harness.button(harness.render()).props.onClick();
  await settle();
  const tree = harness.render();
  assert.equal(harness.status(tree), "应用补丁");
  assert.equal(harness.button(tree).props.disabled, true);
  assert.equal(harness.button(tree).props.title.includes("应用补丁"), true);
});

test("a run without a published step falls back to the plain running text", async () => {
  const harness = setup({
    fetch: async (url) => {
      if (url === STATE_URL) return { ok: true, json: async () => ({ message: "inactive", effective: 0, total: 60 }) };
      return new Promise(() => {});
    },
  });
  harness.render();
  await settle();
  harness.button(harness.render()).props.onClick();
  await settle();
  assert.equal(harness.status(harness.render()), "破甲中…");
});

test("the running step name follows the UI language", async () => {
  const harness = setup({
    lang: "en",
    fetch: async (url) => {
      if (url === STATE_URL) {
        return {
          ok: true,
          json: async () => ({ message: "inactive", effective: 0, total: 60, progress: { id: "patches", label: "应用补丁" } }),
        };
      }
      return new Promise(() => {});
    },
  });
  harness.render();
  await settle();
  harness.button(harness.render()).props.onClick();
  await settle();
  assert.equal(harness.status(harness.render()), "Applying patches");
});

test("an unknown step id falls back to the label the Host sends", async () => {
  const harness = setup({
    fetch: async (url) => {
      if (url === STATE_URL) {
        return {
          ok: true,
          json: async () => ({ message: "inactive", effective: 0, total: 60, progress: { id: "custom", label: "自定义步" } }),
        };
      }
      return new Promise(() => {});
    },
  });
  harness.render();
  await settle();
  harness.button(harness.render()).props.onClick();
  await settle();
  assert.equal(harness.status(harness.render()), "自定义步");
});

test("the button keeps the operating hint in its title and names itself", async () => {
  const { harness } = viewHarness({ message: "ready", effective: 60, total: 60 });
  harness.render();
  await settle();
  const tree = harness.render();
  const button = harness.button(tree);
  assert.ok(button.props.title.startsWith("点击后解包宿主、写入全部补丁并换走 app.asar"));
  assert.match(button.props.title, /web 版需手动重启/);
  assert.ok(button.props.title.endsWith("\n已生效 60/60"), button.props.title);
  assert.equal(button.props["aria-label"], "一键破甲：已生效 60/60");
  const status = harness.statusNode(tree);
  assert.equal(status.props.role, "status");
  assert.equal(status.props["aria-live"], "polite");
  assert.equal(status.children[0].props.className, "dot");
});

test("status colors come from the Host tokens", () => {
  const { harness } = viewHarness({ message: "inactive", effective: 0, total: 60 });
  const css = harness.css(harness.render());
  assert.match(css, /\.status\[data-tone="success"\]\{color:var\(--dsw-alias-state-success-primary\)\}/);
  assert.match(css, /\.status\[data-tone="warn"\]\{color:var\(--dsw-alias-state-warn-primary\)\}/);
  assert.match(css, /\.dot\{width:6px;height:6px;border-radius:50%;background:currentColor/);
  assert.equal(css.includes("opacity"), false, "the disabled state uses a label token, not opacity");
  assert.match(css, /button\[disabled\]\{cursor:default;color:var\(--dsw-alias-label-tertiary\)\}/);
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(css), false, "no hard-coded colors");
});

test("the poll never stacks a second state request", async () => {
  const ticks = [];
  const pending = [];
  const harness = setup({
    setInterval: (fn) => {
      ticks.push(fn);
      return ticks.length;
    },
    fetch: (url) => (url === STATE_URL ? new Promise((resolve) => pending.push(resolve)) : new Promise(() => {})),
  });
  harness.render();
  await settle();
  assert.equal(pending.length, 1, "mount reads the state once");
  harness.button(harness.render()).props.onClick();
  await settle();
  assert.equal(ticks.length, 1);
  ticks[0]();
  ticks[0]();
  await settle();
  assert.equal(pending.length, 1, "a poll waits for the previous one to return");
  pending[0]({ ok: true, json: async () => ({ message: "inactive", effective: 0, total: 60 }) });
  await settle();
  ticks[0]();
  assert.equal(pending.length, 2, "the next poll runs once the previous one returned");
});
