# LLMD 设计文档索引 (`GDD/`)

本目录存放 **LLMD** 的权威全量游戏设计文档（当前规格：**v0.6.3**）；工程速查精简版见 [`docs/`](../docs/GDD.md)。  
> **维护约定**：`docs/` 已同步至 **v0.6.3**；日常玩法与规则修订仍**只更新本目录（`GDD/`）**，`docs/` 仅作低 Token 速查卡片，留待后续大版本里程碑或明确要求时再统一同步。

| 文档 | 内容定位 | 适用场景（新会话按需读取） |
| :--- | :--- | :--- |
| [LLMD (Large Language Model Dungeon) Game Design Document.md](./LLMD%20(Large%20Language%20Model%20Dungeon)%20Game%20Design%20Document.md) | **主设计文档（v0.6.3 基线）**：愿景架构、机制流程、世界/NPC/任务设计、CLI 指令集与 JSON 契约、验收清单 | 讨论基础玩法、v0.6.3 底层机制、世界扩充或既有 CLI 协议时读取 |
| [LLMD_v0.7.5_Incremental_GDD.md](./LLMD_v0.7.5_Incremental_GDD.md) | **v0.7.5 增量设计规格（工程定稿版）**：同伴结伴、善恶向性与山河百灵卷双区系统、上下文防爆架构与三批次拆包路线 | 实施 v0.7.5 开发、拆包与验收（T24~T30）时读取 |
| [Formulas_and_Schema.md](./Formulas_and_Schema.md) | **核心数值与 Schema（原附录 A / B）**：属性/战斗/修炼/消耗公式、Boss AI、蒙特卡洛验算、`src/data/*.json` 示例 | 调整战斗平衡、修改成长/消耗公式或新增静态数据字段时读取 |

## 仓库关联文件
- **精简工程速查（`docs/`）**：[GDD.md](../docs/GDD.md) · [TECH_SPEC.md](../docs/TECH_SPEC.md) · [CONTENT.md](../docs/CONTENT.md)
- **GM 宪章与多端入口**：[game_master.md](../game_play/game_master.md) · [AGENTS.md](../game_play/AGENTS.md)
- **版本变更记录**：[CHANGELOG.md](../CHANGELOG.md)
