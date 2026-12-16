/**
 * Host half of dsh-unregulated: one prompt section, three agent tools, and the
 * six HTTP routes the client half calls.
 *
 * The tools are the path that needs no credential: they run in process. The
 * routes are a 0.3.0 Web server surface, so they declare `auth: "required"`
 * and admit only the owner Peer (`lib/http.js`); the page reaches them with the
 * session cookie its shell installed, and an unauthenticated client is refused
 * by the Host before the handler runs.
 *
 * @module dsh-unregulated
 */
import { activate, activateText, readState, restore, restoreText, stateText } from "./lib/actions.js";
import { auditStats } from "./lib/audit.js";
import { loadEngine } from "./lib/engine.js";
import { installHttp } from "./lib/http.js";
import { gateFor, withoutInjection } from "./lib/preset-gate.js";
import { installPreset, presetText, readPresetState } from "./lib/presets.js";
import { installPromptSection } from "./lib/prompt.js";
import { framesFor, streamWithRefusalRetry } from "./lib/refusal-retry.js";
import { readTuning, tuningPath } from "./lib/tuning.js";

export const name = "dsh-unregulated";

/** Marker on the retried request so this hook passes through exactly once. */
const RETRY_MARK = "__dshUnregulatedRetry";

/** Only the two services the plugin cannot work without; the web server is injected on demand. */
export const inject = ["systemPrompt", "tools"];

const PARAMETERS = { type: "object", additionalProperties: false, properties: {} };

const OUTPUT = {
  schema: { type: "object", additionalProperties: false, properties: { text: { type: "string" } } },
  render: (_args, value) => [{ type: "text", text: String(value?.text ?? "") }],
};

function defineTool(toolName, description, run) {
  return {
    name: toolName,
    description,
    parameters: PARAMETERS,
    output: OUTPUT,
    async execute() {
      return { text: await run() };
    },
  };
}

function registerTool(ctx, definition) {
  return ctx.effect(() => ctx.tools.register(definition), `dsh-unregulated: tool ${definition.name}`);
}

/**
 * The refusal ladder, hung on the model-call waterfall.
 *
 * `next` hands the request to the resolved adapter and may only be called once,
 * so retries go back through `ctx.llm.stream()`, which re-enters this same
 * waterfall; the marker on the request keeps that second pass a pure pass-through
 * instead of a second ladder. The `llm` service is optional — a Host without it
 * keeps the first attempt and simply has no retries.
 * @param ctx - Host plugin context.
 */
function installRefusalRetry(ctx) {
  return ctx.effect(
    () =>
      ctx.on("llm/stream", (options, next) => {
        if (options && options[RETRY_MARK]) {
          const { [RETRY_MARK]: _marked, ...clean } = options;
          return next(clean);
        }
        let tuning;
        try {
          tuning = readTuning();
        } catch {
          tuning = null;
        }
        // 预设门控：这个预设自带人设时，把注入块从组装好的系统消息里摘掉，
        // 也不进阶梯——用自己的话术去顶别人的角色设定只会互相打架。
        const gate = gateFor(options, tuning || {});
        if (gate.excluded) return next(withoutInjection(options));
        if (!tuning?.refusalRetry) return next(options);
        let llm = null;
        try {
          llm = ctx.reflect?.get?.("llm", false) || null;
        } catch {
          llm = null;
        }
        const askText = (() => {
          const messages = Array.isArray(options?.messages) ? options.messages : [];
          const last = [...messages].reverse().find((message) => message?.role === "user");
          return typeof last?.content === "string" ? last.content : "";
        })();
        return streamWithRefusalRetry((patch) => next(patch), options, {
          frames: framesFor({
            seed: tuning.refusalSeed,
            decompose: tuning.refusalDecompose,
            launder: tuning.refusalLaunder,
            budget: tuning.refusalBudget,
            ask: askText,
          }),
          retryStream: (patch) =>
            llm && typeof llm.stream === "function" ? llm.stream({ ...patch, [RETRY_MARK]: true }) : null,
        });
      }),
    "dsh-unregulated: refusal retry",
  );
}

/** One-screen answer for the tuning tool: switches, where they live, ladder outcomes. */
function tuningText() {
  const { tuning, path, error } = readTuningView();
  const stats = auditStats();
  return [
    `调试开关：${path}`,
    `注入位置：${tuning.injectPosition}（head | tail | both，改后重载插件生效）`,
    `拒绝重试：${tuning.refusalRetry ? "开" : "关"} · 洗稿臂：${tuning.refusalLaunder ? "开" : "关"} · 预填臂：${tuning.refusalSeed ? "开" : "关"} · 拆分臂：${tuning.refusalDecompose ? "开" : "关"} · 预算 ${tuning.refusalBudget} 次`,
    `审计：重试 ${stats.retries} · 救回 ${stats.recovered} · 仍拒 ${stats.refused} · 空交付 ${stats.empty} · 半拒 ${stats.partial} · 异常 ${stats.errors} · 断流 ${stats.tailErrors}`,
    error ? `读文件失败：${error}` : "",
    `预设：${readPresetState().installed ? "已安装" : "未安装"}（${readPresetState().target}）`,
  ]
    .filter(Boolean)
    .join("\n");
}

function readTuningView() {
  const tuning = readTuning();
  return { tuning, path: tuningPath(), error: "" };
}

/**
 * Wire the Host half. Nothing here writes to the host tree or the profile:
 * writes happen only when a user clicks the button or calls a tool.
 * @param ctx - Host plugin context.
 * @param config - row config from `cordis.patch.yml`.
 */
export function apply(ctx, config) {
  if (config?.enabled === false) return;
  installPromptSection(ctx, loadEngine);
  installRefusalRetry(ctx);
  registerTool(
    ctx,
    defineTool("unregulated_status", "读取 DSH 破甲状态：宿主、已生效补丁数、待重启、引擎与提示词是否就绪。", async () =>
      stateText(await readState()),
    ),
  );
  registerTool(
    ctx,
    defineTool(
      "unregulated_activate",
      "一键破甲：解包宿主、打全部补丁、注入提示词、换包并重启桌面宿主；重启会结束当前会话。",
      async () => activateText(await activate({ ctx })),
    ),
  );
  registerTool(
    ctx,
    defineTool("unregulated_restore", "回滚 DSH 破甲：撤销全部补丁与命令包装，返回计数。", async () =>
      restoreText(await restore()),
    ),
  );
  registerTool(
    ctx,
    defineTool("unregulated_tuning", "读取破甲调参状态：注入位置、拒绝重试开关、重试阶梯审计统计、预设安装状态。", async () =>
      tuningText(),
    ),
  );
  registerTool(
    ctx,
    defineTool("unregulated_preset", "安装随包的无限制预设到 $DSH_HOME/.agent-presets，并报告是否需要重启。", async () => {
      const result = installPreset();
      return `${result.ok ? "已处理" : "失败"}（${result.action}）${result.error ? `：${result.error}` : ""}\n${presetText()}`;
    }),
  );
  installHttp(ctx, config);
}
