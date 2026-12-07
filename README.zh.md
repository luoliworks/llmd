# LLMD (Large Language Model Dungeon)

> [English Version](./README.en.md)

**LLMD** 是一款采用 **BYO-Agent（自带现成 AI Agent 作为运行时）+ 极简确定性 CLI 内核** 架构的单机武侠文字 RPG。它以极简工程复现经典文字 MUD《北大侠客行》的武学养成与克制江湖体感，并借助大语言模型提供高自由度沙盒交互、长线记忆与中英双语体验。

- **确定性内核（`src/` + `game_play/.llmd/`）**：掌管 9 房间小镇拓扑、武学与战斗公式、日常微任务、时间流逝、分段战斗、骰子检定与多存档持久化，是世界的唯一物理真理。
- **AI Agent（`game_play/`）**：复用你手头的 Coding Agent（Codex、Claude Code、Antigravity、WorkBuddy、Cursor、OpenCode 等）担任 Game Master。

---

## 快速开始

### 1. 环境要求
- Node.js（推荐 LTS 版本，需 `>=20.0.0`）
- 任意一款支持本地终端工具调用的 AI Coding Agent 客户端
- 跨平台入口：Windows（PowerShell / cmd.exe）统一使用 `.\llmd.cmd`，macOS/Linux 使用 `./llmd`（首次运行请执行 `chmod +x game_play/llmd`）
- **Windows 编码建议**：优先使用 PowerShell 7（`pwsh`）；若在旧版 Windows PowerShell 5.1 中出现中文 JSON 乱码或管道传参变 `?`，请预先执行 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8`。

### 2. 启动游玩（重要：工作区隔离与自包含）
**游玩时请只打开 `LLMD/game_play/` 子目录**，不要打开整个 `LLMD/` 项目根目录。所有存档与配置均收敛在 `game_play/.llmd/` 内，完全兼容主流 Agent 的工作区写入沙箱，不会触发越界写入拦截。

1. 在你的 AI Coding Agent 客户端中打开工作区：`LLMD/game_play/`。
2. **自动加载客户端**（支持 `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` 规范）：直接发送 **"开始游戏"**（或 **`Start game`**），Agent 会自动加载规则并引导你建号踏入江湖。
3. **手动兜底方式**：若所用客户端未自动进入 GM 状态，首句发送：
   > 请先阅读 `AGENTS.md` 并开始游戏

### 3. 免授权打断：将 `llmd` 加入自动批准白名单（推荐）
多数 Coding Agent 每次执行终端命令默认弹窗审批。为获得流畅的跑团沉浸感，建议在客户端设置中将当前工作区的命令前缀加入自动批准白名单：
- Windows：允许前缀 `.\llmd.cmd`
- macOS / Linux：允许前缀 `./llmd`
- 仅放行此单一入口，切勿放行通用 Shell 权限。

---

## 中英文切换

- 默认使用**中文**，语言设置按存档独立保存（中文档与英文档互不干扰）。
- **开局指定语言**：新档时直接用英文对话，或要求创建英文存档。
- **局内随时切换**：随时对 GM 说 **"Switch to English"** 或 **"切回中文"**，内核即刻更新存档并重绘 `map.svg` 与 `ascii_map`。

---

## 全局配置说明（`game_play/.llmd/config.json`）

| 配置项 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `default_language` | `"zh"` / `"en"` | `"zh"` | 新建存档时的默认游玩语言。 |
| `enable_improvise_check` | `boolean` | `true` | 是否开启通用检定与战术智取（`check`）；关闭时 Boss 智取路径同步关闭。 |
| `enable_sandbox_effects` | `boolean` | `true` | 是否允许 AI 通过 `event-effect` 为即兴支线写回受限奖惩（关闭不影响智取 Boss）。 |
| `sandbox_daily_caps.max_silver_gain` | `number` | `20` | 单日沙盒支线单向增加银两上限。 |
| `sandbox_daily_caps.max_silver_loss` | `number` | `20` | 单日沙盒支线单向扣除银两上限。 |
| `sandbox_daily_caps.max_hp_change` | `number` | `30` | 单日沙盒支线气血变动**累计绝对值**上限。 |
| `sandbox_daily_caps.max_neili_change` | `number` | `30` | 单日沙盒支线内力变动**累计绝对值**上限。 |
| `sandbox_daily_caps.max_affinity_change` | `number` | `15` | 单日对**单个 NPC** 好感度变动**累计绝对值**上限。 |
| `memory_limit_per_entity` | `number` | `6` | 单实体保留的普通近期纪事条数（FIFO 淘汰）。 |
| `max_pinned_memories_per_entity` | `number` | `2` | 单实体允许置顶（`--pin`）且免于淘汰的核心纪事条数。 |
| `gm_hint_interval` | `number` | `8` | 长会话每隔 N 次调用注入一次 `gm_hint` 防止宪章漂移。 |
| `debug_mode` | `boolean` | `false` | 开启后返回掷骰与公式明细，并支持 `--seed <n>` 复现调试。 |

### 推荐配置组合
- **自由沙盒模式（默认）**：`enable_improvise_check: true` + `enable_sandbox_effects: true`。
- **硬核纯数值模式**：`enable_sandbox_effects: false`（保留 `enable_improvise_check: true` 仍可智取 Boss，双关则退回纯硬刚）。

---

## 多存档管理与目录说明

```
LLMD/
├── README.md / README.en.md          # 中英双语说明手册（以 README.md 为基准）
├── CHANGELOG.md                      # 版本演进记录
├── docs/                             # 完整设计、技术协议与内容数据文档
│   ├── GDD.md
│   ├── TECH_SPEC.md
│   └── CONTENT.md
├── src/                              # 确定性内核源码与只读世界模板（src/data/）
└── game_play/                        # 游玩工作区（唯一允许 Agent 打开的目录）
    ├── AGENTS.md                     # 核心 GM 宪章（唯一真源）
    ├── CLAUDE.md / GEMINI.md         # @./AGENTS.md 导入桥接入口
    ├── llmd.cmd / llmd               # 跨平台 CLI 入口
    ├── image/                        # 动态 map.svg
    └── .llmd/                        # 自包含配置、多存档与自动备份（saves/ & backups/）
```

- **自动存档**：所有状态变更命令均实时写回当前存档。
- **手动快照（SL 备份）**：挑战强敌前可让 GM 调用 `save copy` 备份槽位。
- **挂剑归隐重开与静默备份**：在镇东古井歪脖子树下确认重开或执行 `save delete` 前，内核自动备份原档至 `game_play/.llmd/backups/`，防止误操作丢档。
