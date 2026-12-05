# LLMD 设计文档索引 (`GDD/`)

本目录存放 **LLMD** 的权威全量游戏设计文档（当前规格：**v0.7.5**）；工程速查精简版见 [`docs/`](../docs/GDD.md)。  
> **维护约定**：`docs/` 已同步至 **v0.7.5**；日常玩法与规则修订仍**只更新本目录（`GDD/`）**，`docs/` 仅作低 Token 速查卡片，留待后续大版本里程碑或明确要求时再统一同步。

| 文档 | 内容定位 | 适用场景（新会话按需读取） |
| :--- | :--- | :--- |
| [LLMD (Large Language Model Dungeon) Game Design Document.md](./LLMD%20(Large%20Language%20Model%20Dungeon)%20Game%20Design%20Document.md) | **主设计文档（v0.7.5）**：愿景架构、机制流程、世界/NPC/任务设计、CLI 指令集与 JSON 契约、T1～T30 验收清单 | 讨论核心玩法、世界扩充、CLI 协议、枚举契约或验收标准时读取 |
| [Companions_and_Scroll.md](./Companions_and_Scroll.md) | **同伴结伴、善恶向性与山河百灵卷系统（v0.7.5）**：向性与好感分级、三人小队与协同/特质、百灵卷双区捕获与驱使、物理隔离与 `scroll_scene` 投影、12 位特色女伴清单 | 讨论结伴招募、战斗协同、捕获驯服、上下文投影隔离或女伴设定时读取 |
| [Formulas_and_Schema.md](./Formulas_and_Schema.md) | **核心数值与 Schema（原附录 A / B，v0.7.5）**：属性/战斗/修炼/同伴/捕获/驱使公式、Boss AI、蒙特卡洛验算、`src/data/*.json` 示例 | 调整战斗平衡、修改成长/消耗/捕获/顺从公式或新增静态数据字段时读取 |

## 仓库关联文件
- **精简工程速查（`docs/`）**：[GDD.md](../docs/GDD.md) · [TECH_SPEC.md](../docs/TECH_SPEC.md) · [CONTENT.md](../docs/CONTENT.md)
- **GM 宪章与多端入口**：[AGENTS.md](../game_play/AGENTS.md)（含 [CLAUDE.md](../game_play/CLAUDE.md) / [GEMINI.md](../game_play/GEMINI.md) `@./AGENTS.md` 导入桥接）
- **版本变更记录**：[CHANGELOG.md](../CHANGELOG.md)
