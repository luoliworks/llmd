# Changelog

## v0.5.1 (2026-11-28)
- **CLI 内核全量实现与验收**：
  - 完成零第三方依赖 Node.js 确定性内核（`src/`）、6 份静态只读世界模板（`src/data/`）与跨平台入口（`game_play/llmd.cmd`、`game_play/llmd`）。
  - 实现全部 20 个顶层子命令、统一单行 UTF-8 JSON 信封、23 种软错误码（统一退出码 0）及 20 种事件类型。
  - 落地 `total_ke` 离散虚拟时钟、子时一刻（96 刻）切日、非战斗自然回复（+5 精力/+3 内力）、宣纸水墨 `map.svg` 与 5 行带 `|` 纵向连线 `ascii_map`。
  - 落地侠客行武学养成、策略分段战斗与 Boss AI、TRPG 检定与一步智取桥接、受控沙盒写回与置顶长线记忆。
  - 补全 `game_play/` 多客户端自动加载入口（`AGENTS.md`/`CLAUDE.md`/`GEMINI.md`）、`game_master.md`、双语手册与拆分规范文档（`docs/GDD.md`、`docs/TECH_SPEC.md`、`docs/CONTENT.md`）。

## v0.5 (Design Spec)
- 运行环境与沙箱自包含：将存档与配置迁入 `game_play/.llmd/`，支持 `@chcp 65001 >nul` 与 `--stdin`。
- 检定与智取重构：`check --target --tactic` 一步校验并直挂战术劣势，解耦 `enable_sandbox_effects`。
- 补齐附录 A 数值公式、附录 B 静态 Schema 与第 7.3 节错误码/事件枚举表。

## v0.4.1 -> v0.1 (Design Evolution)
- v0.4.1：修复附录围栏串位与表格排版。
- v0.4：压缩经验曲线，扩充 6 房至 9 房、3 个每日微任务、`active_combat` 与通关闭环。
- v0.3.2：宪章更名为 `game_master.md`，新增 `AGENTS.md` 与附录。
- v0.3：新增双语本地化架构（Wuxiaworld Style B）与 `lang` 实时切换。
- v0.2：确立静态模板与模块化动态存档双层边界，新增多存档 `save` 指令。
- v0.1：确立 BYO-Agent + 极简确定性 CLI 内核概念原型。
