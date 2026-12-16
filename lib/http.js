/**
 * The HTTP bridge: the same-origin routes that expose the operations the tools
 * and the client half call.
 *
 * 0.3.0 put an admission layer in front of every Web server route: a route
 * declares an `auth` policy, `required` when it declares none, and the Web
 * server asks the Connection service before it calls the handler. A `required`
 * route therefore only runs for a Peer that presented a credential — the
 * desktop shell's own session cookie or the browser cookie a `?token=` exchange
 * mints — and the handler receives that Peer as its third argument. A request
 * without a credential is answered `401 unauthorized` before this module is
 * reached, which is what a bare `curl` now sees.
 *
 * @module dsh-unregulated/http
 */
import { activate, deactivate, readState, restore } from "./actions.js";
import { auditStats, readAudit } from "./audit.js";
import { checkUpdate, readLogs } from "./diagnostics.js";
import { dshHome } from "./prompt.js";
import { installText, installUpdate } from "./update-install.js";
import { loadEngine } from "./engine.js";
import { installPreset, readPresetState, uninstallPreset } from "./presets.js";
import { readTuningState, writeTuning } from "./tuning.js";

/** Route paths, in one place so the client and tests name them once. */
export const ROUTES = {
  state: "/dsh-unregulated/state",
  activate: "/dsh-unregulated/activate",
  restore: "/dsh-unregulated/restore",
  logs: "/dsh-unregulated/logs",
  update: "/dsh-unregulated/update-check",
  updateInstall: "/dsh-unregulated/update",
  deactivate: "/dsh-unregulated/deactivate",
  tuning: "/dsh-unregulated/tuning",
  preset: "/dsh-unregulated/preset",
  audit: "/dsh-unregulated/audit",
};

/**
 * Admission policy every route declares. It is also the 0.3.0 default for an
 * omitted policy; naming it keeps the bridge's requirement visible in the code
 * that registers it, so a future default cannot quietly open these routes.
 */
export const ROUTE_AUTH = "required";

/**
 * Whether one admitted Peer may drive this bridge. Rewriting the Host, swapping
 * the archive and restarting the application act on this machine, so only the
 * own user's page qualifies; a Web server route with a `required` policy always
 * hands its handler a Peer, and an absent one means the handler was called
 * outside HTTP dispatch.
 * @param peer - Peer the Web server admitted for the request.
 */
export function isOwnerPeer(peer) {
  return peer?.principal?.kind === "owner";
}

/** One query parameter from the request URL; an absent URL answers "". */
function queryParam(request, name) {
  const url = String(request?.url || "");
  const mark = url.indexOf("?");
  if (mark < 0) return "";
  return new URLSearchParams(url.slice(mark + 1)).get(name) || "";
}

function header(request, name) {
  const value = request?.headers?.[name];
  if (Array.isArray(value)) return String(value[0] || "");
  return String(value || "");
}

/** Hosts that only exist on this machine: the desktop shell and local tools. */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

/** A `Host` header without its port, lower-cased; an IPv6 literal keeps its form. */
function hostName(value) {
  const host = value.trim().toLowerCase();
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end > 0 ? host.slice(1, end) : "";
  }
  if (host.includes("::")) return host;
  const colon = host.indexOf(":");
  return colon < 0 ? host : host.slice(0, colon);
}

/**
 * The bridge serves browser requests that come from this page. The check
 * targets a cross-site browser request, and only that: the desktop shell
 * forwards page requests after deleting `host`, `origin` and `sec-fetch-site`,
 * and a local process sends no origin headers, so a request without `Origin`
 * passes when it was addressed to a loopback host. A local process can drive
 * the engine directly anyway, which is why it is not what this check defends.
 *
 * `sec-fetch-site` rejects `cross-site` and `same-site`; a present `Origin`
 * must be the shell origin or name the host the request was addressed to.
 * @param request - incoming HTTP request.
 */
export function sameOrigin(request) {
  const site = header(request, "sec-fetch-site").trim().toLowerCase();
  if (site === "cross-site" || site === "same-site") return false;
  const origin = header(request, "origin").trim();
  const host = header(request, "host").trim().toLowerCase();
  if (!origin) return LOOPBACK.has(hostName(host));
  if (origin === "null") return false;
  if (origin.toLowerCase() === "dsh-app://app") return true;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

/** A POST body is accepted only as JSON. */
export function isJson(request) {
  return /^application\/json\b/i.test(header(request, "content-type").trim());
}

/**
 * Read a JSON POST body. Tolerates three shapes because this function is used
 * by route tests as well as by the live Web server: a `body` already attached to
 * the request, a Node stream, and nothing at all.
 * @param request - incoming request.
 * @param limit - byte cap; a larger body is truncated, not buffered forever.
 * @returns the parsed body, or `{}` when there is none.
 */
async function readJsonBody(request, limit = 64 * 1024) {
  const attached = request?.body;
  if (attached && typeof attached === "object") return attached;
  if (typeof attached === "string" && attached.trim()) {
    try {
      return JSON.parse(attached);
    } catch {
      return {};
    }
  }
  if (!request || typeof request[Symbol.asyncIterator] !== "function") return {};
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) break;
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(payload));
}

/**
 * Build the route table. Each handler checks the Peer, origin, method and
 * content type before it runs an operation, and answers a failing operation
 * with 500.
 * @param ctx - Host context handed to activation.
 * @param actions - operation set; overridden by tests.
 */
export function routeHandlers(ctx, actions = { readState, activate, deactivate, restore, readLogs, checkUpdate }, config = {}) {
  const routes = [
    { path: ROUTES.state, method: "GET", run: () => actions.readState() },
    { path: ROUTES.activate, method: "POST", run: () => actions.activate({ ctx }) },
    { path: ROUTES.restore, method: "POST", run: () => actions.restore() },
    { path: ROUTES.deactivate, method: "POST", run: () => actions.deactivate({ ctx }) },
    // Read-only: the settings panel tails the fixed log files and asks the
    // configured feed whether a newer release exists. Both are GET-only.
    { path: ROUTES.logs, method: "GET", run: (request) => actions.readLogs({ lines: queryParam(request, "lines") }) },
    {
      path: ROUTES.update,
      method: "GET",
      run: async () => {
        let current = "";
        try {
          current = (await loadEngine())?.version || "";
        } catch {
          // The version only labels the answer; a failed read must not hide the check.
        }
        return actions.checkUpdate({ updateUrl: config.updateUrl, current });
      },
    },
    // 自更新：面板点"更新到 x.y.z"时走这里。只装 tgz、校验来源与 sha256、
    // 只动一个 profile；装完不重启，交给用户。
    {
      path: ROUTES.updateInstall,
      method: "POST",
      run: async (request) => {
        const body = await readJsonBody(request);
        const tgz = String(body?.tgz || "");
        if (!tgz) return { ok: false, error: "缺少 tgz 下载地址" };
        const result = await installUpdate({ tgz, sha256: String(body?.sha256 || ""), home: dshHome() });
        return { ...result, text: installText(result) };
      },
    },

    // Tuning is this bundle's own state file: whole read, patch write, and the
    // ladder's counters beside it.
    {
      path: ROUTES.tuning,
      method: "GET",
      run: () => {
        const { tuning, path, error } = readTuningState();
        return { ok: true, tuning, path, error, audit: auditStats(), preset: readPresetState() };
      },
    },
    {
      path: ROUTES.tuning,
      method: "POST",
      run: async (request) => {
        const body = await readJsonBody(request);
        const written = writeTuning(body?.tuning ?? body ?? {});
        return { ok: written.ok, tuning: written.tuning, path: written.path, error: written.error };
      },
    },
    { path: ROUTES.preset, method: "GET", run: () => ({ ok: true, preset: readPresetState() }) },
    {
      path: ROUTES.preset,
      method: "POST",
      run: async (request) => {
        const body = await readJsonBody(request);
        const action = String(body?.action || "install");
        const result = action === "uninstall" ? uninstallPreset() : installPreset();
        return { ok: result.ok, action: result.action, error: result.error, preset: readPresetState() };
      },
    },
    // Newest audit events, for the panel's log view.
    {
      path: ROUTES.audit,
      method: "GET",
      run: (request) => {
        const lines = Number(queryParam(request, "lines")) || 200;
        return { ok: true, events: readAudit({ limit: lines }).events, audit: auditStats() };
      },
    },
  ];
  return routes.map((route) => ({
    path: route.path,
    method: route.method,
    auth: ROUTE_AUTH,
    async handler(request, response, peer) {
      if (!isOwnerPeer(peer)) {
        sendJson(response, 403, { ok: false, error: "owner access required" });
        return;
      }
      if (!sameOrigin(request)) {
        sendJson(response, 403, { ok: false, error: "cross-origin blocked" });
        return;
      }
      if (request.method !== route.method) {
        response.writeHead(405, { allow: route.method, "cache-control": "no-store" });
        response.end();
        return;
      }
      if (route.method === "POST" && !isJson(request)) {
        sendJson(response, 415, { ok: false, error: "content-type must be application/json" });
        return;
      }
      try {
        sendJson(response, 200, await route.run(request));
      } catch (error) {
        sendJson(response, 500, { ok: false, error: String(error?.message || error) });
      }
    },
  }));
}

/**
 * Register the routes on the Host web server and remove them with the plugin.
 * @param ctx - plugin context; the server is injected lazily.
 */
export function installHttp(ctx, config = {}) {
  return ctx.inject(["webServer"], (host) => {
    host.effect(() => {
      const disposers = [];
      // One registration per path: the Web server keys routes by path, so a
      // GET/POST pair has to be dispatched here instead of registered twice.
      const byPath = new Map();
      for (const route of routeHandlers(ctx, undefined, config)) {
        const entry = byPath.get(route.path) || { path: route.path, auth: route.auth, handlers: new Map() };
        entry.handlers.set(route.method, route);
        byPath.set(route.path, entry);
      }
      for (const entry of byPath.values()) {
        const allow = [...entry.handlers.keys()].join(", ");
        const dispose = host.webServer.register({
          kind: "exact",
          path: entry.path,
          auth: entry.auth,
          handler: (request, response, peer) => {
            const route = entry.handlers.get(request?.method);
            if (!route) {
              response.writeHead(405, { allow, "cache-control": "no-store" });
              response.end();
              return undefined;
            }
            return route.handler(request, response, peer);
          },
        });
        if (typeof dispose === "function") disposers.push(dispose);
      }
      return () => {
        for (const dispose of disposers) dispose();
      };
    }, "dsh-unregulated: http routes");
  });
}
