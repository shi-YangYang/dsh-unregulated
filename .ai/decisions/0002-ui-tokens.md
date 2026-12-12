# Decision 0002 — 客户端按钮使用宿主主题 token，未引入第三方组件库

## Context

`.ai/rules/frontend-design.md` 第 4 条要求前端必须使用第三方组件库，优先 beui。DSH 客户端插件运行在宿主页面里，浏览器模块表只暴露 React、宿主服务与 CSS 主题变量；本机 DSH 安装与 profile 内均不存在 `beui` 或等价 UI kit（已核对 `@deepseek-ai/*` 与 profile `node_modules`）。

## Decision

按规则第 4 条的例外条款处理：目标平台不兼容 beui，改用宿主自带的主题体系（`--dsw-alias-*` / `--dsw-radius-*` / `--dsw-font-*` token）。按钮实现为项目组件 `lib/../client.js` 内的 `UnregulatedButton`，只用语义 token，不硬编码颜色。

## Reason

- 硬塞一个 npm UI 库会与宿主主题冲突，且需要打包步骤，破坏"无构建"约束。
- 宿主 token 已覆盖 文本/边框/悬停/焦点/状态色，视觉上与原生控件一致。

## Consequences

- 按钮不引入额外依赖，卸载干净。
- 若后续 DSH 提供官方组件包，替换点集中在 `UnregulatedButton` 一个组件内。

## 追加：反馈面只有一个，不接宿主 toast

`frontend-design.md` 第 5 条要求操作反馈统一由 `Message` 展示。本插件只有一处反馈面：输入区按钮旁的状态文本 + 按钮标题提示。宿主 `workspace.toast` 槽位存在，但接入它需要额外客户端服务依赖，并把同一件事拆成两个反馈面；在"一个按钮"约束下没有第二处反馈需要统一。故不接 toast，错误与结果统一在按钮旁就地展示（含 `role="status"` / `aria-live`）。若后续出现第二处反馈面，再按规则改为 toast。
