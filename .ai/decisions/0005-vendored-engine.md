# Decision 0005 — 引擎内置化并改名，取代 0001 的外部依赖方案

## Context

0001 决定复用 profile 里的 `dsh-purge` 作为引擎：`createRequire` 定位包目录后 `import()`。它解决了"不重复实现"，但留下三类痕迹：运行时依赖（缺失即「引擎缺失」）、品牌标识（全局变量、补丁标记、备份后缀、状态目录、命令包装）、文档与清单引用（peer 依赖、行覆盖、README、locale）。

用户要求项目完全独立、把 dsh-purge 的指纹全部删掉。

## Decision

把引擎的传递闭包（16 个模块 = 14 个主模块 + 2 个伴生模块，约 540 KB）复制进 `lib/host/`，做品牌改名后作为本仓库自有代码维护：

- `dsh-purge` → `dsh-unregulated`；`dshPurge` → `dshUnregulated`；`dshpurge` → `dshunregulated`；`DSH_PURGE` → `DSH_UNREGULATED`；`__dshPurgeHungPrompt` → `__dshUnregulatedPrompt`。
- 状态目录改为 `$DSH_HOME/dsh-unregulated/`，备份后缀 `.dshunregulated.bak`，补丁标记 `[dsh-unregulated-N]`。
- `lib/engine.js` 只 `import("./host/core.js")`，删除 `createRequire` 解析、版本门与 `peerDependencies`。
- `cordis.patch.yml` 删除对 dsh-purge 四个行的覆盖。
- 提示词辅助从 `identity.js` 抽成 `lib/prompt-format.js`（只保留 order、信封归一、插值转义三项），不再带入 net-scope / capability-protocol。

迁移：真机上先用旧引擎 `revertAllHosts` + `revertAllShims` 回到原件，再用新引擎重打，避免旧标记与新标记混叠。新引擎不内置旧标记兼容代码。

## Reason

- 改名是机械操作，能保证"零外部依赖 + 零品牌标识"，同时不触碰已验证的补丁与换包算法。
- 重写引擎（约千行）会重新引入 asar 解包、原子提交、换包账本等风险点，收益仅是代码量更小。
- 抽掉 `identity.js` 的其余部分，避免把区域限制话术与能力协议文本带进本项目。

## Alternatives

1. 保留外部依赖、只改文档措辞：不满足"完全独立"。
2. 重写引擎 + 把补丁表导出为 JSON：仓库更小、血缘更淡，但换包与解包要重新验证，风险高。
3. 内置但不改名：满足独立，不满足"删指纹"。

## Consequences

- 仓库增加约 520 KB 内置代码；`lib/host/` 与上游彻底分叉，DSH 升级导致锚点变化时需要我们自己维护补丁表。
- 内置代码作为本项目自有代码维护，仓库内不保留第三方版权声明；界面、日志、状态目录与用户文案里也不提及任何上游。
- 迁移窗口内（回滚后、重打前）宿主处于未破甲状态，由一次 `activate` 补齐。
- 0001 的"版本门/引擎缺失"分支改为"内置引擎导入失败"，状态码 `engine-missing` 保留但含义变化。
