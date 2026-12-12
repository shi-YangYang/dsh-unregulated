# Specs

规格目录：每个 Spec 一个目录 `specs/spec-XXX-short-name/`。

| 文件 | 职责 |
| --- | --- |
| `spec.md` | 实现什么、边界、验收标准（可逐项勾选） |
| `plan.md` | 怎么实现：模块、顺序、数据流、测试、风险 |
| `acceptance.md` | 独立验收结果，仅 `PASS` / `FAIL`，只写问题不改代码 |
| `rework.md` | 返工目标与范围（按需） |
| `implementation.md` | 实施报告（按需，也可写在交付说明） |

生命周期：草稿 → 待确认 → 可实施 → 实施中 → 待验收 → 已验收（或返工）。

验收不通过回到返工：新的实施 Agent 修改，新的验收 Agent 重验，不沿用上一轮结论。
