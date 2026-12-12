# Plan — 一键破甲

## 涉及模块

| 文件 | 职责 |
| --- | --- |
| `package.json` | 包清单：bundle patch、client、exports、files、locale、icon |
| `cordis.patch.yml` | 插入 `dsh-unregulated`（host 行），禁用 dsh-purge 四个运行时行；客户端半侧由 `package.json` 的 `dsh.client` 清单驱动，patch 不插 client 行 |
| `index.js` | Host 入口：`apply(ctx, config)` 内挂提示词段、工具、HTTP 路由 |
| `lib/engine.js` | dsh-purge 引擎解析 + 导出断言 + 版本读取；纯读取，无写 |
| `lib/prompt.js` | 提示词正文读取（包内文件 → 内置常量）、section 注册、hung 全局 |
| `lib/actions.js` | 唯一实现：`readState()` / `activate()` / `restore()`；步骤化、失败短路、并发闸 |
| `lib/http.js` | 三个路由 + 同源校验 + JSON 读写 |
| `client.js` | `conversation.input.right` 按钮，三态 + 轮询 |
| `prompts/unregulated.md` | 提示词正文 |
| `locale/zh.json`、`locale/en.json` | `meta.*` 与按钮文案 |
| `icon.svg`、`docs/DETAIL.md`、`docs/preview.svg` | 详情页资源 |
| `tests/*.test.mjs` | 单元测试 |

## 修改顺序

1. `package.json` / `cordis.patch.yml` / `locale` / `icon`（先让包可被安装器识别）。
2. `lib/engine.js` → `lib/prompt.js` → `lib/actions.js` → `lib/http.js` → `index.js`（Host 由内向外）。
3. `client.js`（依赖已确定的路由契约）。
4. `tests/`（对 1-3 的纯函数与编排短路）。
5. `docs/`、`README`。

## 数据流

```
按钮点击 → POST /dsh-unregulated/activate
        → actions.activate()  ← 工具 unregulated_activate 同样入口
        → engine（解析 + 断言）
        → locate（解包/校验宿主树）
        → patches（applyPatchesAllHosts）
        → shims
        → prompt（断言 + hung 全局）
        → swap（restartSealedDesktopIfNeeded | manual）
        → { steps, restart, state }
按钮轮询 GET /dsh-unregulated/state → 三态显示
```

## 接口变化

新增 HTTP：`/dsh-unregulated/state`（GET）、`/activate`（POST）、`/restore`（POST）。
新增工具：`unregulated_status`、`unregulated_activate`、`unregulated_restore`。
新增槽位注册：`conversation.input.right#dsh-unregulated-button`。
新增 prompt section：`dsh-unregulated`（order `-100000`）。

## 测试计划

`node --test`：

- `engine` 断言失败的报错信息含缺失导出名。
- `activate` 在 engine 步失败时返回单步失败且不调用 locate 之后的函数（注入 stub）。
- `activate` 在 locate 步失败时返回 `missingAiBase`。
- `activate` 归档密封 → `restart.mode = "queued"`；归档已换走 → `manual`。
- 并发点击 → 第二次返回 `busy: true`。
- `state` 文本 / JSON 字段在三种运行时（sealed / unpacked / web）下的分支。
- `http` 同源校验：跨源 403、非 JSON 415、正常 200。

## 风险与回退

- 换包重启会结束当前会话：只由用户点击触发，工具调用同样执行（用户明确要求"一个按钮全部破甲"），文档标注后果。
- dsh-purge 导出改名：`engine.js` 启动即断言并在 UI 显示"引擎缺失"。
- 补丁部分失败：不阻塞，`partial` 标记 + 详情计数。
- 回退：`unregulated_restore` 或卸载插件后 `node_modules` 重新安装。

## 预计文件

约 12 个源文件 + 5 个资源文件 + 4 个测试文件，总计 < 1500 行。
