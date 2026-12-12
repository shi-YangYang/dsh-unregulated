/**
 * Browser half of dsh-unregulated: one tag pill floating in the bottom-right
 * corner of the viewport. The click is still the one-click unregulated run, and
 * the pill's own text carries the state, so there is no second status node.
 * Loaded as a client module; React comes from the Host module table.
 */
window.__ModuleLoader__.load({
  id: "dsh-unregulated",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;

    const NS = "settings.dsh-unregulated";
    const SLOT = "shell.overlay";
    const STATE_URL = "/dsh-unregulated/state";
    const ACTIVATE_URL = "/dsh-unregulated/activate";
    const POLL_MS = 1200;

    // Every visible string is keyed by the messages the Host reports, so the
    // pill, the routes and the tools cannot drift apart.
    const zh = {
      action: "一键破甲",
      hint: "点击后解包宿主、写入全部补丁并换走 app.asar。桌面版会自动重启，当前会话结束；web 版需手动重启。",
      running: "破甲中",
      restarting: "重启中",
      "engine-missing": "引擎不可用",
      "missing-ai-base": "未找到宿主",
      "state-failed": "状态读取失败",
      "pending-restart": "待重启",
      ready: "已生效",
      busy: "正在执行",
      manual: "完成，重启 DSH 后生效",
      partial: "完成，{failed} 条锚点未命中",
      queuedPartial: "正在重启，{failed} 条锚点未命中；重启后生效",
      manualPartial: "完成，{failed} 条锚点未命中；重启 DSH 后生效",
      failed: "执行失败",
      "step-engine": "解析引擎",
      "step-locate": "定位宿主",
      "step-patches": "应用补丁",
      "step-shims": "写入命令包装",
      "step-prompt": "注入提示词",
      "step-swap": "换包重启",
      "step-report": "汇总状态",
    };

    const en = {
      action: "Unregulate",
      hint: "Click to unpack the Host, write every patch and swap app.asar. The desktop app restarts by itself and ends this session; the web host needs a manual restart.",
      running: "Applying",
      restarting: "Restarting",
      "engine-missing": "Engine unavailable",
      "missing-ai-base": "Host not found",
      "state-failed": "State unavailable",
      "pending-restart": "Restart pending",
      ready: "Active",
      busy: "Already running",
      manual: "Done; restart DSH to apply",
      partial: "Done; {failed} patches missed their anchors",
      queuedPartial: "Restarting; {failed} patches missed their anchors, effective after the restart",
      manualPartial: "Done; {failed} patches missed their anchors — restart DSH to apply",
      failed: "Activation failed",
      "step-engine": "Resolving engine",
      "step-locate": "Locating Host",
      "step-patches": "Applying patches",
      "step-shims": "Writing shims",
      "step-prompt": "Injecting prompt",
      "step-swap": "Swapping archive",
      "step-report": "Summarising",
    };

    // One floating capsule. Tokens only: the shadow carries the one literal
    // fallback because an older shell may not define the elevation token.
    const CSS = [
      ".dsh-unregulated-tag{position:fixed;right:24px;bottom:24px;z-index:30;display:inline-flex;align-items:center;gap:6px;max-width:min(70vw,320px);font-family:inherit;font-size:var(--dsw-font-xxs-12);line-height:1.3;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:999px;box-shadow:var(--dsw-elevation-panel,0 2px 8px rgba(0,0,0,.12));padding:6px 12px;cursor:pointer}",
      ".dsh-unregulated-tag:hover{background:var(--dsw-alias-interactive-bg-hover)}",
      ".dsh-unregulated-tag:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}",
      ".dsh-unregulated-tag[disabled]{cursor:default;color:var(--dsw-alias-label-tertiary)}",
      ".dsh-unregulated-tag .tag-dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:0 0 auto}",
      ".dsh-unregulated-tag .tag-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      '.dsh-unregulated-tag[data-tone="success"]{color:var(--dsw-alias-state-success-primary)}',
      '.dsh-unregulated-tag[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary)}',
      '.dsh-unregulated-tag[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}',
    ].join("");

    /** First line of the failing step, which is what a user can act on. */
    function failureLine(result) {
      const failed = (result?.steps || []).find((step) => step.status === "failed");
      return String(failed?.detail || result?.error || "").split("\n")[0];
    }

    const STEPS = ["engine", "locate", "patches", "shims", "prompt", "swap", "report"];

    /** The step name in the UI language; the Host label is only the fallback. */
    function stepText(progress, t) {
      return !progress ? "" : STEPS.includes(progress.id) ? t(`step-${progress.id}`) : String(progress.label || "");
    }

    /**
     * One line of text for the capsule: a click outcome outranks the phase,
     * which outranks the state the Host reports. The count is `written/total`,
     * where total is applied + pending — the same denominator the routes use.
     */
    function tagText(view, phase, outcome, t) {
      if (outcome?.error) return outcome.error;
      if (outcome?.notice) return t(outcome.notice.key, outcome.notice.vars);
      if (phase === "restarting") return t("restarting");
      if (phase === "running") {
        const step = stepText(view?.progress, t);
        return step ? `${t("running")} · ${step}` : t("running");
      }
      const count = `${Number(view?.applied ?? view?.effective ?? 0)}/${Number(view?.total ?? 0)}`;
      const message = String(view?.message || "");
      if (message === "ready" || message === "pending-restart") return `${t(message)} · ${count}`;
      if (message === "engine-missing" || message === "missing-ai-base" || message === "state-failed") return t(message);
      // The archive is still on disk: the click is what swaps it, so the action
      // name stays on the pill instead of a state word.
      if (message === "inactive" && view?.needsSwap) return `${t("action")} · ${count}`;
      // No state yet, or an inactive host: the action itself is the label.
      return view ? `${t("action")} · ${count}` : t("action");
    }

    /** Color tone of that line: `success` | `warn` | `error` | `""`. */
    function toneFor(view, phase, outcome) {
      if (outcome?.error) return "error";
      if (phase === "restarting" || outcome?.notice) return "warn";
      if (phase === "running" || !view?.message) return "";
      if (view.message === "ready") return "success";
      if (view.message === "pending-restart") return "warn";
      return "";
    }

    function UnregulatedTag(props) {
      const t = props.t;
      const [view, setView] = useState(null);
      const [phase, setPhase] = useState("idle");
      const [outcome, setOutcome] = useState(null);
      const alive = useRef(true);
      const timer = useRef(null);
      const inFlight = useRef(false);

      const stopPolling = useCallback(() => {
        if (timer.current !== null) {
          clearInterval(timer.current);
          timer.current = null;
        }
      }, []);

      const load = useCallback(async () => {
        // One state request at a time: a slow poll must not stack up behind it.
        if (inFlight.current) return null;
        inFlight.current = true;
        // A Host that stops answering must not hold the slot forever.
        const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(8000) : undefined;
        try {
          const response = await fetch(STATE_URL, { headers: { accept: "application/json" }, signal });
          if (!response.ok) return null;
          const payload = await response.json();
          if (alive.current) setView(payload);
          return payload;
        } catch {
          // The Host is stopping for the swap; the poll is best effort.
          return null;
        } finally {
          inFlight.current = false;
        }
      }, []);

      useEffect(() => {
        alive.current = true;
        load();
        return () => {
          alive.current = false;
          stopPolling();
        };
      }, [load, stopPolling]);

      const start = async () => {
        if (phase !== "idle") return;
        setPhase("running");
        setOutcome(null);
        timer.current = setInterval(load, POLL_MS);
        let next = "idle";
        try {
          const response = await fetch(ACTIVATE_URL, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          });
          const result = (await response.json()) || {};
          if (result.ok === false) {
            setOutcome(result.busy ? { notice: { key: "busy" } } : { error: failureLine(result) || t("failed") });
          } else {
            const failed = Number(result.failed || 0);
            const mode = result.restart?.mode;
            if (result.partial) {
              setOutcome({ notice: { key: mode === "manual" ? "manualPartial" : mode === "queued" ? "queuedPartial" : "partial", vars: { failed } } });
              if (mode === "queued") next = "restarting";
            } else if (mode === "queued") next = "restarting";
            else if (mode === "manual") setOutcome({ notice: { key: "manual" } });
          }
        } catch {
          // A queued swap ends the Host mid-response: success, not a failure.
          next = "restarting";
        }
        stopPolling();
        if (!alive.current) return;
        setPhase(next);
        if (next === "idle") await load();
      };

      const text = tagText(view, phase, outcome, t);
      const tone = toneFor(view, phase, outcome);
      const busy = phase !== "idle";
      // The whole component is one <button>: the dot and the text live inside it,
      // and the live region sits on the text container (one announcement point).
      return h(
        "button",
        {
          type: "button",
          className: "dsh-unregulated-tag",
          "data-tone": tone,
          disabled: busy,
          title: text ? `${t("hint")}\n${text}` : t("hint"),
          "aria-label": text ? `${t("action")}：${text}` : t("action"),
          onClick: start,
        },
        h("style", { key: "css" }, CSS),
        h("span", { key: "dot", className: "tag-dot", "aria-hidden": "true" }),
        h("span", { key: "text", className: "tag-text", role: "status", "aria-live": "polite" }, text),
      );
    }

    return {
      name: "dsh-unregulated",
      inject: ["slots", "locale"],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-unregulated: dictionaries");
        // Frame-wide overlay: the pill floats over every panel, not inside the
        // composer, so it stays put when the panel switches.
        ctx.slots.inject(SLOT, () =>
          ctx.slots.register(
            {
              name: SLOT,
              id: "dsh-unregulated-tag",
              order: 50,
              inject: () => ({ t: ctx.locale.bind(NS) }),
            },
            UnregulatedTag,
          ),
        );
      },
    };
  },
});
