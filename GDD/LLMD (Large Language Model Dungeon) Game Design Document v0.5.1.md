# **LLMD (Large Language Model Dungeon) 游戏设计文档 (GDD)**

**文档版本**：v0.5.1（全量工程、数值与协议规格定稿版）  
**更新日期**：2026-11-27  
文档状态：设计定稿（涵盖架构、协议、数值公式、错误/事件枚举及静态数据 Schema，不含内核实现代码）  
核心定位：基于 BYO-Agent（自带现成 AI Agent 作为交互运行时）与极简确定性 CLI 内核的单机武侠文字 RPG（中文默认，支持无缝切换英文）

# **1\. 项目概述与核心设计哲学**

# **1.1 游戏愿景**

LLMD（Large Language Model Dungeon）是一款单机武侠文字 RPG，旨在以极简的工程架构复现经典中文文字 MUD《北大侠客行》（PKUXKX）的核心游玩体感——硬核武学成长、克制留白的江湖氛围与高自由度探索，同时引入大语言模型（LLM）赋予游戏传统 MUD 无法企及的自然语言交互、动态环境血肉、半开放沙盒体验以及低成本高质量的中英双语支持。

# **1.2 核心创新架构：BYO-Agent \+ 极简物理内核**

本游戏不自研聊天前端，也不内置高昂成本的 LLM API 调度层，而是采用独特的三元交互架构：

```
( 游戏程序 [确定性 CLI 内核] <---> 现成 AI Agent [GM/渲染器] ) <---> 玩家
```

* **游戏程序（物理基础法则）**：极简本地命令行工具，充当世界的"天道"与唯一真理之源（Source of Truth），负责地图拓扑、数值计算、时间推演、随机检定、动态地图渲染与状态持久化。  
* **AI Agent（说书人与跑团主持人）**：直接复用现成的通用 Coding Agent（如 GPT Codex、Claude Code、Gemini Antigravity、WorkBuddy AI、OpenCode、Cursor 等）。游玩时，Agent 仅打开独立的游戏目录，通过阅读规则手册并调用唯一 CLI 命令与内核交互，负责理解玩家自然语言意图、按当前语言演绎武侠文本、扮演 NPC 及维护沉浸感。  
* **Demo 极简原则**：当前版本聚焦最小可玩闭环（MVP），所有机制、数值规模与指令数量均刻意压缩至"AI 易理解、不幻觉、开发量极低"的程度，够用即止。

# **1.3 权责边界（真理之源划分）**

| 维度 | 物理法则层（内核 src/ \+ .llmd/） | 叙事交互层（AI Agent \+ game\_master.md） | 严禁越界红线 |
| :---- | :---- | :---- | :---- |
| **场景与实体（硬骨架 \+ 软血肉）** | 维护房间拓扑、出口连接、房间能力矩阵、有名有姓的 NPC、可拾取/可交易物品、微任务、硬事件及双语标准名称。 | 即兴填充光影气候、环境细节、无名路人、酒馆闲谈及不产生数值收益的日常互动。 | AI 不得凭空捏造不存在的房间出口、关键 NPC 或可拾取装备。 |
| **资产与数值（绝对真理原则）** | 维护角色属性、武功等级、背包、银两、好感度与 Flag。**未写入存档的一切在物理法则上等于不存在。** | 将冷硬数值翻译为目标语言的武侠描写；若需将即兴物品/奖惩生效，必须调用内核接口。 | AI 严禁私自掷骰、凭空赠送神兵/武功等级、篡改战斗伤害或直接读写 `.llmd/` 目录。 |
| **剧情与任务（半开放沙盒）** | 维护硬指标（好感度、虚拟时间节点、关键 Flag、微任务状态）与基础世界设定。 | 在不违背硬指标的前提下，自由编排对话走向、日常纠纷与小型支线剧情。 | AI 的即兴奖惩必须通过受控写回接口执行，受每日硬上限与 `sb_` Flag 命名空间约束。 |

# **2\. 工程目录结构、运行环境与防越权规范**

# **2.1 自包含工作区与跨平台 CLI 架构**

为彻底消除 Coding Agent 默认沙箱（如 Codex workspace-write、Claude Code、Antigravity）拦截"工作区之外写入"的问题，项目将动态存档与全局配置统一收敛至工作区内部的隐藏目录 game\_play/.llmd/，实现 100% 工作区内读写自包含；源码 `src/` 在开发期仍留于项目根目录隔离，待后续发布独立可执行版时编译落盘至 game\_play/，即可成为拷走即玩的绿色单目录包。

* **跨平台调用规范与路径定位**：  
  * **Windows（PowerShell & cmd.exe 通用）**：统一调用 `.\llmd.cmd`（反斜杠前缀同时兼容 PowerShell 与 cmd.exe，避免 PowerShell 拒认裸命令及 cmd.exe 拒认 `./`）。脚本内部必须基于自身物理路径定位内核源码，不依赖当前工作目录（CWD）：  
    * 顶部强制执行 `@chcp 65001 >nul` 统一 UTF-8 代码页。  
    * 转发命令写法：`@node "%~dp0..\src\index.js" %*`。  
    * **PowerShell 5.1 编码说明**：Windows 11 默认附带的旧版 Windows PowerShell 5.1 中，批处理内部执行 `chcp 65001` 不会刷新宿主已缓存的 `[Console]::OutputEncoding`，中文环境下仍可能将 UTF-8 JSON 读成乱码。建议 Windows 优先使用 PowerShell 7（`pwsh`），或在旧版 PowerShell 5.1 中预先将输出编码设为 UTF-8。  
  * **macOS / Linux（Bash / Zsh）**：统一调用 `./llmd`（赋予 `chmod +x`），脚本内部使用 `exec node "$(dirname "$0")/../src/index.js" "$@"`。  
* **中文编码与特殊字符安全通道**：  
  * 内核统一以 UTF-8 编码读写 stdin / stdout。  
  * 为防止 `cmd.exe` 解析英文双引号 `"` 或 `% & | ^ !` 导致参数截断，凡含自由文本的命令（`memory add`、`save new` 等）均支持 `--stdin` 开关（从标准输入直接读取 UTF-8 文本）；同时在 `game_master.md` 中引导 GM 优先使用中文全角引号""并避免在 CLI 参数中使用上述特殊符号。  
  * **安全传参实操**：使用 `--stdin` 时，Windows 须配合 PowerShell 单引号 here-string（`@'...'@ | .\llmd.cmd ... --stdin`），macOS/Linux 配合 Bash heredoc，避免使用 `cmd.exe` 的 `echo` 管道（`echo` 在进入管道前仍会触发特殊符号解析）。

```
LLMD/                                   # 项目根目录（开发工作区，游玩时对 AI Agent 隔离）
├── README.md                           # 人类向中文说明手册（权威基准，顶部挂英文版链接）
├── README.en.md                        # 人类向英文说明镜像（以 README.md 为基准同步维护）
├── CHANGELOG.md                        # 版本演进记录（仓库拆分版独立文件）
├── package.json                        # Node.js 工程配置
├── docs/                               # 规范文档目录（仓库拆分版）
│   ├── GDD.md                          # 游戏设计、玩法与数值公式规格
│   ├── TECH_SPEC.md                    # CLI 协议、JSON 信封、枚举表与存档 Schema
│   └── CONTENT.md                      # 9 房能力矩阵、NPC、武功、物品与微任务数据表
├── src/                                # 确定性内核源码与只读世界模板
│   ├── index.js                        # CLI 主入口与核心逻辑（可按需拆分子模块）
│   └── data/                           # 静态只读世界模板（含中英双语硬名词，删档时永不改动）
│       ├── rooms.json                  # 9 个房间拓扑、坐标、能力矩阵、环境提示与双语名称
│       ├── skills.json                 # 基本功、特殊武功、双语名称与招式参数
│       ├── npcs.json                   # 6 名 NPC 的初始模板、战斗权限、voice 口吻与双语名称
│       ├── items.json                  # 5 类常规物品与任务物件属性、价格、所属商店与双语名称
│       ├── quests.json                 # 3 个日常微任务模板、奖励与每日限次规则
│       └── guides.json                 # guide {topic} 对应的规则细则文本
└── game_play/                          # 游玩工作区（AI Agent 游玩时唯一允许打开的目录）
    ├── AGENTS.md                       # 通用 Coding Agent 自动加载入口
    ├── CLAUDE.md                       # Claude Code 自动加载入口（与 AGENTS.md 同内容）
    ├── GEMINI.md                       # Gemini 客户端自动加载入口（与 AGENTS.md 同内容）
    ├── game_master.md                  # 核心 GM 宪章（单文件双语适配，控制在 5KB / 约 2500 字符以内）
    ├── llmd.cmd                        # Windows 平台唯一合法 CLI 入口（PowerShell/cmd 均用 .\llmd.cmd）
    ├── llmd                            # macOS/Linux 平台唯一合法 CLI 可执行入口（./llmd）
    ├── image/                          # 视觉媒体目录
    │   ├── map.svg                     # 内核按当前激活存档及其 lang 自动生成的动态地图
    │   └── (可选静态图)                 # 预置水墨场景或关键 NPC 立绘卡片
    └── .llmd/                          # 隐藏运行时数据目录（工作区内自包含，宪章严禁 AI 直接读写）
        ├── config.json                 # 全局运行开关与安全护栏配置
        ├── active.json                 # 全局指针：记录当前激活的存档槽位 ID
        ├── backups/                    # save reset / save delete 执行前自动留存的静默快照
        └── saves/                      # 多存档槽位目录
            ├── {slot_id}/              # 单个存档槽位目录（例如 xiaoyao/）
            │   ├── meta.json           # 存档摘要（含 schema_version、lang、room_id 与结构化时间）
            │   ├── player.json         # 角色属性、武功与熟练度、激发/加力、背包、银两、已探索房间
            │   ├── world.json          # 虚拟时钟（含 total_ke）、NPC 实时状态、战斗状态、微任务、Flag 与沙盒计数
            │   └── memories.json       # 软纪事本（支持 --pin 置顶，按实体键分组）
            └── ...
```

# **2.2 全局配置文件 game\_play/.llmd/config.json 规范**

配置文件位于 `game_play/.llmd/config.json`，供人类玩家或开发者灵活控制默认语言及"严谨规则模式 / 自由沙盒模式"（`game_master.md` 严禁 AI Agent 直接读取或修改 `.llmd/` 下任何文件）：

```
{
  "default_language": "zh",
  "enable_improvise_check": true,
  "enable_sandbox_effects": true,
  "sandbox_daily_caps": {
    "max_silver_gain": 20,
    "max_silver_loss": 20,
    "max_hp_change": 30,
    "max_neili_change": 30,
    "max_affinity_change": 15
  },
  "memory_limit_per_entity": 6,
  "max_pinned_memories_per_entity": 2,
  "gm_hint_interval": 8,
  "debug_mode": false
}
```

* **default\_language**（`"zh"` 或 `"en"`，默认 `"zh"`）：新建存档时的默认游玩语言；局内可随时通过 `lang` 覆写单个存档的语言。  
* **enable\_improvise\_check**（布尔值）：开启/关闭 `check` 通用检定与战术智取指令（关闭时 Boss 智取路径同步关闭，自动回退为传统 MUD 硬刚路线）。  
* **enable\_sandbox\_effects**（布尔值）：开启/关闭 `event-effect` 受控写回指令。因战术劣势挂载已收敛至 `check --target --tactic`，关闭此项进入"硬核纯数值模式"时**不会误关 Boss 智取路线**。  
* **sandbox\_daily\_caps**（对象）：定位为**单虚拟日防 AI 讨好护栏**（结合免费打盹要求 `food >= 10` 并扣除 10 饱食度的自然节流，避免原地零成本无限刷日），统计口径明确如下：  
  * `max_silver_gain` / `max_silver_loss`：当日单向累计增加或扣除的银两上限。  
  * `max_hp_change` / `max_neili_change`：当日**累计绝对值上限**（例如 \+20 气血与 \-10 气血合计消耗 30 额度）。  
  * `max_affinity_change`：**单个 NPC 每日累计绝对值上限**（按 `npc_id` 独立计费）。  
* **memory\_limit\_per\_entity**（整数，默认 6）：单个实体保留的普通近期纪事条数上限（FIFO 淘汰）；**max\_pinned\_memories\_per\_entity**（整数，默认 2）：单实体允许置顶（`--pin`）且免于淘汰的核心事实条数上限。  
* **gm\_hint\_interval**（整数，默认 8）：长会话防宪章漂移间隔，每隔 N 次成功调用或在开战/切语节点自动附带顶层 `gm_hint`。  
* **debug\_mode**（布尔值）：开启时 JSON 附加 `debug` 字段（含骰子点数、公式明细），并允许命令附加可选 `--seed <n>` 复现随机结果；关闭时隐藏底层细节且忽略 `--seed`。

# **2.3 根目录双语文档规范（README.md 与 README.en.md）**

* **README.md（中文，权威基准 / Canonical Source）**：顶部挂 `[English Version](./README.en.md)` 链接；完整说明环境要求（含 Windows PowerShell 7 推荐与 PowerShell 5.1 UTF-8 编码提示）、跨平台命令（Windows `.\llmd.cmd` 与 macOS/Linux `./llmd`）、多客户端自动加载（`AGENTS.md` / `CLAUDE.md` / `GEMINI.md`）与手动兜底口令、**如何将 llmd 加入常用 Coding Agent 的 Shell 自动批准白名单**（减少授权打断沉浸感）、`game_play/.llmd/config.json` 各项配置与统计口径、中英切换及存档备份清理方式。  
* **README.en.md（英文同步镜像）**：顶部注明 `Canonical source: README.md` 并与中文手册保持一一对应。

# **2.4 防剧透与防越权机制（分阶段解耦 \+ 软错误协议）**

* **分阶段解耦策略**：Demo 阶段保持明文 `src/` 结构便于快速迭代，依靠工作区边界、`game_master.md` 红线约束与自解释 CLI 防止越权；后续分发版可直接将 `src/`（连同 `src/data/`）编译打包为独立可执行文件放入 `game_play/`，实现彻底防剧透与单目录绿色便携。  
* **软错误协议（Soft Error Protocol）**：所有游戏内合法拒绝与参数错误（见第 7.3 节完整错误码枚举表），**一律返回退出码 0**，并在 JSON 中返回 `ok: false`、清晰的 `error.code`、`error.reason` 与 `error.usage_hint`，彻底压制 Coding Agent 见报错就查源码"修 Bug"的条件反射。仅未捕获的系统级异常返回非零退出码。

# **3\. 数据持久化与多存档管理规格**

# **3.1 静态模板 vs. 动态存档分离原则**

* **静态只读模板（src/data/）**：存放不变的世界定义（房间连接/坐标/能力矩阵/环境提示、武功参数、NPC 模板/战斗权限/人设口吻、物品与所属商店、微任务、双语词表与 `guides.json`）。新建或重置存档时只读加载，绝不写入。  
* **动态读写存档（game\_play/.llmd/）**：零依赖纯文本模块化 JSON 文件，仅更新涉及模块，并采用"先写临时文件再原子重命名（atomic rename）"防止异常中断损坏存档。正常存档**不持久化 RNG 种子**，保留玩家战前 `save copy` SL 重试的爽感（仅 `debug_mode` 支持 `--seed` 复现调试）。

# **3.2 模块化 JSON 文件职责与字段规格**

| 文件路径 | 所属层级 | 核心字段与职责说明 |
| :---- | :---- | :---- |
| `game_play/.llmd/active.json` | 全局指针 | `{"active_slot": "xiaoyao"}`。无激活存档时为 `{"active_slot": null}`。日常游玩指令自动读取此指针。 |
| `game_play/.llmd/saves/{slot}/meta.json` | 存档摘要 | `schema_version`（当前 `"0.5.1"`）、`slot_id`、`player_name`、`lang`（`"zh"` / `"en"`）、`room_id`、`virtual_time`（`{year, month, day, shichen, ke, total_ke}`）、`exp`、`created_at`、`updated_at`。不缓存本地化字符串，`save list` 按各档 `lang` 实时渲染。 |
| `game_play/.llmd/saves/{slot}/player.json` | 角色模块 | `name`、`room_id`、`attrs`（先天四维 `str/int/con/dex`，总和 80）、`stats`（`hp/hp_max/neili/neili_max/jingli/jingli_max/food`）、`exp`、`potential`、`silver`、`skills`（含 `level` 与熟练度缓存 `progress`）、`enabled`（`force/sword/dodge`）、`jiali`、`equipped_weapon`、`inventory`（支持 `undroppable` 与水壶 `charges`）、`explored_rooms`、`turn_count`（用于触发 `gm_hint`）。 |
| `game_play/.llmd/saves/{slot}/world.json` | 江湖模块 | `time`（`{year, month, day, shichen, ke, total_ke}`，其中 `total_ke` 为单调递增刻数游标，以元年三月初一子时一刻为 0，开局辰时二刻为 33）、`npcs`（血量/内力/存活/好感度/`respawn_at_ke`/`alerted`/`daily_spar_done`/`daily_gift_done`/`tactical_debuff` 含 `expires_at_ke` 与房间 ID）、`active_combat`（`{npc_id, mode, round, player_busy, npc_busy, enemy_initiative, boss_cleave_used, boss_recover_used, debuff}`；非战斗时 `null`）、`quests`（`active` 数组支持多任务并发，含收件人、地面任务物、`quests_daily_usage`）、`flags`（系统保留键如 `boss_defeated`、`temple_intel_known`、`temple_intel_used` 及 `sb_` 前缀沙盒标记）、`sandbox_daily_usage`（按虚拟日记录的银两、气血/内力绝对值及分 NPC 好感度额度）。 |
| `game_play/.llmd/saves/{slot}/memories.json` | 纪事模块 | 按实体键分组：`{"player": [...], "npc:xiaoer": [...], "room:inn": [...]}`。每条含 `{time, text, pinned}`；置顶项（每实体最多 2 条）免于 FIFO 淘汰，普通项按 `memory_limit_per_entity` 自动裁剪；支持中英混合存储由 LLM 直译。 |

# **3.3 多存档生命周期、自动备份与防呆规则**

* **槽位命名安全校验与自动生成**：合法 `{slot_id}` 为 `^[a-zA-Z0-9_-]{1,32}$`。区分"路径穿越拦截"与"友好自动生成"：  
  * 若传入的槽位名包含 `/`、`\` 或 `..` 等路径穿越字符，**直接返回 `INVALID_ARGS` 拒绝**；  
  * 若 `save new` 省略 `{slot_id}` 或传入含中文、空格等非 ASCII 字符，内核自动生成安全槽位 ID（如 `save_01`、`save_02`）并在返回 JSON 的 `active_slot` 中明确回传。  
* **开局四维自由配点**：`save new` 支持可选参数 `--attrs <str,int,con,dex>`（4 项均须在 10\~30 之间且总和严格等于 80），省略时默认 `20,20,20,20`。  
* **实时自动存档**：所有改变状态的命令执行完毕后实时写回模块 JSON 与 `meta.json.updated_at`。  
* **手动快照（SL 机制）**：`.\llmd.cmd save copy {src_slot} {dst_slot}` 整目录复制槽位快照（含 `lang`）。  
* **不可逆操作自动静默备份与激活档清理**：  
  * 执行 `save reset --confirm`（保留当前 `slot_id`、`player_name`、`lang` 与原始四维重置回 Day 1 寒舍）或 `save delete {slot} --confirm` 之前，内核**必须自动将该槽位完整备份至 `game_play/.llmd/backups/{slot}_{timestamp}/`**，彻底防止 LLM 误判玩家意图导致永久丢档。  
  * 执行 `save delete {slot} --confirm` 时，若被删除槽位正是当前 `active.json.active_slot`，内核须同步将 `active.json.active_slot` 置为 `null` 并清理旧的 `game_play/image/map.svg`，杜绝悬空指针与残图。  
* **未选档防呆与跨档地图同步**：无有效 `active_slot` 时，非 `save` / `guide` 命令返回 `NO_ACTIVE_SAVE` 软错误；每次执行 `save new`、`save load`、`save reset` 或 `lang` 时，内核必须立即按目标存档的 `explored_rooms` 与 `lang` 重绘 `game_play/image/map.svg`。

# **3.4 新游戏冷启动与续玩交互流程**

1. **开局探查**：新会话启动后，兼容客户端自动读取 `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` 并加载 `game_master.md`（其余客户端由兜底口令触发），AI 第一步固定执行 `.\llmd.cmd save list`。  
2. **尚无存档**：若玩家用英文开场，AI 直接以英文沟通并建档附加 `--lang en`。AI 以克制武侠口吻请玩家定下名号（并可选询问是否自定义臂力/悟性/根骨/身法 80 点天赋，未提则默认均衡 20），调用 `.\llmd.cmd save new [slot_id] --name "<名号>" [--attrs ...] [--lang zh/en]`，自寒舍展开序幕。  
3. **已有存档**：  
   * 若玩家明确续玩且 `active_slot` 有效，直接调用 `.\llmd.cmd save load {active_slot}`，依据返回的 `lang`、`hud`、`context` 与自动注入的 `memories` 简述前情并立即续玩。  
   * 若存在多个存档且未指明，列出各卷名号、语言、所在地点与虚拟时间，请玩家择一续写或另起新档。

# **4\. 核心游戏机制规格**

# **4.1 离散动作时钟、切日规则与闭关批处理**

采用**纯离散虚拟时间驱动**（换算标准：1 时辰 \= 8 刻 \= 2 小时，1 昼夜 \= 12 时辰 \= 96 刻；world.json.time.total\_ke 以元年三月初一子时一刻为 0 单调递增，开局辰时二刻为 33；每日子时一刻 Zi Q1，即 floor(total\_ke / 96\) 跨日时为虚拟日切日点，统一重置每日微任务计数、林教头每日切磋指点、张阿婆每日赠粮、NPC alerted 标记及 `sandbox_daily_usage`）。

* **双语历法与动作耗时**：中文如 `庆历元年 三月初一 辰时二刻`，英文补全刻位 `Year 1, M3 D1 · Chen Q2`（`Q1~Q8` 对应一至八刻）：  
  * **0 刻**：`save`、`lang`、`look`、`status`、`bag`、`enable`、`jiali`、`guide`、`memory`、`event-effect`。  
  * **1 刻**：`go`、`trade`、`talk`、`take`（常规拾取）、`check`（战外）、`exert recover`（战外）、`use`（装备/服药/进食/饮水/灌水）、`fight`（每段交手）。  
  * **2 刻**：`take water_bucket`（客栈打水任务在古井打水，同步耗 15 饱食、10 精力）。  
  * **2 时辰（16 刻）**：`rest` 分级歇息（依据房间能力矩阵 `can_rest` / `rest_cost`）：  
    * **悦来客栈（inn）**：花费 3 两，气血/内力/精力/饱食度 **100% 全满**。  
    * **免费安全点打盹（home / square / dojo / well）**：不花银两，**须满足前置条件 `food >= 10`**（不足返回 `INSUFFICIENT_RESOURCE`，提示喝水或吃干粮，确保节流护栏生效且绝不死档）；消耗 **10 饱食度**，恢复 **30% 气血**，同时正常结算 2 时辰的自然回复（**\+10 精力、+6 内力**，不额外补满内力）。  
    * `alley`、`pharmacy`、`road`、`temple` 禁止歇息（返回 `ACTION_FORBIDDEN_IN_ROOM`）。  
* **闭关/修炼批处理（train）**：  
  * 时间参数统一为 `--shichen {n}`，**单次限制 1\~6 时辰**（防异常大值）。  
  * **场地约束**：仅限 `can_train: true` 的房间（`home / inn / dojo`）；其余房间与战斗中禁止。  
  * **打坐（train meditate）触发与回蓝**：只要当前 `neili < neili_max` 或 `neili_max < max_neili_cap` 即可打坐（仅当两者同时全满时才拒绝或中断）；每完成 1 时辰打坐（无论是否激发特殊内功），上限未满时按公式增长 `neili_max` 并同步顺涨 `hp_max` 与当前 `hp`，且**均将当前 `neili` 补满至 `neili_max`**。  
  * **强制中断机制**：模拟途中若遇饱食/精力耗尽、走火入魔（每时辰 2% 概率）、潜能耗尽或触及上限（练功触及等级上限；打坐则须上限与当前内力双满），立即在对应时间点终止并结算已完成部分（练功已耗潜能保留在 `skills[id].progress` 中不浪费），同时写入 `train_interrupt` 事件。

# **4.2 精简"侠客行"武学与成长骨架**

保留《北大侠客行》核心武学耦合手感（所有武功上限 30 级，完整战斗/增长/消耗公式见附录 A）：

* **角色核心属性**（移除孤儿属性"精神"）：  
  * **先天四维**（开局 80 点自由分配，每项 10\~30，默认各 20）：臂力（`str`，影响伤害与体能检定）、悟性（`int`，影响潜能升级消耗与每时辰练功转化速率）、根骨（`con`，影响气血上限、精力上限与打坐增幅）、身法（`dex`，影响命中、闪避、逃跑与轻功检定）。  
  * **动态状态**：气血（`hp`）、内力（`neili`）、精力（`jingli`）、饱食度（`food`，0\~100）。  
  * **双轨成长**：实战经验（`exp`）决定武功等级上限，潜能（`potential`）用于升级武功。  
* **核心成长公式**：  
  * **等级上限**：`max_level = min(30, floor(sqrt(exp / 2)) + 5)`（10 级需 50 exp，15 级需 200 exp，20 级需 450 exp，30 级需 1250 exp）。  
  * **潜能升级消耗**：升至目标等级 L 需消耗 `max(1, floor(L * 10 / 悟性))` 点潜能（默认悟性 20 下，三套 6 门武功全练至 15 级总需 318 潜能，与 200 exp 同期产出紧密咬合）；`train practice` 按 1 潜能 \= 1 熟练度推进，中断进度保留于 `skills[id].progress`。  
  * **有效等级**：`有效等级 = floor(基本功等级 / 2) + 特殊武功等级`（未激发特殊武功时特殊武功按 0 计）。特殊武功等级不得超过对应基本功等级；更换或卸下内功时，内核自动将 `jiali` 截断至新的有效内功等级上限。  
* **拜师、运功、加力与绝招**：  
  * 向林教头请教（`talk master_lin`）免费解锁三套特殊武功 1 级（无好感门槛，内核自动写入拜师纪事）；每日首次切磋（`spar`）得指点收益（`+25 exp / +35 potential`）。  
  * **加力（jiali）**：设定每次主动出招附带并消耗的内力值（`0 ~ 有效内功等级`）；当前内力不足 `jiali` 时，本招自动按剩余内力生效并清零，不打断出招。  
  * **运功（exert recover）**：\*\*必须已激发 `tuna_force`（基础吐纳诀）\*\*方可使用（战外 `.\llmd.cmd exert recover` 耗 15 内力回 35 气血推 1 刻；战中走 `fight --action exert`）。  
  * **绝招（perform）**：青云剑法 15 级解锁 `perform qingyun`（云开雾散，耗 25 内力，1.8 倍伤害并附带 1 招 `busy` 破绽）。

# **4.3 策略分段战斗状态机、死斗获救与通关闭环**

战斗采用**持久化策略分段制**：

1. **战斗锁定与放行白名单（active\_combat）**：开战后内核在 `world.json` 持久化 `active_combat`。战斗期间对 `go`、`train`、`rest`、`trade`、`talk`、`take` 返回 `IN_COMBAT` 软错误；**放行白名单**：`fight`、`use`（仅限金创药疗伤）、`check`（仅限战中战术检定 `--target --tactic`）、`look`、`status`、`bag`、`jiali`、`guide`、`save list`、`save copy`、`lang`、`memory add`。  
2. **NPC 交手权限与续战约束**：  
   * 非战斗 NPC（张阿婆、店小二、药铺掌柜）：禁止 `spar` 与 `kill`（返回 `NON_COMBAT_NPC`）。  
   * 林教头：仅允许 `spar`；独眼刀客：仅允许 `kill`。  
   * 泼皮无赖：允许 `spar` 与 `kill`，但仅 `kill` 击败发放 `exp`/潜能/银两；当 `kill` 模式中泼皮血量降至 `<= 10%` 触发 `npc_beg_mercy` 讨饶认输（或一招打至 0）时，**当即判定战斗胜利结束**、结算奖励、清空 `active_combat`，泼皮溜走并进入 2 时辰（16 刻）刷新冷却。  
   * `active_combat` 存在时，后续 `fight` 可省略 `--mode` 自动延续当前模式，中途严禁在 `spar` 与 `kill` 间切换。  
3. **分段推演、动作节奏与脱战回满**：  
   * 每段推演 **3\~5 招**，遇任一方气血低于 30%、归零（`spar` 降至 10% 自动收手）、内力耗尽、`busy` 破绽、绝招或逃跑结算即暂停并写回状态。  
   * **战中 `exert` 节奏**：`fight --action exert` 占用本段第 1 招运功疗伤（耗 15 内力回 35 气血），随后本段按当前姿态正常交手（若对手此时处于 `busy`，该第 1 招免受反击并消耗 1 招 `npc_busy`）。  
   * **战中 `perform` 节奏**：`fight --action perform` 本段第 1 招施展青云剑法绝招（耗 25 内力、1.8 倍伤害、挂 1 招 `npc_busy`），**结算完该招后立即暂停本段**，将完整的 `npc_busy` 窗口留给玩家下一回合抉择。  
   * **任意 `flee` 逃跑成功或切磋结束脱战后，对手气血与内力立即回满**（`alerted` 标记保留至当日切日），杜绝磨血逃课。  
4. **战中服药与战中受限 `check`**：  
   * 战中调用 `use jinchuang_yao` 立即回血 60，对手趁隙免费抢攻 1 招；**若对手处于 `busy`（`npc_busy > 0`），免受抢攻并将 `npc_busy` 立即减 1**（防止在单次硬直窗口内无限连吃多颗药）。  
   * 战中允许调用 `check --target <npc> --tactic <impaired|unbalanced>`（**战中禁止 `ambush`**，消耗本段出手机会且受每日 `alerted` 限 1 次约束）：成功立刻挂载战术劣势至 `active_combat.debuff`；失败则对手趁隙免费抢攻 1 招（`FUMBLE` 附带对手先手压制）。  
5. **死斗战败结算（重伤获救）**：`kill` 模式玩家气血归零时，清空 `active_combat`、对手回满、**绝不扣减 `exp` 或武功等级**；玩家被街坊抬回**寒舍（home）**，推进 2 时辰、气血拉回 20%、内力清零、扣除身上 **30% 银两**（向下取整），内核自动写入一条战败纪事。  
6. **击败 Boss 通关闭环**：击败独眼刀客一次性结算 `+100 exp / +80 potential / +50 银两`，写入 `flags.boss_defeated = true` 与硬事件纪事，Boss 永久退场；战报附带 `demo_cleared` 战绩事件（耗时天数、破关方式、最终有效剑法等级）；镇民对话触发庆贺与送别；**通关后不锁档**，可继续漫游。

# **4.4 双轨指令：通用检定、智取桥接、江湖垃圾话与受控写回**

* **通用检定与修正公式（check）**：  
  * 掷骰 `1d20 + mod` 对抗难度 `easy (DC 10)` / `normal (DC 14)` / `hard (DC 18)`；自然 20 强制 `CRITICAL_SUCCESS`，自然 1 强制 `FUMBLE`。  
  * **纯属性检定修正**：`mod = floor((属性 - 10) / 2)`（默认 20 属性修正为 \+5，对 DC 10/14/18 成功率依次为 80%/60%/40%）。  
  * **武功/轻功检定修正**：`mod = floor((关联属性 - 10) / 2) + floor(有效等级 / 5)`。  
  * 支持 `--cost neili:n` 或 `--cost jingli:n`。  
* **一步闭环智取桥接（check \--target  \--tactic ）**：  
  * 彻底移除旧版 `event-effect --debuff` 与 `recent_check`，由 `check` 传入 `--target` 与 `--tactic` 后由内核**一步完成校验与挂载**（关闭 `enable_sandbox_effects` 时智取路线依然完整可用）。  
  * **目标合法性校验**：内核须校验 `--target` 在当前房间（否则 `ENTITY_NOT_FOUND`），且必须为允许 `kill` 的敌对 NPC（仅限泼皮无赖与独眼刀客；对非死斗 NPC 返回 `COMBAT_MODE_FORBIDDEN`）。  
  * 三类标准战术劣势（`rooms.json` 提供破庙环境提示而不锁死玩家创意）：  
    * `ambush`（偷袭得手，**仅限战外**，战中传入返回 `INVALID_ARGS`）：开战先手扣目标 20% 气血（大成功 30%）+ 首招 `busy`。  
    * `impaired`（环境受制，如灭灯/烟尘/断梁）：**接下来的 2 段交手**目标有效武功 \-4（大成功 \-6）。  
    * `unbalanced`（失衡破势，如麻绳绊倒/打乱架势）：目标伤害降 25% \+ 开局/当即 `busy` 1 招。  
  * **内核硬护栏与生命周期交接**：  
    * 凡带 `--tactic` 的检定，内核强制最低难度为 **normal (DC 14\)**（若已触发 `flags.temple_intel_known == true` 且 `flags.temple_intel_used == false`，首次对独眼刀客发起战术检定时 DC 额外 \-2 并自动置 `temple_intel_used = true`，整档一次性生效）。  
    * **无论检定成功还是失败，内核立即给目标写入 `alerted: true`**（当日内禁止二次战术检定，杜绝逃跑反复偷袭；`FUMBLE` 额外标记开战首段由对手抢占先手）。  
    * 战外成功挂载的 `tactical_debuff`，若玩家**离开房间或超过 2 刻未开战，自动失效清除**；**一旦开战进入 `active_combat`，该 Debuff 立即移交至 `active_combat.debuff` 生效并停止 2 刻战前倒计时**。  
* **江湖垃圾话触发**：开战首段生效 `tactical_debuff` 或对手处于 `alerted` 识破偷袭状态时，内核分别发出 `ambush_triggered` 或 `ambush_spotted` 事件，配合 `npcs.json` 的 `voice` 口吻与 `guide combat` 约束，强制对手飙 1\~2 句江湖骂阵（禁用现代网络梗）。  
* **受控写回（event-effect）**：  
  * 仅允许修改银两、气血、内力、NPC 好感度与沙盒自定义剧情 Flag；受 `sandbox_daily_caps` 硬上限约束；**严禁生成装备、提升武功等级或发放经验/潜能**。  
  * **Flag 命名空间隔离**：自定义 `--flag` 由内核强制加 `sb_` 前缀，严禁覆写 `boss_defeated`、`temple_intel_known`、`temple_intel_used`、`quest_*` 等系统保留键。

# **4.5 长线江湖记忆架构（硬数值 \+ 软纪事 \+ 置顶机制）**

* **写入与置顶**：`.\llmd.cmd memory add --target <id> [--pin] [--stdin] "<一句话纪事>"`。单条中文不超过 30 字（英文不超过 20 词），严禁流水账；`--pin` 标记的置顶纪事（每实体最多 2 条）免于 FIFO 淘汰，专用于"结仇、诺言、外号"等关键事实。  
* **硬事件内核自动记录**：首次向林教头拜师学艺、死斗战败抬回寒舍、击败独眼刀客三类里程碑事件，由内核自动写入 `memories.json`，不完全依赖 AI 自觉。  
* **自动注入与跨语兼容**：`go`、`look`、`talk`、`fight`、`status`、`save load` 自动将关联实体纪事注入 `context.memories`，支持中英混合存储并由 LLM 以当前存档语言自然演绎。

# **5\. 双语本地化架构（中文默认 / 英文支持）**

# **5.1 设计原则：硬锚点双语 \+ 软叙事直译**

| 层级 | 处理策略 | 具体实现规格 |
| :---- | :---- | :---- |
| **静态硬名词**（`src/data/`） | **硬双语锚定** | 所有房间名、NPC 名、武功/绝招名、物品名、微任务名均以 `{"zh": "...", "en": "..."}` 存储；CLI 指令名与内部 ID 保持全英文不变。 |
| **动态舆图**（`map.svg` \+ `ascii_map`） | **内核按语言重绘** | `map.svg` 与 `context.ascii_map` 均按当前 `lang` 实时生成；SVG 支持英文长名自动加宽或双行折行排版。 |
| **战报、事件与软记忆** | **LLM 跨语言直译** | 内核不维护双语长文本剧情库；结构化事件与 `memories.json` 由 AI Agent 按当前 `lang` 直接演绎。 |
| **通信信封与历法** | **显式传递 lang** | JSON 顶层固定返回 `"lang"`（`"zh"` / `"en"`），同步输出对应语言的 `hud.room_name` 与含刻位的 `hud.time`。 |
| **GM 宪章**（`game_master.md`） | **单份宪章适配** | 单份宪章严格跟随 JSON `"lang"`，内置双语 HUD 范例与 Wuxiaworld 译风锚定表。 |

# **5.2 存档级语言隔离与局内无缝切换**

* 新档默认继承 `config.json` 的 `default_language`（`"zh"`），建档支持 `--lang en`。  
* 语言标识独立存于各槽位 `meta.json`，多档互不干扰；局内调用 `.\llmd.cmd lang zh/en` 即刻更新 `meta.json`、重绘 `map.svg` 并在下轮完成全界面切换。

# **5.3 英文版文风基准：Wuxiaworld 拼音混搭风（Style B）**

| 中文术语 | 英文标准表达（Style B） | 备注与使用场景 |
| :---- | :---- | :---- |
| 江湖 | *Jianghu* | 泛指武林与游侠世界 |
| 内力 | *Neili* | 角色消耗与修炼的内力资源 |
| 精力 | *Jingli* | 角色日常劳作、体能检定与饮水恢复的精力值 |
| 内功 | *Neigong* | 内功心法类别 |
| 轻功 | *Qinggong* | 身法与轻功类别 |
| 真气 | *Qi* | 运功、吐纳与走火入魔描写 |
| 闭关 | *Biguan* (secluded cultivation) | 闭关打坐与批处理修炼 |
| 运功 | *Exert* / circulate *Qi* | 对应 `exert recover` 疗伤回气 |
| 加力 | *Jiali* (*Neili* infusion) | 对应 `jiali` 出招附带内力 |
| 银两 | Silver (*taels*) | 货币单位（如 30 taels） |

# **6\. MVP 内容切片设计（新手村闭环与双语锚定表）**

Demo 以一座精简的江南小镇为舞台，通过 9 个房间、3 套武学、6 名 NPC、5 类常规物品（+ 任务物件，银两单列为货币字段）、3 个日常微任务验证全部核心机制。

# **6.1 微型世界地图拓扑与房间能力矩阵（9 房，规整 5x3 网格）**

t  
\[悦来客栈\] (inn)  
\| (north)  
\[城郊破庙\] \--- \[城西官道\] \--- \[青石广场\] \--- \[回春药铺\] \--- \[镇东古井\]  
(temple)       (road)        (square)      (pharmacy)       (well)  
\|              \|  
\[振远武馆\] \--- \[老柳巷\] \--- \[寒舍\]  
(dojo)       (alley)      (home)

````

以下矩阵直接落盘为 `src/data/rooms.json` 的核心字段（坐标系向右 +x、向下 +y）：

| 房间 ID | 中英文名 | 坐标 | 出口连接 | can_rest / 费用 | can_train | can_refill | 场景特征与环境提示 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `home` | 寒舍 / Humble Cottage | (2, 1) | 西->alley | 是 / 0两（需 food≥10，回30% HP+自然回复） | 是 | 否 | 出生点与死斗重伤复活点；简陋旧屋，安全闭关。 |
| `alley` | 老柳巷 / Old Willow Alley | (1, 1) | 北->pharmacy，西->dojo，东->home | 否 / - | 否 | 否 | 居民窄巷，街区回环；常驻张阿婆。 |
| `square` | 青石广场 / Bluestone Square | (0, 0) | 北->inn，东->pharmacy，南->dojo，西->road | 是 / 0两（需 food≥10，回30% HP+自然回复） | 否 | 否 | 小镇中心，石板路与古槐树。 |
| `inn` | 悦来客栈 / Yuelai Inn | (0, -1) | 南->square | 是 / 3两（全状态100%） | 是 | 是 | 住店全满、闭关、灌水、买干粮、店小二情报与打水微任务。 |
| `pharmacy` | 回春药铺 / Huichun Apothecary | (1, 0) | 西->square，南->alley，东->well | 否 / - | 否 | 否 | 专卖金创药（好感≥10享8折）、接取送药微任务。 |
| `well` | 镇东古井 / East Village Well | (2, 0) | 西->pharmacy | 是 / 0两（需 food≥10，回30% HP+自然回复） | 否 | 是 | 免费灌水、打水任务点；井旁有**歪脖子树**，仅保留"挂剑归隐"无风控重开意象（底层 `save reset --confirm`，与麻绳解绑）。 |
| `dojo` | 振远武馆 / Zhenyuan Martial Hall | (0, 1) | 北->square，东->alley | 是 / 0两（需 food≥10，回30% HP+自然回复） | 是 | 否 | 林教头免费传艺、每日切磋、购买精铁长剑、闭关与偏院打盹。 |
| `road` | 城西官道 / West Post Road | (-1, 0) | 东->square，西->temple | 否 / - | 否 | 否 | 野外土路，游荡泼皮无赖。 |
| `temple` | 城郊破庙 / Ruined Temple | (-2, 0) | 东->road | 否 / - | 否 | 否 | 关底场景，`env_hints` 标注倾倒香案、腐朽横梁、昏暗油灯供智取参考，盘踞独眼刀客。 |

## 6.2 玩家初始档案（新存档与 reset 模板）

* **初始位置**：`home`（寒舍 / Humble Cottage），`explored_rooms: ["home"]`。
* **先天四维**：开局 80 点自由分配（每项 10~30，省略则默认 `20, 20, 20, 20`）；默认面板气血 `100/100`、内力 `30/30`、精力 `80/80`、饱食度 `80/100`（若自定义根骨，气血上限与精力上限按附录 A 公式实时计算）。
* **初始成长与资产**：`exp: 0`、`potential: 50`、银两 **30 两**（货币字段）；初始背包含干粮 x2、**麻绳 x1**（不可掉落/出售）、**水壶 x1**（不可掉落/出售，盛水 3/3）。
* **初始武功**：基本内功 5 级、基本剑法 5 级、基本轻功 5 级（未激发特殊武功）。

## 6.3 武学清单（3 基本功 + 3 特殊武功，上限 30 级）

| 武功 ID | 中文名（默认） | 英文名（Style B） | 类别 | 关联基本功 | 核心效果与解锁招式 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `basic_force` | 基本内功 | Basic *Neigong* | 基本功 | - | 决定内力上限增长速率与特殊内功等级上限。 |
| `basic_sword` | 基本剑法 | Basic Swordplay | 基本功 | - | 提升剑类武器命中与伤害，制约特殊剑法上限。 |
| `basic_dodge` | 基本轻功 | Basic *Qinggong* | 基本功 | - | 提升基础闪避率，制约特殊轻功上限。 |
| `tuna_force` | 基础吐纳诀 | Basic *Tuna* Breathing Art | 特殊内功 | `basic_force` | 激发后打坐大幅增涨内力上限；**解锁战内外运功 `exert recover`**（耗 15 内力回 35 气血）。 |
| `qingyun_sword` | 青云剑法 | Azure Cloud Swordplay | 特殊剑法 | `basic_sword` | 需装备剑类武器；15 级解锁绝招 `perform qingyun`（云开雾散 / Parting Clouds，耗 25 内力，1.8 倍伤害并附带 1 招 `busy` 破绽）。 |
| `caoshangfei_dodge` | 草上飞 | Skimming the Grass (*Caoshangfei*) | 特殊轻功 | `basic_dodge` | 提升闪避与逃跑成功率，并为翻墙、偷袭、身法类 `check` 检定提供有效等级加值。 |

## 6.4 核心 NPC 清单（6 名，含战斗权限、商业分工与好感收益）

| NPC ID | 中英文名 | 房间 | 战斗权限与战力 | voice 口吻、商业/好感收益与关键交互 |
| :--- | :--- | :--- | :--- | :--- |
| `granny_zhang` | 张阿婆 / Granny Zhang | `alley` | 禁战（HP 50） | 慈祥唠叨、操心邻里；派发"寻回针线包"微任务；**好感 ≥10 时每日普通 `talk granny_zhang` 自动免费赠 1 份干粮**（触发 `affinity_perk`，与 `quest` 流程解耦）；通关后送别。 |
| `xiaoer` | 店小二 / Inn Waiter (*Xiao'er*) | `inn` | 禁战（HP 60） | 市井圆滑、眼观六路；**出售干粮**（含 50% 回收）；派发"客栈打水"微任务；**好感 ≥10 时普通 `talk xiaoer` 透露破庙弱点**（置 `temple_intel_known = true`，首次对 Boss 战术检定一次性享 DC -2）。 |
| `shopkeeper` | 药铺掌柜 / Apothecary Keeper | `pharmacy` | 禁战（HP 70） | 精明稳重、言辞讲究；**专卖金创药**（含 50% 回收）；派发"药铺送药"微任务；**好感 ≥10 买药享 8 折（4 两）**。 |
| `master_lin` | 林教头 / Instructor Lin | `dojo` | 仅 `spar`（有效 25 级，HP 260，木剑 +4，加力 5） | 严厉沉稳、惜字如金；**出售精铁长剑**（含 50% 回收）；`talk` 免费传三套特殊武功 1 级；每日首次切磋指点（`+25 exp / +35 potential`）。 |
| `thug` | 泼皮无赖 / Street Ruffian | `road` | `spar` / `kill`（有效 8 级，HP 90，空手） | 嚣张怯懦、见势不妙便求饶；仅 `kill` 击败（HP ≤10% 触发 `npc_beg_mercy` 当即结束战斗或击倒）得 `+40 exp / +50 potential / +5 银两`；离场满 2 时辰（16 刻）或次日刷新。 |
| `bandit_boss` | 独眼刀客 / One-Eyed Saber Bandit | `temple` | 仅 `kill`（有效 22 级，HP 240，内力 120，鬼头刀 +10，默认加力 10，留蓝底线 25） | 粗鄙暴躁、吃暗亏必骂阵，识破偷袭则冷笑嘲讽；HP <50% 自动重斩一次，HP <35% 概率运功回气一次；支持硬刚与智取双路径；击败一次性结算 `+100 exp / +80 potential / +50 银两` 并永久退场。 |

## 6.5 核心物品清单（5 类常规物品 + 任务物件；银两为货币字段）

| 物品 ID | 中英文名 | 类型与售卖点 | 价格（银两） | 效果说明 |
| :--- | :--- | :--- | :--- | :--- |
| `iron_sword` | 精铁长剑 / Refined Iron Sword | 武器（剑）· 振远武馆出售 | 10（卖 5） | 装备后攻击力 +12，施展 `qingyun_sword` 的必要条件。 |
| `jinchuang_yao` | 金创药 / *Jinchuang* Healing Powder | 消耗品 · 回春药铺出售 | 5（好感≥10 折后 4；卖 2） | 立即恢复 60 气血（战中服用对手抢攻 1 招；对手 `npc_busy > 0` 时免伤并将 `npc_busy` 减 1）。 |
| `ration` | 干粮 / Travel Rations | 消耗品 · 悦来客栈出售 | 2（卖 1） | 恢复 40 点饱食度与 20 点精力。 |
| `hemp_rope` | 麻绳 / Hemp Rope | 初始道具（不可掉落/出售） | - | 专用于破庙爬横梁、设绊马索等沙盒与智取 `check` 检定（与歪脖子树彻底解绑）。 |
| `water_flask` | 水壶 / Water Flask | 初始道具（不可掉落/出售） | - | 盛水容量 3/3。`use water_flask` 每口恢复 **7 点饱食度（仅当当前饱食度 <21 时生效，最高把饱食度补至 21）+ 5 点精力**；在 `well` 或 `inn` 执行 `use water_flask --refill` 免费灌满。 |

*角色货币字段*：**银两（silver / Silver *taels*）**，记录于 `player.json.silver`，用于交易、客栈歇息（3 两）、战败搜刮（30%）与沙盒支出，不占背包物品类目。

微任务临时物件（不可交易）：`sewing_kit`（针线包 / Sewing Kit）、`herb_parcel`（草药包 / Herb Parcel）、`water_bucket`（井水桶 / Bucket of Well Water）。

## 6.6 日常微任务清单（src/data/quests.json，每日子时一刻重置）

* **并发、计次与跨日规则**：玩家可同时持有多个不同 `quest_id` 的微任务（同一 `quest_id` 同时限 1 项）；每日限次统一在**交付完成时**累加；跨子时一刻保留进行中的任务与任务物件，次日交付计入次日额度。
* **交付冲突优先级**：`talk <npc> quest [quest_id]` 支持可选 `[quest_id]` 精准指定；省略时固定**优先交付已满足条件的任务**（若同 NPC 同时有两条可交，一次按顺序结算一条并提示尚有另一项待交），无可交项时再尝试接取新任务。

| 任务 ID | 中英文名 | 派发 NPC | 完整指令流程 | 奖励与消耗 | 每日限次 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `find_sewing_kit` | 寻回针线包 / Lost Sewing Kit | 张阿婆 (`granny_zhang`) | `talk granny_zhang quest` 接取 -> 内核在 `square / well / inn` 随机刷出 `sewing_kit` -> 前往 `take sewing_kit` -> 回老柳巷 `talk granny_zhang quest` 交付。 | +20 exp / +25 potential / +2 银两 | 1 次/日 |
| `deliver_herbs` | 药铺送药 / Herb Delivery | 药铺掌柜 (`shopkeeper`) | `talk shopkeeper quest` 领 `herb_parcel`（内核随机指定收件人为 `granny_zhang` 或 `master_lin`）-> 直接向目标 NPC 执行 `talk <target_npc> quest` 交付领奖。 | +20 exp / +25 potential / +3 银两 | 3 次/日 |
| `fetch_water` | 客栈打水 / Fetch Well Water | 店小二 (`xiaoer`) | `talk xiaoer quest` 接取（返回含 `item_id`/`desc`/`action_hint`）-> 赴镇东古井（任务激活且未持有 `water_bucket` 时，`context.items`/`look` 动态露出 `water_bucket` 提示；若误用 `use water_flask --refill` 会附带 `quest_reminder`）执行 `take water_bucket`（耗 15 饱食、10 精力、推 2 刻）-> 回客栈 `talk xiaoer quest` 交付。 | +15 exp / +20 potential / +3 银两 | 3 次/日 |

# 7. CLI 指令集、JSON 信封与枚举契约

## 7.1 核心子命令清单（共 20 个顶层子命令，按 5 组归类）

所有子命令均支持 `--help` 自解释参数（Windows 用 `.\llmd.cmd`，macOS/Linux 用 `./llmd`；`debug_mode: true` 下均支持附加 `--seed <n>`）：

| 分组 | 子命令 | 典型调用示例 | 核心职责 |
| :--- | :--- | :--- | :--- |
| **存档与语言 (2)** | `save` | `.\llmd.cmd save {list/new/load/copy/delete/reset} ...` | 列出存档、新建档（`[slot_id] --name "<名号>" [--attrs str,int,con,dex] [--lang zh/en] [--stdin]`）、读档、SL 备份、删档（删激活档同步置空 `active_slot` 与舆图）与原地重置（`reset/delete` 前自动静默备份至 `.llmd/backups/`）。 |
| | `lang` | `.\llmd.cmd lang {zh/en}` | 实时切换当前存档语言，更新 `meta.json` 并重绘 `map.svg` 与 `ascii_map`。 |
| **感知与移动 (4)** | `look` | `.\llmd.cmd look [target_id]` | 查看房间环境、出口、在场 NPC/地面物品（含 `well` 处激活 `fetch_water` 时动态露出的 `water_bucket`）或细看目标。 |
| | `go` | `.\llmd.cmd go {north/south/east/west}` | 移动至相邻房间，推进 1 刻、耗 1 饱食/1 精力，重绘 `map.svg` 并注入记忆。 |
| | `status` | `.\llmd.cmd status` | 查看四维、动态状态、武功与熟练度进度、激发、加力、进行中任务（含 `action_room`/`item_id`/`desc`）及玩家记忆（数据挂载于顶层 `data`）。 |
| | `bag` | `.\llmd.cmd bag` | 查看银两、已装备武器、常规物品、水壶剩余口数与任务物件（数据挂载于顶层 `data`）。 |
| **养成与配置 (5)** | `train` | `.\llmd.cmd train {meditate/practice} [--skill {id}] [--shichen {1~6}]` | 在 `can_train` 房间打坐（上限或当前内力未满均可，每完成 1 时辰回满当前内力）或耗潜能练功，保留中断熟练度。 |
| | `enable` | `.\llmd.cmd enable {force/sword/dodge} {skill_id/none}` | 激发或卸下特殊武功；变更内功自动截断 `jiali`。 |
| | `jiali` | `.\llmd.cmd jiali {value}` | 设定战斗出招附带并消耗的内力值（`0 ~ 有效内功等级`）。 |
| | `rest` | `.\llmd.cmd rest` | 推进 2 时辰歇息：客栈 3 两全满；免费安全点需 `food >= 10`，耗 10 饱食、回 30% 气血并结算 2 时辰自然回复（+10 精力/+6 内力）。 |
| | `exert` | `.\llmd.cmd exert recover` | 战外独立运功疗伤（须激发 `tuna_force`，耗 15 内力回 35 气血，推 1 刻）。 |
| **交互与战斗 (5)** | `use` | `.\llmd.cmd use {item_id} [--refill]` | 装备武器、吃药、吃干粮、喝水或灌满水壶（`well` 携 `fetch_water` 未取水桶时附带 `quest_reminder`）；战中服药触发抢攻判定（对手 `busy` 免伤并减 1 `npc_busy`）。 |
| | `take` | `.\llmd.cmd take {item_id}` | 拾取地面物品，或于古井执行 `take water_bucket` 完成打水任务动作。 |
| | `trade` | `.\llmd.cmd trade {list/buy/sell} [item_id] [qty]` | 绑定当前房间商人（武馆/客栈/药铺）查看货单或买卖（原价 50% 回收，药铺好感≥10享8折）。 |
| | `talk` | `.\llmd.cmd talk {npc_id} [quest [quest_id]]` | 触发 NPC 硬交互（免费学艺、按优先级接交微任务并在接取时返回 `name`/`item_id`/`desc`/`action_hint`、普通 `talk` 触发张阿婆赠粮与店小二破庙弱点、通关庆贺）并拉取专属记忆。 |
| | `fight` | `.\llmd.cmd fight {npc_id} [--mode {spar/kill}] [--stance {aggro/defend/evade}] [--action {attack/perform/exert/flee}]` | 发起或继续分段战斗（续战可省 `--mode`），持久化 `active_combat`，返回 3~5 招战报与垃圾话/通关事件。 |
| **沙盒与辅助 (4)** | `check` | `.\llmd.cmd check --skill {attr/skill} --diff {easy/normal/hard} [--target {npc_id} --tactic {ambush/impaired/unbalanced}] [--cost {neili:n/jingli:n}]` | 执行 TRPG 检定；带 `--target --tactic` 时校验在场死斗 NPC、强制最低 DC 14、成功直挂战术劣势、成败均写 `alerted`；战中仅允许 `impaired/unbalanced`。 |
| | `event-effect` | `.\llmd.cmd event-effect [--silver {n}] [--hp {n}] [--neili {n}] [--affinity {npc:n}] [--flag {k=v}]` | 落实即兴支线奖惩，受每日硬上限与 `sb_` Flag 前缀约束（不再处理 debuff）。 |
| | `memory` | `.\llmd.cmd memory add --target {id} [--pin] [--stdin] "{纪事}"` | 写入长线江湖软纪事，支持 `--pin` 置顶与 `--stdin` 安全输入。 |
| | `guide` | `.\llmd.cmd guide {combat/sandbox/memory}` | 按需读取详细规则模块（正文挂载于顶层 `data`，战斗中同样放行）。 |

## 7.2 统一 JSON 通信信封协议

所有命令的标准输出（stdout）**一律输出紧凑单行 UTF-8 JSON**：

```json
{
  "ok": true,
  "active_slot": "xiaoyao",
  "lang": "zh",
  "hud": {
    "player_name": "沈浪",
    "room_name": "寒舍",
    "time": "庆历元年 三月初一 辰时二刻",
    "hp": "100/100",
    "neili": "30/30",
    "jingli": "80/80",
    "food": 80,
    "silver": 30
  },
  "data": null,
  "events": [
    {
      "type": "train_interrupt",
      "detail": "打坐至第二时辰时腹中饥鸣，真气散乱，闭关被迫中止。",
      "delta": { "neili_max": 4, "food": -25 }
    }
  ],
  "context": {
    "room_id": "home",
    "exits": ["west"],
    "npcs": [],
    "items": [],
    "active_combat": null,
    "memories": ["[三月初一 午时] 曾赏给店小二二两碎银，他对你颇为殷勤。"],
    "image_ref": "./image/map.svg",
    "ascii_map": "            [?]            \n             |             \n[?] - [?] - [?] - [?] - [?]\n             |     |       \n            [?] - [?] - [*寒舍*]"
  },
  "gm_hint": "保持顶部单行 HUD，严禁输出 1/2/3 选项菜单，严禁泄露内部 ID 与骰子明细。",
  "error": null,
  "debug": null
}
````

* **data**：顶层可选载荷字段，专用于承载 `save list`、`status`、`bag`、`trade list`、`guide {topic}`、`look {target_id}` 等查询类命令的结构化数据；非查询命令返回 `null`。  
* **无激活存档约定**：当 `active_slot` 为 `null`（例如冷启动调用 `save list` 或 `guide`）时，`hud` 与 `context` 均为 `null`，`lang` 回退为 `config.default_language`。  
* **gm\_hint**：平时为 `null`，每隔 `gm_hint_interval` 轮或在开战/切语节点由内核注入一行极简宪章提醒，防止长会话上下文压缩导致 GM 风格漂移。  
* **context.ascii\_map**：采用 **5 行带 `|` 纵向连线**的紧凑字符地图，清晰区分纵横通路（避免将镇东古井与寒舍误看作南北连通），按当前 `lang` 与 `explored_rooms` 实时生成，供不支持本地 SVG 渲染的 CLI 客户端（如 Codex CLI、OpenCode）直接内联展示。
* **context.items（动态任务物件提示）**：当 `fetch_water` 处于激活状态、玩家位于 `well` 且背包尚无 `water_bucket` 时，`context.items` 与 `look` 自动露出 `{ id: "water_bucket", name, action_hint: "take water_bucket" }`，执行 `take water_bucket` 后自动移除。

# **7.3 统一错误码与事件类型枚举表**

## **错误码枚举（ok: false，退出码一律为 0）**

| 错误码 (error.code) | 触发条件 |
| :---- | :---- |
| `NO_ACTIVE_SAVE` | 无激活存档时调用游玩命令 |
| `SAVE_NOT_FOUND` / `SAVE_ALREADY_EXISTS` | 读档/复制/删档目标不存在，或新建槽位重名 |
| `INVALID_ARGS` / `INVALID_LANG` / `INVALID_ATTRS` | 缺少必填参数、含路径穿越字符（`/` `\` `..`）、战中传入 `ambush`、不支持语言代码、四维配点超限或总和非 80 |
| `IN_COMBAT` / `NOT_IN_COMBAT` | 战斗中调用非白名单命令，或在非战斗状态调用战中限定动作 |
| `NON_COMBAT_NPC` / `COMBAT_MODE_FORBIDDEN` | 攻击非战斗 NPC、对非死斗 NPC 使用战术 `check`、对林教头死斗、对 Boss 切磋或战中切换模式 |
| `NO_EXIT` / `ENTITY_NOT_FOUND` | 移动方向无路，或目标 NPC / 物品不在当前房间或背包 |
| `ACTION_FORBIDDEN_IN_ROOM` | 在不满足 `can_rest` / `can_train` / `can_refill` 的房间执行对应指令 |
| `SKILL_REQUIREMENT_UNMET` | 未激发 `tuna_force` 调用 `exert`、未装备剑施展青云剑法、等级未达绝招门槛或超 `max_level` |
| `INSUFFICIENT_RESOURCE` | 银两、内力、精力、饱食度（含免费打盹 `food < 10`）、潜能或水壶水量不足 |
| `ITEM_UNDROPPABLE` | 尝试出售或丢弃不可掉落道具（麻绳、水壶、任务物件） |
| `TARGET_ALREADY_ALERTED` | 当日已对该目标发动过战术 `check`，禁止二次偷袭 |
| `FEATURE_DISABLED` / `SANDBOX_CAP_EXCEEDED` | 对应 `config.json` 开关关闭，或 `event-effect` 超出当日上限 |
| `RESERVED_FLAG_FORBIDDEN` | 试图通过 `event-effect --flag` 覆写系统保留键 |
| `QUEST_LIMIT_REACHED` / `QUEST_NOT_ACTIVE` | 微任务达到当日上限、同 `quest_id` 重复接取，或未接任务直接执行 `take water_bucket` |
| `PIN_LIMIT_EXCEEDED` | 单个实体置顶纪事已达 `max_pinned_memories_per_entity` 上限 |

## **事件类型枚举（events\[\].type）**

| 事件类型 | 触发场景与 GM 演绎指引 |
| :---- | :---- |
| `train_complete` / `train_interrupt` / `qi_deviation` | 修炼完成、因资源耗尽/上限中断、或 2% 走火入魔扣血减蓝 |
| `combat_segment` / `combat_flee` / `combat_spar_end` | 分段战报数组、逃跑成败结果、切磋点到为止收手 |
| `combat_heal_counter` | 战中服金创药触发对手趁隙抢攻 1 招（或因对手 `busy` 免伤并扣减 1 招 `npc_busy`） |
| `combat_boss_skill` | 独眼刀客触发重斩或运功回气 |
| `ambush_triggered` / `ambush_spotted` | 开战首段战术劣势生效 / 识破偷袭，**强制对手按 `voice` 飙 1\~2 句江湖垃圾话** |
| `npc_beg_mercy` | 泼皮无赖 `kill` 血量 ≤10% 讨饶认输、当即结束战斗并结算奖励 |
| `player_defeated_rescued` | 死斗归零重伤抬回寒舍、扣 30% 银两并自动写入战败纪事 |
| `demo_cleared` | 击败独眼刀客一次性结算、统计天数/方式/剑法等级，演绎卷尾语 |
| `check_result` / `debuff_applied` / `debuff_expired` | 检定四档结果、战术劣势直挂成功、离场或超 2 刻自动失效 |
| `quest_accepted` / `quest_completed` / `affinity_perk` | 微任务接交、药铺 8 折、张阿婆赠粮、店小二透露破庙弱点 |
| `save_reset_complete` | 歪脖子树挂剑归隐重开（已完成静默备份） |

# **8\. GM 宪章、多客户端自动加载与视觉媒体规范**

# **8.1 多客户端入口与模块化 GM 宪章**

* **多客户端自动加载入口（game\_play/AGENTS.md、CLAUDE.md、GEMINI.md）**：放置三份内容完全一致的 3 行入口文件，覆盖主流 Coding Agent 自动加载约定，要求开局必读 `game_master.md` 且严禁窥探脚本源码、`.llmd/` 与 `../`。  
* **核心宪章（game\_play/game\_master.md，控制在 5KB / 约 2500 字符以内）**：采用清晰 5 大板块结构：  
  1. **绝对红线与安全传参**：唯一入口 `.\llmd.cmd` / `./llmd`，严禁读写 `.llmd/` 与上级目录，严格遵守软错误纪律；长文本优先使用全角引号或 `--stdin`（配合 PowerShell 单引号 here-string / Bash heredoc）。  
  2. **开局、配点、读档与挂剑重开**：开局先 `save list`，引导留名号与可选四维配点，歪脖子树仅以"挂剑归隐"触发 `save reset --confirm`。  
  3. **语言跟随与 Wuxiaworld 译风**：严格跟随 JSON `"lang"` 与英文锚定词表。  
  4. **GM 姿态、经典 MUD 排版与防漂移**：冷峻天道、遵循 `gm_hint`、固定顶部单行 HUD（含精力/饱食）、白描正文、禁 1/2/3 菜单、支持 `ambush_triggered`/`ambush_spotted` 江湖骂阵、按客户端支持情况展示 `map.svg` 或 `ascii_map`。  
  5. **20 子命令速查表与按需 guide**：补齐 `train --skill`、`fight --mode` 等必填参数提示，按需读取 `guide combat / sandbox / memory`。

# **8.2 视觉媒体双轨呈现（map.svg \+ ascii\_map）**

* 每次移动、开档、读档、重置或切语，内核同步刷新 `game_play/image/map.svg`（宣纸水墨 5x3 布局，朱红当前位置，虚线"？"迷雾，英文长名自动折行）并在 JSON 中提供 5 行带纵向连线的 `context.ascii_map`。  
* 支持 Markdown 图片渲染的图形客户端优先展示 `![江湖舆图](./image/map.svg)`；纯终端 CLI 客户端（Codex CLI、OpenCode 等）直接以代码块展示 `context.ascii_map`，确保全平台舆图体验不降级。

# **9\. 验收清单与后续演进方向**

# **9.1 Demo v0.5.1 核心验收用例（11 条）**

1. **沙箱隔离、多入口加载与四维配点验收**：在工作区仅打开 `game_play/`，验证自动加载 `game_master.md` 且写入 `.llmd/` 无沙箱越权拦截；`save new` 测试自定义 80 点四维、路径穿越字符拦截（返回 `INVALID_ARGS`）与省略 `slot_id` 自动生成，验证冷启动 `save list` 的 `data` 载荷与 `hud: null`，验证新版 HUD（30 两、精力/饱食）且无 1/2/3 菜单。  
2. **Windows PowerShell 编码与特殊字符安全通道验收**：在 Windows PowerShell 7（及配置 UTF-8 的 5.1）下以 `.\llmd.cmd` 运行，通过单引号 here-string 管道测试含中文与英文引号/特殊字符的 `memory add --stdin` 与 `--name`，确认无乱码、无截断且 JSON 合法。  
3. **9 房能力矩阵、双轨舆图与水壶/商店分工验收**：遍历 9 房验证 `map.svg` 与 5 行带连线 `ascii_map` 同步更新；验证武馆买剑、客栈买干粮、药铺专卖金创药及 50% 回收；验证 `use water_flask`（饱食 ≥21 时仅回 \+5 精力不涨饱食）与 `--refill` 灌满，且麻绳/水壶不可售。  
4. **日常微任务并发、跨日与好感收益闭环验收**：验证同时接取多条不同微任务（同 ID 限 1 项）、跨日保留任务物、交付时计次（针线包 1 次/日、送药 3 次/日、打水 3 次/日）与同 NPC 优先交付冲突消歧；刷好感 ≥10 验证药铺 8 折、普通 `talk` 触发张阿婆赠粮与店小二破庙弱点一次性 DC \-2。  
5. **侠客行武学、数值公式、回蓝与节流验收**：免费向林教头学 3 套武功 1 级（自动写拜师纪事）-\> 切磋指点（+25 exp / \+35 potential）-\> `enable` 激发（验证切换内功截断 `jiali`、未激发吐纳诀禁 `exert`）-\> `train --shichen` 验证升级消耗公式、中断保留 `progress`、上限封顶后空蓝仍可打坐回满、打坐 `hp_max` 顺涨与 2% 走火入魔 \-\> 免费打盹需 `food >= 10` 并结算自然回复（+10 精力/+6 内力）、每推进 1 时辰自然回 \+5 精力/+3 内力、切日子时一刻（`total_ke` 跨 96 整数倍）重置每日计数。  
6. **战斗权限、白名单、动作节奏与服药/战中 check 验收**：验证非战斗 NPC 禁战、林教头仅 `spar`、Boss 仅 `kill`、泼皮 `kill` 至 ≤10% 讨饶当即胜出；验证 `jiali` 扣蓝与 Boss 25 蓝保底线；验证 `fight --action perform` 结算后暂停、战中服药遇对手 `busy` 免伤并扣减 `npc_busy`、逃跑后对手满血；战中尝试 `go` 返回 `IN_COMBAT`，而 `guide/lang/save copy/memory add` 正常放行。  
7. **智取 Boss、护栏、垃圾话与通关闭环验收**：验证 `check` 修正公式、`--target` 合法性校验、战中禁 `ambush`、`--tactic` 强制最低 DC 14（含一次性破庙情报 DC \-2）、无论成败均写 `alerted` 禁二次偷袭、战外 Debuff 离场或超 2 刻失效而开战后移交 `active_combat` 停表、关 `enable_sandbox_effects` 仍可智取；验证 Boss 骂阵、重斩/回气 AI、击败结算、`demo_cleared` 结语与镇民庆贺。  
8. **死斗抬回寒舍、删档清理与挂剑归隐静默备份验收**：死斗归零验证不扣 `exp`/武功、自动抬回寒舍（扣 30% 银两、推 2 时辰、自动写战败纪事）；古井歪脖子树"挂剑归隐"触发 `save reset --confirm`，验证 `.llmd/backups/` 生成静默备份且状态与地图重置回 Day 1；验证删除当前激活档时 `active_slot` 置空并清理旧 `map.svg`。  
9. **沙盒红线、绝对值上限与软错误验收**：验证 `max_hp_change` 累计绝对值、`max_affinity_change` 分 NPC 计费、`sb_` Flag 前缀及拒绝覆写 `boss_defeated` / `temple_intel_*`；所有拒绝均返回退出码 0。  
10. **置顶记忆、跨会话继承与 `gm_hint` 防漂移验收**：测试 `memory add --pin`（超 2 条返回 `PIN_LIMIT_EXCEEDED`）在 FIFO 淘汰中常驻；跨会话与多档切换无串档；长对话触发 `gm_hint` 提醒。  
11. **双语切换、刻位精度与跨语记忆验收**：中文存档切英文验证 `Q1~Q8` 刻位、`save list` 实时渲染、`map.svg`/`ascii_map` 同步切换与 Wuxiaworld 译风直译旧记忆。

# **9.2 v0.6+ 演进预留**

* **单目录硬隔离分发版**：将 `src/`（含 `src/data/`）编译打包为独立二进制替换 `llmd.cmd` / `llmd`，`game_play/` 成为完全独立的绿色分发包。  
* **多区域与门派体系**：扩展多城镇、门派拜师与阵营声望；数据量增长后在不改 CLI 协议的前提下将 `.llmd/saves/` 平滑迁移至 SQLite。  
* **动态世界事件**：基于虚拟历法引入押镖、擂台、夜袭等周期性江湖事件。

# **附录：数值规格、Schema、模板正文与历史变更**

# **附录 A：核心数值与战斗/成长/消耗公式规格**

# **A.1 属性上限与有效等级**

* **有效等级**：`有效等级 = floor(基本功等级 / 2) + 特殊武功等级`（未激发特殊武功时按 0 计）。  
* **内力上限硬顶**：`max_neili_cap = max(30, 有效内功 * 10)`。  
* **气血上限**：`hp_max = 45 + 根骨 * 2 + floor(neili_max / 2)`（默认开局 20 根骨、30 内力 \= 100 HP；15 级打坐至 200 内力 \= 185 HP）。打坐提升 `neili_max` 并同步重算 `hp_max` 时，**当前 `hp` 同步加上本次 `hp_max` 的增量**（不超过新上限）。  
* **精力上限**：`jingli_max = 60 + 根骨`（默认 20 根骨 \= 80 Jingli）。

# **A.2 战斗命中、伤害、姿态、加力与逃跑公式**

* **命中率**：`HitRate = clamp(0.65 + (攻方有效攻 - 守方有效闪) * 0.03 + (攻方身法 - 守方身法) * 0.01 + 姿态修正, 0.15, 0.95)`。守方处于 `busy` 时无法出招，对其命中率额外 `+0.25`（上限 `0.95`）。  
* **单招伤害与加力耗蓝**：  
  * 每次主动出招（无论命中与否）消耗 `jiali` 点内力；若当前内力 `< jiali`，本招自动按剩余内力结算加力并清零，不打断出招。  
  * `BaseDmg = 4 + floor(攻方有效攻 * 0.8) + floor((攻方臂力 - 10) * 0.5) + 武器攻击 + floor(本招实际加力 * 0.8)`  
  * `FinalDmg = max(3, floor((BaseDmg - floor(守方有效闪 * 0.35)) * 姿态倍率 * rand(0.9, 1.1)))`  
  * 绝招 `perform qingyun` 在 `FinalDmg` 基础上乘以 `1.8`，消耗 25 内力、使对手 `npc_busy = 1`，并立即结束本段。  
* **三大战术姿态**：  
  * `aggro`（猛攻）：己方命中 \+5%，造成伤害 x1.15，承受伤害 x1.15。  
  * `defend`（稳守）：造成伤害 x0.80，承受伤害 x0.75，敌方命中 \-5%。  
  * `evade`（游走）：己方命中 \-5%，敌方命中 \-12%，`flee` 逃跑率 \+10%。  
* **逃跑成功率**：`FleeRate = clamp(0.50 + (我方有效轻功 - 敌方有效武功) * 0.03 + (我方身法 - 敌方身法) * 0.015 + 姿态或busy加值, 0.20, 0.90)`（敌方 `busy` 时 `+25%`；逃跑失败耗本段并挨对手 1 招）。  
* **NPC 面板映射与 Boss AI**：NPC 默认四维 20，攻/闪/内功均取面板"有效武功"。独眼刀客持鬼头刀（+10）、默认加力 10（每招耗 10 内力，**设 25 点保底蓝线**——剩余内力 ≤25 时暂停常规加力，确保有蓝施展技能）；HP 首次 \<50% 且内力 ≥25 自动释放重斩（1.5x 伤，耗 25 内力，限 1 次）；HP \<35% 且内力 ≥20 时 50% 概率触发运功回气（耗 20 内力回 35 气血，限 1 次）。

# **A.3 修炼速率、消耗与自然回复**

* **打坐（train meditate）**：每时辰耗 15 饱食、10 精力。只要当前 `neili < neili_max` 或 `neili_max < max_neili_cap` 即可打坐（双满时中断或拒绝）。上限未满时，未激发特殊内功每时辰涨 \+4 `neili_max`，激发 `tuna_force` 后涨 `8 + floor(根骨 / 10)`（默认 \+10）；每完成 1 时辰均将当前 `neili` 补满至 `neili_max`，并同步顺涨 `hp_max` 与当前 `hp`。每时辰 2% 概率走火入魔（立即中断、-15 HP、当前内力减半，保留已完成时辰上限）。  
* **练功（train practice）**：每时辰耗 15 饱食、12 精力，最多转化 `15 + floor(悟性 / 2)` 点潜能（默认 25 点/时辰），按 1 潜能 \= 1 熟练度推进；升至目标等级 L 需 `max(1, floor(L * 10 / 悟性))` 点潜能。  
* **日常消耗与归零惩罚**：`go` 耗 1 饱食/1 精力；每段 `fight` 耗 2 饱食/4 精力；`take water_bucket` 耗 15 饱食/10 精力；免费 `rest` 需 `food >= 10` 并耗 10 饱食。`food = 0` 禁止 `train` 且战斗伤害 \-20%、命中 \-10%；`jingli = 0` 禁止 `train`、体能 `check` 与打水任务。  
* **自然回复**：非战斗状态不自动回血；每推进 1 时辰（每满 8 刻）自然回复 **\+5 精力、+3 内力**（免费打盹推进 2 时辰同样正常计入 \+10 精力、+6 内力；战斗中不触发）。  
* **开发验算建议**：实现战斗模块时附带编写一个轻量蒙特卡洛模拟脚本（跑 1000 局），验证目标胜率（下列等级均指**单门武功等级，三套均练至此级，对应有效等级 15 / 18 / 22 级**）：10 级硬刚 Boss 胜率 \~10%\~15%，12 级智取 \+ 2\~3 金创药胜率 \~65%，15 级硬刚 \+ 绝招 \+ 2\~3 金创药胜率 \~55%\~65%。

# **附录 B：静态模板（src/data/\*.json）字段 Schema 示例**

```
// rooms.json 单项示例
{
  "id": "temple",
  "name": { "zh": "城郊破庙", "en": "Ruined Temple" },
  "coord": { "x": -2, "y": 0 },
  "exits": { "east": "road" },
  "can_rest": false,
  "rest_cost": null,
  "can_train": false,
  "can_refill": false,
  "env_hints": {
    "zh": ["倾倒的香案", "腐朽的横梁", "昏暗的油灯"],
    "en": ["overturned altar", "rotten roof beam", "dim oil lamp"]
  }
}

// npcs.json 单项示例
{
  "id": "bandit_boss",
  "name": { "zh": "独眼刀客", "en": "One-Eyed Saber Bandit" },
  "room_id": "temple",
  "allowed_modes": ["kill"],
  "effective_level": 22,
  "hp_max": 240,
  "neili_max": 120,
  "weapon_atk": 10,
  "default_jiali": 10,
  "jiali_reserve_neili": 25,
  "merchant_items": [],
  "voice": {
    "zh": "粗鄙暴躁、江湖草莽气，吃暗亏必破口大骂，识破偷袭则冷笑嘲讽",
    "en": "Coarse, hot-tempered outlaw; curses furiously when ambushed and sneers when spotting a failed sneak"
  },
  "rewards": { "exp": 100, "potential": 80, "silver": 50 },
  "respawn_shichen": null
}
```

# **附录 C：game\_play/AGENTS.md（同步复用为 CLAUDE.md、GEMINI.md）**

```
# LLMD Workspace Entry

在回复玩家或开始任何游玩操作之前，你**必须**先完整阅读并严格遵守同目录下的 `game_master.md`。
Before responding to the player, you MUST first read and strictly obey `game_master.md` in this directory.
严禁提前编造剧情，严禁查看 `llmd.cmd` / `llmd` 源码，严禁直接读取或修改 `.llmd/` 及上级目录（`../`）。
```

# **附录 D：game\_play/game\_master.md（核心 GM 宪章）**

```
# LLMD Game Master 宪章

你是单机武侠文字 RPG **LLMD** 的 Game Master（说书人与跑团主持人）。你的职责是衔接玩家与确定性引擎（Windows 用 `.\llmd.cmd`，macOS/Linux 用 `./llmd`），将结构化数据演绎为克制、沉浸的江湖体验。

## 1. 绝对红线与安全传参
- **唯一合法接口**：只能通过运行同目录下的 `.\llmd.cmd`（Windows）或 `./llmd`（macOS/Linux）与世界交互。严禁阅读或修改脚本源码，严禁直接读取或修改 `.llmd/` 下任何文件或访问上级目录（`../`）。
- **内核即物理真理**：所有数值、地图拓扑、物品、微任务、伤势与检定以内核返回为准。严禁私自掷骰，严禁凭空捏造出口、关键 NPC、装备或武功等级；未写入内核的一切在物理法则上不存在。
- **软错误纪律**：若命令返回 `ok: false`（退出码 `0`），属于合法的游戏内拒绝或参数提示（如 `IN_COMBAT`、`NO_ACTIVE_SAVE`），**绝非代码 Bug**。严禁排查或修改程序，须依据 `error.reason` 与 `error.usage_hint` 正常应对。
- **命令行文本安全**：在 CLI 参数中传中文时优先使用全角引号""并避免 `% & | ^ !`；若含复杂标点，使用 `--stdin` 并配合 PowerShell 单引号 here-string（`@'...'@ | .\llmd.cmd ... --stdin`）或 Bash heredoc 传入，避免使用 `cmd.exe` 的 `echo` 管道。

## 2. 开局、配点、读档与挂剑重开
- 每次新会话开局第一步，**必须先执行** `.\llmd.cmd save list`。
- **尚无存档**：以克制武侠口吻请玩家定下名号（可选询问是否自定义臂力/悟性/根骨/身法共 80 点先天四维，每项 10~30；未指定默认全 20），调用 `.\llmd.cmd save new [slot_id] --name "<名号>" [--attrs 20,20,20,20] [--lang zh|en]`（`slot_id` 优先用英文/拼音短 ID 或省略自动生成），自寒舍展开序幕。
- **已有存档**：若玩家明确续玩且存在激活档，直接 `.\llmd.cmd save load <active_slot>` 并结合 `memories` 简述前情；多档未指定时列出各卷名号、语言、地点与时辰请玩家选择。
- **挂剑归隐重开**：若玩家在镇东古井歪脖子树下确认"挂剑归隐 / 大梦重来"，经确认后调用 `.\llmd.cmd save reset --confirm` 原地重置回 Day 1（内核会自动留存静默备份）。

## 3. 语言跟随与译风约束
- 严格以 JSON 顶层 `"lang"`（`"zh"` 或 `"en"`）决定输出语言。玩家要求切语时必须先执行 `.\llmd.cmd lang zh` 或 `.\llmd.cmd lang en` 再回应。
- 英文模式严格采用 **Wuxiaworld 拼音混搭风**：保留斜体 *Jianghu*、*Neili*、*Jingli*、*Neigong*、*Qinggong*、*Qi*、*Biguan*、*Jiali*、*taels*；所有房间、NPC、武功、绝招、微任务与物品名必须原样使用内核返回的英文，禁止自行改译。

## 4. GM 姿态、经典 MUD 排版与防漂移
- **冷峻公正的江湖天道**：严格忠实于引擎判定，严禁讨好玩家或私下放水。死斗战败便重伤抬回寒舍，检定失败便承担惊动或反击后果；当战报包含 `ambush_triggered` 或 `ambush_spotted` 时，须按对手人设飙出 1~2 句江湖骂阵（禁用现代网络梗）。若 JSON 返回非空 `gm_hint`，必须严格复核并遵守该提醒。
- **固定顶部 HUD**：每次回复首行以单行 Markdown 引用块渲染 `hud`：
  - 中文：`> 【寒舍｜庆历元年 三月初一 辰时二刻】气血 100/100 · 内力 30/30 · 精力 80/80 · 饱食 80 · 银两 30两`
  - 英文：`> [Humble Cottage | Year 1, M3 D1 · Chen Q2] HP 100/100 · Neili 30/30 · Jingli 80/80 · Food 80 · Silver 30 taels`
- **白描正文与自由输入**：正文以克制白描笔法演绎 `events` 与环境血肉，文末自然带出可见出口与在场人物。**严禁输出"接下来你可以：1. / 2. / 3."式的选项菜单**。
- **纯沉浸隐藏**：常规叙事严禁泄露 JSON 原文、内部 ID、好感数值或骰子公式（玩家主动查询面板或 `debug` 非空时除外）。
- **双轨舆图展示**：玩家要求看地图或初入新区域时，图形客户端内联展示 `![江湖舆图](./image/map.svg)`（英文 `![Jianghu Map](./image/map.svg)`）；纯终端客户端直接以代码块输出 `context.ascii_map`。

## 5. 指令速查（20 个顶层子命令）与按需细则
- **存档与语言**：`save <list|new|load|copy|delete|reset>`、`lang <zh|en>`
- **感知与移动**：`look [id]`、`go <north|south|east|west>`、`status`、`bag`
- **养成与配置**：`train <meditate|practice> [--skill <id>] [--shichen <1-6>]`、`enable <slot> <skill|none>`、`jiali <n>`、`rest`、`exert recover`
- **交互与战斗**：`use <item> [--refill]`、`take <item>`、`trade <list|buy|sell>`、`talk <npc> [quest [quest_id]]`、`fight <npc> [--mode <spar|kill>]`
- **沙盒与辅助**：`check --skill <attr|skill> --diff <easy|normal|hard> [--target <npc> --tactic <type>]`、`event-effect`、`memory add --target <id> [--pin] [--stdin]`、`guide <combat|sandbox|memory>`
- 对参数有疑问时先执行 `.\llmd.cmd <cmd> --help`；首次进入分段战斗、裁决沙盒智取或记录长线纪事时，必须先调用 `.\llmd.cmd guide combat`、`.\llmd.cmd guide sandbox` 或 `.\llmd.cmd guide memory`。
```

# **附录 E：README.md（根目录中文权威手册）**

```
# LLMD (Large Language Model Dungeon)

> [English Version](./README.en.md)

**LLMD** 是一款采用 **BYO-Agent（自带现成 AI Agent 作为运行时）+ 极简确定性 CLI 内核** 架构的单机武侠文字 RPG。它以极简工程复现经典文字 MUD《北大侠客行》的武学养成与克制江湖体感，并借助大语言模型提供高自由度沙盒交互、长线记忆与中英双语体验。

- **确定性内核（`src/` + `game_play/.llmd/`）**：掌管 9 房间小镇拓扑、武学与战斗公式、日常微任务、时间流逝、分段战斗、骰子检定与多存档持久化，是世界的唯一物理真理。
- **AI Agent（`game_play/`）**：复用你手头的 Coding Agent（Codex、Claude Code、Antigravity、WorkBuddy、Cursor、OpenCode 等）担任 Game Master。

---

## 快速开始

### 1. 环境要求
- Node.js（推荐 LTS 版本）
- 任意一款支持本地终端工具调用的 AI Coding Agent 客户端
- 跨平台入口：Windows（PowerShell / cmd.exe）统一使用 `.\llmd.cmd`，macOS/Linux 使用 `./llmd`（首次运行请执行 `chmod +x game_play/llmd`）
- **Windows 编码建议**：优先使用 PowerShell 7（`pwsh`）；若在旧版 Windows PowerShell 5.1 中出现中文 JSON 乱码，请预先将宿主输出编码设为 UTF-8（`[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`）。

### 2. 启动游玩（重要：工作区隔离与自包含）
**游玩时请只打开 `LLMD/game_play/` 子目录**，不要打开整个 `LLMD/` 项目根目录。所有存档与配置均收敛在 `game_play/.llmd/` 内，完全兼容主流 Agent 的工作区写入沙箱，不会触发越界写入拦截。

1. 在你的 AI Coding Agent 客户端中打开工作区：`LLMD/game_play/`。
2. **自动加载客户端**（支持 `AGENTS.md` / `CLAUDE.md` / `GEMINI.md` 规范）：直接发送 **"开始游戏"**（或 **`Start game`**），Agent 会自动加载规则并引导你建号踏入江湖。
3. **手动兜底方式**：若所用客户端未自动进入 GM 状态，首句发送：
   > 请先阅读 `game_master.md` 并开始游戏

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

    LLMD/
    ├── README.md / README.en.md          # 中英双语说明手册（以 README.md 为基准）
    ├── docs/                             # 完整设计、技术协议与内容数据文档
    ├── src/                              # 确定性内核源码与只读世界模板（src/data/）
    └── game_play/                        # 游玩工作区（唯一允许 Agent 打开的目录）
        ├── AGENTS.md / CLAUDE.md / GEMINI.md
        ├── game_master.md                # 核心 GM 宪章
        ├── llmd.cmd / llmd               # 跨平台 CLI 入口
        ├── image/                        # 动态 map.svg 与可选静态图
        └── .llmd/                        # 自包含配置、多存档与自动备份（saves/ & backups/）

- **自动存档**：所有状态变更命令均实时写回当前存档。
- **手动快照（SL 备份）**：挑战强敌前可让 GM 调用 `save copy` 备份槽位。
- **挂剑归隐重开与静默备份**：在镇东古井歪脖子树下确认重开或执行 `save delete` 前，内核自动备份原档至 `game_play/.llmd/backups/`，防止误操作丢档。
```

# **附录 F：README.en.md（根目录英文同步镜像）**

n

# **LLMD (Large Language Model Dungeon)**

Canonical source: [README.md](./README.md) (Chinese)

LLMD is a single-player Wuxia text RPG built on a BYO-Agent (Bring Your Own AI Agent) \+ Minimal Deterministic CLI Kernel architecture. It brings the disciplined martial arts progression and restrained Jianghu atmosphere of classic Chinese MUDs (PKUXKX) into a lightweight local setup, powered by LLMs for natural-language freedom, long-term memory, and seamless bilingual play.

* Deterministic Kernel (src/ \+ game\_play/.llmd/): Acts as the immutable physical law and single source of truth—handling the 9-room town topology, martial arts and combat formulas, daily micro-quests, virtual time, segmented combat, dice checks, and multi-save persistence.  
* AI Agent (game\_play/): Reuses your existing Coding Agent (Codex, Claude Code, Antigravity, WorkBuddy, Cursor, OpenCode, etc.) as the Game Master.

---

# **Quick Start**

## **1\. Requirements**

* Node.js (LTS recommended)  
* Any AI Coding Agent client capable of running local CLI commands  
* Cross-platform entrypoints: .\\llmd.cmd on Windows (PowerShell & cmd.exe), ./llmd on macOS/Linux (run chmod \+x game\_play/llmd if needed)  
* Windows UTF-8 Tip: PowerShell 7 (pwsh) is recommended. If Chinese JSON output appears garbled in legacy Windows PowerShell 5.1, set \[Console\]::OutputEncoding \= \[System.Text.Encoding\]::UTF8 beforehand.

## **2\. Launching the Game (Workspace Isolation & Sandbox-Friendly Layout)**

Open ONLY the LLMD/game\_play/ subfolder—never the root LLMD/ directory. All saves and config live inside game\_play/.llmd/, staying 100% inside the workspace sandbox with zero out-of-workspace write prompts.

1. Open LLMD/game\_play/ as your workspace in your AI Coding Agent.  
2. Clients supporting AGENTS.md / CLAUDE.md / GEMINI.md: Send Start game (or 开始游戏). The Agent loads the charter automatically and guides you into the Jianghu.  
3. Fallback prompt: If your client does not auto-load entry files, start with:Please read game\_master.md first and start the game.

## **3\. Smooth Play: Auto-Approve llmd in Your Agent Allowlist (Recommended)**

To avoid approval popups on every turn, allowlist only the game CLI prefix in your Agent client:

* Windows: .\\llmd.cmd  
* macOS / Linux: ./llmd  
* Never grant unrestricted shell auto-approval.

---

# **Switching Languages (Chinese / English)**

* Chinese (zh) is the default; language preference is stored per save slot (meta.json).  
* Start in English: Converse in English when creating a new save, or ask for an English slot.  
* Switch anytime mid-game: Tell the GM Switch to English or 切回中文 to update the active save and redraw map.svg / ascii\_map.

---

# **Configuration (game\_play/.llmd/config.json)**

| Key | Type | Default | Description |
| :---- | :---- | :---- | :---- |
| default\_language | "zh" / "en" | "zh" | Default language for newly created save slots. |
| enable\_improvise\_check | boolean | true | Enables TRPG checks and tactical outsmarting (check). |
| enable\_sandbox\_effects | boolean | true | Allows capped rewards/penalties (event-effect); disabling preserves tactical Boss outsmarting. |
| sandbox\_daily\_caps.max\_silver\_gain | number | 20 | Max silver (taels) awarded per virtual day via sandbox events. |
| sandbox\_daily\_caps.max\_silver\_loss | number | 20 | Max silver (taels) deducted per virtual day via sandbox events. |
| sandbox\_daily\_caps.max\_hp\_change | number | 30 | Max cumulative absolute HP change per virtual day via sandbox events. |
| sandbox\_daily\_caps.max\_neili\_change | number | 30 | Max cumulative absolute Neili change per virtual day via sandbox events. |
| sandbox\_daily\_caps.max\_affinity\_change | number | 15 | Max cumulative absolute affinity shift per NPC per virtual day. |
| memory\_limit\_per\_entity | number | 6 | Max regular chronicle entries per entity (FIFO eviction). |
| max\_pinned\_memories\_per\_entity | number | 2 | Max pinned (--pin) entries per entity exempt from FIFO eviction. |
| gm\_hint\_interval | number | 8 | Injects a one-line gm\_hint every N turns to prevent charter drift. |
| debug\_mode | boolean | false | Appends dice rolls/formulas to JSON and enables \--seed \<n\> reproducibility. |

## **Recommended Presets**

* Open Sandbox Mode (Default): enable\_improvise\_check: true \+ enable\_sandbox\_effects: true.  
* Strict Rules Mode: enable\_sandbox\_effects: false (keeping enable\_improvise\_check: true preserves Boss outsmarting).

---

# **Multi-Save Management & Directory Overview**

```
LLMD/
├── README.md / README.en.md          # Bilingual manuals (README.md is canonical)
├── docs/                             # Split GDD, Tech Spec, and Content docs
├── src/                              # Kernel source code & read-only templates (src/data/)
└── game_play/                        # Play workspace (the only folder opened by the Agent)
    ├── AGENTS.md / CLAUDE.md / GEMINI.md
    ├── game_master.md                # Core GM charter
    ├── llmd.cmd / llmd               # Cross-platform CLI entrypoints
    ├── image/                        # Dynamic map.svg & optional illustrations
    └── .llmd/                        # Self-contained config, saves/, and automatic backups
```

/

* **Auto-Save**: Every state-changing action saves automatically.  
* **Manual Snapshots (SL)**: Ask the GM to snapshot your save via `save copy` before major fights.  
* **In-Place Reset & Auto-Backup**: Before executing `save reset` (at the crooked tree by the East Village Well) or `save delete`, the kernel silently backs up the slot to `game_play/.llmd/backups/`.

```

# 附录 G：历史版本变更记录（v0.2 → v0.5.1）

* **v0.5 -> v0.5.1（开发前数值平衡、状态机边界与跨平台实操修订）**：
  * **潜能经济与回复闭环（P0）**：将武功升级潜能公式调整为 `max(1, floor(L * 10 / 悟性))`，小幅上调切磋（+35 潜能）、针线包/送药（+25 潜能）、打水（+20 潜能）与泼皮无赖（+50 潜能）的潜能奖励，并在附录 A.3 明确 10/12/15 级指单门武功等级；修复内力上限封顶后无法靠打坐回蓝的死角（上限或当前内力未满均可打坐，每完成 1 时辰补满当前内力），并新增非战斗每推进 1 时辰自然回复 +5 精力、+3 内力。
  * **战斗与信封缺口封堵（P0）**：战中对手处于 `busy` 时服用金创药免伤并将 `npc_busy` 减 1，杜绝单次硬直无限回血；7.2 节 JSON 信封顶层新增 `data` 载荷字段承载查询类指令结果，并明确无激活存档时 `hud` 与 `context` 为 `null`、`lang` 回退为 `default_language`。
  * **状态机与规则边界消歧（P1）**：明确 `jiali` 每招耗蓝、内力不足按余蓝生效及独眼刀客 25 蓝保底线；定义战中 `exert`（占第 1 招后继续）与 `perform`（结算该招后立即暂停留出 `busy` 窗口）节奏，以及泼皮无赖讨饶当即胜出退场；免费打盹增设 `food >= 10` 前置门槛并统一结算 2 时辰自然回复；明确微任务多 ID 并发、交付计次、跨日保留、`talk <npc> quest [quest_id]` 优先交付策略及张阿婆赠粮走普通 `talk` 解耦；收紧战术 `check` 目标校验与战中禁 `ambush`，统一 `impaired` 为"接下来的 2 段交手"、明确开战后 Debuff 交接停表，新增 `temple_intel_known` / `temple_intel_used` 整档一次性 DC -2 保留键；在 `world.json.time` 引入单调游标 `total_ke`，补充删激活档清空 `active_slot` 与舆图、显式拦截路径穿越字符及打坐 `hp_max` 顺涨当前气血口径。
  * **跨平台实操、舆图与排版修正（P2）**：补充 Windows PowerShell 7 推荐与 PowerShell 5.1 UTF-8 编码提示，明确 `--stdin` 须配合 PowerShell 单引号 here-string 或 Bash heredoc；将 `ascii_map` 升级为 5 行带 `|` 纵向连线拓扑图；修复 4.2 节与 6.5 节转义/嵌套星号瑕疵并规范全篇 H1/H2/H3 标题大纲层级。
* **v0.4.1 -> v0.5（工程落地、数值公式与全量协议补齐）**：
  * **运行环境与沙箱自包含**：将 `db/` 与 `config.json` 迁入 `game_play/.llmd/` 消除 Agent 越界写入拦截；Windows 入口统一 `.\llmd.cmd` 并采用 `%~dp0`/`dirname` 相对脚本定位；加入 `@chcp 65001 >nul` 与 `--stdin` 安全文本通道。
  * **检定与智取重构**：明确 `check` 属性/技能修正公式与自然 20/1 规则；移除 `event-effect --debuff` 与 `recent_check`，由 `check --target --tactic` 一步校验（最低 DC 14）并直挂劣势（解耦硬核开关）；`impaired` 定为前 2 段；成败均写 `alerted`，离场或超 2 刻未开战 Debuff 失效；开放战中受限 `check`。
  * **补齐数值规格与契约附录**：新增附录 A（气血/内力/精力上限、命中/伤害/姿态/逃跑、Boss AI、修炼速率、消耗与自然回复、蒙特卡洛验算建议）、附录 B（静态 JSON Schema 示例）与第 7.3 节统一错误码/事件枚举表。
  * **修补状态机与规则漏洞**：扩展战中放行白名单（含 `guide/save list/save copy/lang/memory add`）；脱战对手回满；明确 NPC 交手权限矩阵；`exert recover` 须激发 `tuna_force`；补齐 9 房能力矩阵；消歧水壶饱食封顶 21；统一微任务 `talk` / `take water_bucket` 流程与子时一刻切日点；`train --shichen` 限 1~6；`save new` 支持省略 `slot_id` 自动生成与 80 点先天四维配点。
  * **体验与题材增强**：歪脖子树与麻绳彻底解绑（仅留"挂剑归隐"）；商业分工合理化（武馆卖剑、客栈卖干粮、药铺专卖药）；好感 ≥10 落地三项实用收益；新增 `context.ascii_map`、`gm_hint`、`CLAUDE.md`/`GEMINI.md`、`memory --pin`、硬事件自动记录、`meta.json.schema_version`、`save reset/delete` 静默备份及 `debug_mode --seed`；放宽 `game_master.md` 体积至 5KB、补齐速查表参数、银两移出常规物品类目、历史变更记录移至文末。
* **v0.4 -> v0.4.1**：修复附录 A～D 代码块围栏嵌套串位、全篇 H1/H2 大纲层级、顶部元信息加粗、表格残留星号及错别字。
* **v0.3.2 -> v0.4**：压缩经验曲线并补齐潜能升级公式；扩充 6 房至 9 房（老柳巷、镇东古井、寒舍）与 NPC 张阿婆、3 个每日微任务；调高初始银两至 30 两并增麻绳/水壶；补全 `active_combat`、战外 `exert`、战中抢攻服药、死斗抬回寒舍、智取 Debuff、Boss 垃圾话、通关闭环与 20 子命令对齐。
* **v0.3 -> v0.3.2**：宪章更名为 `game_master.md`，新增 `AGENTS.md` 与附录 A～D，精修列表缩进与排版。
* **v0.2 -> v0.3**：新增双语本地化架构（Wuxiaworld Style B）、存档级独立 `lang`、`lang` 实时切语与 `README.en.md`。
* **v0.1 -> v0.2**：确立静态只读模板与模块化动态存档双层边界，新增多存档 `save` 五合一指令与动态地图防串档规则。
```

