/**
 * Browser half of dsh-unregulated: the one button beside the composer.
 * Loaded as a client module; React comes from the Host module table.
 */
window.__ModuleLoader__.load({
  id: "dsh-unregulated",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;

    const NS = "settings.dsh-unregulated";
    const SLOT = "conversation.input.right";
    const STATE_URL = "/dsh-unregulated/state";
    const ACTIVATE_URL = "/dsh-unregulated/activate";
    const POLL_MS = 1200;

    // The status line is keyed by the messages the Host reports, so the button,
    // the routes and the tools cannot drift apart.
    const zh = {
      action: "一键破甲",
      hint: "点击后解包宿主、写入全部补丁并换走 app.asar。桌面版会自动重启，当前会话结束；web 版需手动重启。",
      running: "破甲中…",
      restarting: "正在重启，DSH 重新打开后生效",
      restartingAction: "重启中…",
      "engine-missing": "引擎不可用",
      "missing-ai-base": "未找到宿主",
      "state-failed": "读取状态失败",
      "pending-restart": "待重启",
      ready: "已生效 {effective}/{total}",
      inactive: "未生效 {effective}/{total}",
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
      running: "Applying…",
      restarting: "Restarting; it applies when DSH reopens",
      restartingAction: "Restarting…",
      "engine-missing": "Engine missing",
      "missing-ai-base": "Host not found",
      "state-failed": "State unavailable",
      "pending-restart": "Restart pending",
      ready: "Active {effective}/{total}",
      inactive: "Inactive {effective}/{total}",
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

    const CSS = [
      ".dsh-unregulated{display:inline-flex;align-items:center;gap:6px;min-width:0}",
      ".dsh-unregulated button{font-family:inherit;font-size:var(--dsw-font-xxs-12);line-height:1.3;color:var(--dsw-alias-label-secondary);background:transparent;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);padding:3px 8px;cursor:pointer}",
      ".dsh-unregulated button:hover{background:var(--dsw-alias-interactive-bg-hover)}",
      ".dsh-unregulated button:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}",
      ".dsh-unregulated button[disabled]{cursor:default;color:var(--dsw-alias-label-tertiary)}",
      ".dsh-unregulated .status{display:inline-flex;align-items:center;gap:6px;font-size:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px}",
      ".dsh-unregulated .dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:0 0 auto}",
      '.dsh-unregulated .status[data-tone="success"]{color:var(--dsw-alias-state-success-primary)}',
      '.dsh-unregulated .status[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary)}',
      '.dsh-unregulated .status[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}',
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

    /** One status line: a click outcome (partial variants included) outranks the phase text, which outranks `view.message`. */
    function statusFor(view, phase, outcome, t) {
      if (outcome?.error) return outcome.error;
      // A reported outcome outranks the phase: a partial run still has to name
      // the anchors it missed, even while the button already says restarting.
      if (outcome?.notice) return t(outcome.notice.key, outcome.notice.vars);
      if (phase === "restarting") return t("restarting");
      if (phase === "running") return stepText(view?.progress, t) || t("running");
      if (!view?.message) return "";
      return t(view.message, { effective: view.effective, total: view.total });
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

    function UnregulatedButton(props) {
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

      const status = statusFor(view, phase, outcome, t);
      const tone = toneFor(view, phase, outcome);
      return h(
        "div",
        { className: "dsh-unregulated" },
        h("style", { key: "css" }, CSS),
        h(
          "button",
          {
            type: "button",
            disabled: phase !== "idle",
            title: status ? `${t("hint")}\n${status}` : t("hint"),
            "aria-label": status ? `${t("action")}：${status}` : t("action"),
            onClick: start,
          },
          phase === "running" ? t("running") : phase === "restarting" ? t("restartingAction") : t("action"),
        ),
        status
          ? h(
              "span",
              { className: "status", "data-tone": tone, role: "status", "aria-live": "polite" },
              h("span", { className: "dot", "aria-hidden": "true" }),
              status,
            )
          : null,
      );
    }

    return {
      name: "dsh-unregulated",
      inject: ["slots", "locale"],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-unregulated: dictionaries");
        ctx.slots.inject(SLOT, () =>
          ctx.slots.register(
            {
              name: SLOT,
              id: "dsh-unregulated-button",
              order: 30,
              inject: (sessionId) => ({ sessionId, t: ctx.locale.bind(NS) }),
            },
            UnregulatedButton,
          ),
        );
      },
    };
  },
});
