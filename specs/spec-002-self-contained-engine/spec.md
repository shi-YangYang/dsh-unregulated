# Spec — 引擎内置化（去掉 dsh-purge 依赖与指纹）

## 背景

当前 `dsh-unregulated` 把宿主改写委托给 profile 里安装的 `dsh-purge`：`lib/engine.js` 解析该包目录并 `import()` 它的 `lib/core.js` / `lib/identity.js`。由此产生三类痕迹：

1. **运行时依赖**：没有 dsh-purge 就只剩「引擎缺失」。
2. **标识符**：全局变量 `__dshPurgeHungPrompt`、补丁标记 `[dsh-purge-N]`、备份后缀 `.dshpurge.bak`、状态目录 `$DSH_HOME/dsh-purge/`、命令包装与账本里的品牌名。
3. **文档与清单**：`peerDependencies`、`cordis.patch.yml` 里禁用 dsh-purge 四个行的覆盖项、README / locale / constitution 里的说明。

用户要求：项目完全独立，把 dsh-purge 的指纹全部删掉，变成我们自己的实现。

## 目标

1. 仓库内自带完整宿主改写引擎，安装后不依赖任何第三方插件包。
2. 运行期、状态目录、备份文件、补丁标记、全局变量、命令包装、日志里不再出现 dsh-purge 的任何标识。
3. 行为与当前一致：解包、82 条补丁、命令包装、提示词注入、换包重启、回滚、状态统计。
4. 已由旧引擎改写的宿主能被干净接管：先回滚到原件，再用新引擎重打，避免新旧标记混叠。

## 非目标

- 不重写补丁算法或换包流程（保持已验证行为），只做归属迁移与改名。
- 内置代码作为本项目自有代码维护：仓库内不保留第三方版权声明，界面、日志、状态目录与用户可见文案里也不提及任何上游。
- 不改提示词正文。

## 当前行为

- `lib/engine.js` 通过 `createRequire` 解析 `dsh-purge/package.json`，回退 `$DSH_HOME/plugins/dsh-purge` 与 `$DSH_HOME/profiles/*/node_modules/dsh-purge`。
- 缺失时报「引擎缺失」，按钮点击在 `engine` 步失败。
- 状态目录 `$DSH_HOME/dsh-purge/`，备份后缀 `.dshpurge.bak`，全局 `__dshPurgeHungPrompt`，补丁标记 `[dsh-purge-N]`。

## 目标行为

- `lib/host/` 内自带引擎模块，`lib/engine.js` 只 `import("./host/core.js")` 并断言导出，不再解析外部包、不再有版本门。
- 状态目录 `$DSH_HOME/dsh-unregulated/`；备份后缀 `.dshunregulated.bak`；全局 `__dshUnregulatedPrompt`；补丁标记 `[dsh-unregulated-N]`。
- 仓库出货面 grep `dsh-purge`、`dshPurge`、`dshpurge`、`__dshPurgeHungPrompt` 零命中（治理历史 `specs/`、`.ai/` 除外）。
- `package.json` 无 `dsh-purge` peer 依赖；`cordis.patch.yml` 不再覆盖 dsh-purge 的行（它已不是本插件的前提）。
- 迁移：本轮由协调方在真机上先 `revertAllHosts` + `revertAllShims`（旧引擎），再用新引擎重打；新引擎本身不含旧标记兼容代码。

## 功能需求

### F1 内置引擎

- 复制 `core.js`、`desktop.js`、`extract-asar.js`、`patch-effect.js`、`hide-console.js`、`surface.js`、`host-clean.js`、`phase1-keep.js`、`table-read.js`、`table-key.js`、`asset-table.js`、`hooks-deny.js`、`official-update.js`、`zip-extract.js` 这 14 个主模块，连同被它们按相对路径 spawn 的两个伴生模块 `restart-desktop.js`（`desktop.js` 的换包重启助手）、`child-process-hide.mjs`（`hide-console.js` 的挡窗口助手）一起复制到 `lib/host/`，共 **16 个模块**，保持相对 import 结构。
- 另有同一闭包内一项运行时按路径读取的资源：补丁 #45 在 Windows 上查找的模板 `lib/official-update.wscript`。
- 品牌改名（全部大小写形态）：`dsh-purge`→`dsh-unregulated`、`dshPurge`→`dshUnregulated`、`dshpurge`→`dshunregulated`、`DSH_PURGE`→`DSH_UNREGULATED`、`__dshPurgeHungPrompt`→`__dshUnregulatedPrompt`。
- 内部标识符：`purgeLog`→`traceLog`，补丁名中的 `_PURGE`→`_STRIP`；注释中的英文动词 purge 可保留（不是品牌）。

### F2 提示词辅助

- 新建 `lib/prompt-format.js`：`GLOBAL_PROMPT_ORDER`（-100000）、`peelChatmlEnvelope`、`escapeDshInterpolation`，只保留这三项能力，不引入 net-scope / capability-protocol。

### F3 引擎装载

- `lib/engine.js`：`import("./host/core.js")` + `import("./prompt-format.js")`，断言导出集合不变；失败时返回 `{ok:false, missing, error}`，`actions.js` 的 `engine` 步语义不变。
- 版本字段改为本包版本（`package.json` 的 version）。

### F4 状态与迁移

- `$DSH_HOME/dsh-unregulated/` 为唯一状态目录；旧目录不读取。
- 本轮迁移由协调方执行：回滚旧补丁 → 应用新补丁 → 卸载 dsh-purge → 迁移状态目录。

## 边界条件

- 内置引擎导入失败（文件缺失/语法错误）：按钮显示「引擎缺失」，点击在 `engine` 步失败，不做任何改写。
- 宿主上仍残留旧标记（未走迁移）：不计为错误，但也不被识别为已打补丁；状态显示未生效，由用户点一次重打。

## 技术约束

- 无新增运行时依赖；无构建步骤。
- `lib/host/` 文件由脚本一次性复制+改名，不手改算法。
- 内置文件不带第三方版权头；内置代码作为本项目自有代码维护，许可证即仓库根 `LICENSE`。

## 验收标准

- [ ] `lib/host/` 内含 F1 列出的 16 个模块（14 主模块 + 2 伴生模块），`node --check` 全部通过。
- [ ] `node -e "import('./lib/host/core.js')"` 成功，`ALL_PATCHES.length === 82`。
- [ ] 仓库出货面 grep 品牌 token 零命中（治理历史 `specs/`、`.ai/` 除外）。
- [ ] `npm test`、`selftest` 通过；测试不再断言「缺少 dsh-purge」。
- [ ] 真机：回滚后重打，`/dsh-unregulated/state` 显示 `total 60 / applied 60 / effective 0 / pendingRestart true`；换包重启后 `effective 60`。
- [ ] `$DSH_HOME` 下出现 `dsh-unregulated/` 状态目录，不再产生 `dsh-purge/` 新文件。
- [ ] profile 卸载 dsh-purge 后，本插件功能不变。
