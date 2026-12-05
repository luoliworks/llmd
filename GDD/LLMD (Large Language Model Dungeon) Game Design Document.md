# **LLMD (Large Language Model Dungeon) 游戏设计文档 (GDD)**

**文档版本**：v0.7.5（同伴结伴、善恶向性与山河百灵卷双区系统版）  
**更新日期**：2026-12-04  
文档状态：已落地实现（v0.7.5 内核与全部自动化/验收测试通过，持续演进维护）  
核心定位：基于 BYO-Agent（自带现成 AI Agent 作为交互运行时）与极简确定性 CLI 内核的单机文字 RPG（中文默认，支持无缝切换英文，东武侠西玄幻双文化走廊）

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

# **1.4 v0.6.1 版本目标、工程红线与演进路线**

* **v0.6.1 核心目标**：
  1. **两层地图架构**：新增 `src/data/regions.json`，将现有平安镇（扩展至 10 房，新增西大街）无缝归入 `pingan` 区域，并在世界横轴上铺开“东武侠、西玄幻”的五城丝路走廊（平安镇、长安、天元城、君王城、斯卡布罗）。
  2. **四座新城骨架与轻重分层氛围设计**：补齐 47 个新房间（连同平安镇 10 房共 57 房）的坐标、双向出口、能力矩阵、双语 `env_hints` 与 `ambient_hints`；同时在 `src/data/npcs.json` 中投放 **22 名核心市井氛围 NPC**（总计 28 名 NPC），其余约 2/3 的街头闲人作为房间的 `ambient_hints` 供 GM 渲染，兼顾交互质感与零冗余存档状态。
  3. **城际交互、双历法与数据驱动舆图**：新增 `world`、`travel`、`timefmt` 三条顶层 CLI 子命令（20 → 23 条），将 `map.js` 改造为按 `region_id` 过滤的数据驱动渲染器并拆分 `world_map.svg`，实现 `0.5.1 → 0.6.1` 存档平滑迁移与跨城就近复活。
* **v0.6.1 严格工程红线（非目标）**：
  * **零战斗与武学改动**：不修改 `skills.json`、战斗伤害公式、Boss AI、微任务逻辑与单货币底层（继续统一使用 `silver`）。`acceptance.test.js` 中 v0.5.1 的 11 条核心验收用例（T1～T11）必须 100% 保持零行为回归。
  * **氛围 NPC 约束**：v0.6.1 新城投放的 22 名 NPC 均为纯氛围角色（`role: "ambient"`、`allowed_modes: []`、`merchant_items: []`），不提供商店、任务或主线推进。
  * **文档维护约定**：`v0.6.1 ~ v0.6.3` 期间仅更新 `GDD/` 目录下的权威设计文档；`docs/` 低 Token 速查卡片留待 `v0.6.4` 收口时统一同步。
* **后续演进路线**：`v0.6.2`（`skills.json` 泛化、放宽武功上限、长安门派与功能 NPC）→ `v0.6.3`（天元城东西两区功能 NPC 与西方入门斗气/法术）→ `v0.6.4`（官道随机遭遇、区域化 `guides.json`、数值校准与 `docs/` 同步）→ `v0.7.1 / v0.7.2`（君王城与斯卡布罗剧情/势力/Boss 内容填充）。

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
  * 为防止 `cmd.exe` 解析英文双引号 `"` 或 `% & | ^ !` 导致参数截断，凡含自由文本的命令（`memory add`、`save new` 等）均支持 `--stdin` 开关（从标准输入直接读取 UTF-8 文本）；同时在 `game_play/AGENTS.md` 中引导 GM 优先使用中文全角引号""并避免在 CLI 参数中使用上述特殊符号。  
  * **安全传参实操**：使用 `--stdin` 时，Windows 须配合 PowerShell 单引号 here-string（`@'...'@ | .\llmd.cmd ... --stdin`），macOS/Linux 配合 Bash heredoc，避免使用 `cmd.exe` 的 `echo` 管道（`echo` 在进入管道前仍会触发特殊符号解析）。

```
LLMD/                                   # 项目根目录（开发工作区，游玩时对 AI Agent 隔离）
├── AGENTS.md                           # 根目录路由规则（引导游玩指令进入 game_play/，约定开发文档规范）
├── README.md                           # 面向玩家的英中双语快速上手手册（附完整手册链接）
├── README.en.md                        # 英文完整说明手册
├── README.zh.md                        # 中文完整说明手册
├── CHANGELOG.md                        # 版本演进记录（含设计修订与工程实现历史）
├── package.json                        # Node.js 工程配置（零第三方依赖）
├── GDD/                                # 权威设计文档目录（日常维护唯一真理源）
│   ├── README.md                       # 设计文档导航索引
│   ├── LLMD (Large Language Model Dungeon) Game Design Document.md  # 主设计文档
│   ├── Companions_and_Scroll.md        # 同伴结伴、善恶向性与山河百灵卷系统规格
│   └── Formulas_and_Schema.md          # 核心数值公式与静态 Schema 规格（原附录 A / B）
├── docs/                               # 低 Token 精简速查卡片（大版本发布时统一同步）
│   ├── GDD.md                          # 游戏设计、玩法与数值公式速查
│   ├── TECH_SPEC.md                    # CLI 协议、JSON 信封、枚举表与存档 Schema 速查
│   └── CONTENT.md                      # 9 房能力矩阵、NPC、武功、物品与微任务速查
├── src/                                # 确定性内核源码与只读世界模板
│   ├── index.js                        # CLI 主入口与核心模块
│   └── data/                           # 静态只读世界模板（含中英双语硬名词，删档时永不改动）
│       ├── regions.json                # 五城世界拓扑、文化基调、复活点与双向城际路线矩阵
│       ├── rooms.json                  # 57 个房间拓扑、所属区域、坐标、能力矩阵、环境提示与氛围闲人提示
│       ├── skills.json                 # 基本功、特殊武功、双语名称与招式参数
│       ├── npcs.json                   # 54 名 NPC（15 核心功能 + 5 敌对/Boss + 22 氛围 + 12 女伴）模板与双语 voice
│       ├── items.json                  # 15 类常规物品（含 spirit_scroll）与 9 件任务物件属性、价格与双语名称
│       ├── quests.json                 # 日常微任务模板、奖励与每日限次规则
│       └── guides.json                 # guide {topic} 对应的规则细则文本（5 大主题）
├── test/                               # 自动化单元与验收测试套件
└── game_play/                          # 游玩工作区（AI Agent 游玩时唯一允许打开的目录）
    ├── AGENTS.md                       # 核心 GM 宪章与通用 Coding Agent 自动加载入口（单文件双语适配，控制在 8KB / 8192 字节以内）
    ├── CLAUDE.md                       # Claude Code 自动加载桥接入口（@./AGENTS.md 导入）
    ├── GEMINI.md                       # Gemini 客户端自动加载桥接入口（@./AGENTS.md 导入）
    ├── llmd.cmd                        # Windows 平台唯一合法 CLI 入口（PowerShell/cmd 均用 .\llmd.cmd）
    ├── llmd                            # macOS/Linux 平台唯一合法 CLI 可执行入口（./llmd）
    ├── image/                          # 视觉媒体目录
    │   ├── map.svg                     # 当前所在城市的动态局部舆图
    │   └── world_map.svg               # 五城丝路走廊的世界大地图（含邻接迷雾）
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

配置文件位于 `game_play/.llmd/config.json`，供人类玩家或开发者灵活控制默认语言及"严谨规则模式 / 自由沙盒模式"（`game_play/AGENTS.md` 严禁 AI Agent 直接读取或修改 `.llmd/` 下任何文件）：

```
{
  "default_language": "zh",
  "default_time_format": "shichen",
  "enable_improvise_check": true,
  "enable_sandbox_effects": true,
  "sandbox_daily_caps": {
    "max_silver_gain": 20,
    "max_silver_loss": 20,
    "max_hp_change": 30,
    "max_neili_change": 30,
    "max_affinity_gain": 8,
    "max_affinity_loss": 15
  },
  "memory_limit_per_entity": 6,
  "max_pinned_memories_per_entity": 2,
  "gm_hint_interval": 8,
  "debug_mode": false
}
```

* **default\_language**（`"zh"` 或 `"en"`，默认 `"zh"`）：新建存档时的默认游玩语言；局内可随时通过 `lang` 覆写单个存档的语言。  
* **default\_time\_format**（`"shichen"` / `"clock"` / `"auto"`，默认 `"shichen"`）：新建存档与老档迁移时的默认历法显示格式；局内可随时通过 `timefmt` 覆写。  
* **enable\_improvise\_check**（布尔值）：开启/关闭 `check` 通用检定与战术智取指令（关闭时 Boss 智取路径同步关闭，自动回退为传统 MUD 硬刚路线）。  
* **enable\_sandbox\_effects**（布尔值）：开启/关闭 `event-effect` 受控写回指令。因战术劣势挂载已收敛至 `check --target --tactic`，关闭此项进入"硬核纯数值模式"时**不会误关 Boss 智取路线**。  
* **sandbox\_daily\_caps**（对象）：定位为**单虚拟日防 AI 讨好护栏**（结合免费打盹要求 `food >= 10` 并扣除 10 饱食度的自然节流，避免原地零成本无限刷日），统计口径明确如下：  
  * `max_silver_gain` / `max_silver_loss`：当日单向累计增加或扣除的银两上限。  
  * `max_hp_change` / `max_neili_change`：当日**累计绝对值上限**（例如 \+20 气血与 \-10 气血合计消耗 30 额度）。  
  * `max_affinity_gain` / `max_affinity_loss`：**单个 NPC 每日非对称累计好感度上限**（按 `npc_id` 独立计费，正向每日最多 `+8`、负向每日最多 `-15`）。  
* **memory\_limit\_per\_entity**（整数，默认 6）：单个实体保留的普通近期纪事条数上限（FIFO 淘汰）；**max\_pinned\_memories\_per\_entity**（整数，默认 2）：单实体允许置顶（`--pin`）且免于淘汰的核心事实条数上限。  
* **gm\_hint\_interval**（整数，默认 8）：长会话防宪章漂移间隔，每隔 N 次成功调用或在开战/切语节点自动附带顶层 `gm_hint`。  
* **debug\_mode**（布尔值）：开启时 JSON 附加 `debug` 字段（含骰子点数、公式明细），并允许命令附加可选 `--seed <n>` 复现随机结果；关闭时隐藏底层细节且忽略 `--seed`。

# **2.3 防剧透与防越权机制（分阶段解耦 \+ 软错误协议）**

* **分阶段解耦策略**：Demo 阶段保持明文 `src/` 结构便于快速迭代，依靠工作区边界、`game_play/AGENTS.md` 红线约束与自解释 CLI 防止越权；后续分发版可直接将 `src/`（连同 `src/data/`）编译打包为独立可执行文件放入 `game_play/`，实现彻底防剧透与单目录绿色便携。  
* **软错误协议（Soft Error Protocol）**：所有游戏内合法拒绝与参数错误（见第 7.3 节完整错误码枚举表），**一律返回退出码 0**，并在 JSON 中返回 `ok: false`、清晰的 `error.code`、`error.reason` 与 `error.usage_hint`，彻底压制 Coding Agent 见报错就查源码"修 Bug"的条件反射。仅未捕获的系统级异常返回非零退出码。

# **3\. 数据持久化与多存档管理规格**

# **3.1 静态模板 vs. 动态存档分离原则**

* **静态只读模板（src/data/）**：存放不变的世界定义（房间连接/坐标/能力矩阵/环境提示、武功参数、NPC 模板/战斗权限/人设口吻、物品与所属商店、微任务、双语词表与 `guides.json`）。新建或重置存档时只读加载，绝不写入。  
* **动态读写存档（game\_play/.llmd/）**：零依赖纯文本模块化 JSON 文件，仅更新涉及模块，并采用"先写临时文件再原子重命名（atomic rename）"防止异常中断损坏存档。正常存档**不持久化 RNG 种子**，保留玩家战前 `save copy` SL 重试的爽感（仅 `debug_mode` 支持 `--seed` 复现调试）。

# **3.2 模块化 JSON 文件职责与字段规格**

| 文件路径 | 所属层级 | 核心字段与职责说明 |
| :---- | :---- | :---- |
| `game_play/.llmd/active.json` | 全局指针 | `{"active_slot": "xiaoyao"}`。无激活存档时为 `{"active_slot": null}`。日常游玩指令自动读取此指针。 |
| `game_play/.llmd/saves/{slot}/meta.json` | 存档摘要 | `schema_version`（当前 `"0.7.5"`）、`slot_id`、`player_name`、`lang`（`"zh"` / `"en"`）、`time_format`（`"shichen"` / `"clock"` / `"auto"`，默认继承 `config.default_time_format`）、`region_id`（由 `room_id` 所属区域自动同步）、`room_id`、`virtual_time`（`{year, month, day, shichen, ke, total_ke}`）、`exp`、`created_at`、`updated_at`。`save list` 通过只读 `readSaveMeta()` 实时渲染各档摘要（不拒读旧档）。 |
| `game_play/.llmd/saves/{slot}/player.json` | 角色模块 | `name`、`room_id`、`attrs`（先天四维 `str/int/con/dex`，总和 80）、`stats`（`hp/hp_max/neili/neili_max/jingli/jingli_max/food`）、`alignment`（善恶向性 `[-100, +100]`，初始 `0`）、`exp`、`potential`、`silver`、`skills`（含 `level` 与熟练度缓存 `progress`）、`enabled`（`force/sword/dodge/magic`）、`jiali`、`equipped_weapon`、`inventory`（含 `spirit_scroll`、`undroppable` 与水壶 `charges`）、`explored_rooms`、`explored_regions`（默认 `["pingan"]`）、`turn_count`（用于触发 `gm_hint`）。 |
| `game_play/.llmd/saves/{slot}/world.json` | 江湖模块 | `time`（`{year, month, day, shichen, ke, total_ke}`，其中 `total_ke` 为单调递增刻数游标，以元年三月初一子时一刻为 0，开局辰时二刻为 33）、`npcs`（血量/内力/存活/好感度/`membership`/`obedience`/`personal_bond`/`template_id`/`custom_name`/`origin_room_id`/`origin_region_id`/`respawn_at_ke`/`alerted`/`daily_capture_locked`/`daily_player_gift_done`/`daily_spar_done`/`daily_gift_done`/`tactical_debuff`）、`party`（`{ combat_ally_id, stance }`）、`scroll`（`{ daily_spar_reward_done, daily_alignment_templates, clone_seq }`）、`active_scroll`（`{ spotlight, scene_hook }`；非入画时 `null`）、`active_combat`（含 `ally_id`、`retreated_ally_ids`、`capture_window_shown`、`combat_scene` 等；非战斗时 `null`）、`quests`、`flags`（系统保留键含各城 `defeat_flag`、`*_intel_*` 及 `sb_` 前缀沙盒标记）、`talk_affinity_daily`（每日对话好感额度）、`sandbox_daily_usage`（按虚拟日记录的银两、气血/内力绝对值及分 NPC 正负好感度额度）。 |
| `game_play/.llmd/saves/{slot}/memories.json` | 纪事模块 | 按实体键分组：`{"player": [...], "npc:xiaoer": [...], "room:inn": [...]}`。每条含 `{total_ke, text, pinned}`（展示时按当前 `lang` 与 `time_format` 动态格式化）；置顶项（每实体最多 2 条）免于 FIFO 淘汰，系统自动写入置顶记忆采用 `onPinFull: "demote_oldest"` 降级最早置顶项而不抛错，普通项按 `memory_limit_per_entity` 自动裁剪。 |

# **3.3 多存档生命周期、自动备份与防呆规则**

* **槽位命名安全校验与自动生成**：合法 `{slot_id}` 为 `^[a-zA-Z0-9_-]{1,32}$`。区分"路径穿越拦截"与"友好自动生成"：  
  * 若传入的槽位名包含 `/`、`\` 或 `..` 等路径穿越字符，**直接返回 `INVALID_ARGS` 拒绝**；  
  * 若 `save new` 省略 `{slot_id}` 或传入含中文、空格等非 ASCII 字符，内核自动生成安全槽位 ID（如 `save_01`、`save_02`）并在返回 JSON 的 `active_slot` 中明确回传。  
* **开局四维自由配点**：`save new` 支持可选参数 `--attrs <str,int,con,dex>`（4 项均须在 10\~30 之间且总和严格等于 80），省略时默认 `20,20,20,20`。  
* **实时自动存档**：所有改变状态的命令执行完毕后实时写回模块 JSON 与 `meta.json.updated_at`。  
* **手动快照（SL 机制）**：`.\llmd.cmd save copy {src_slot} {dst_slot}` 整目录复制槽位快照（含 `lang`）。  
* **不可逆操作自动静默备份与激活档清理**：  
  * 执行 `save reset --confirm`（保留当前 `slot_id`、`player_name`、`lang` 与原始四维重置回 Day 1 寒舍）或 `save delete {slot} --confirm` 之前，内核**必须自动将该槽位完整备份至 `game_play/.llmd/backups/{slot}_{timestamp}/`**，彻底防止 LLM 误判玩家意图导致永久丢档。  
  * 执行 `save delete {slot} --confirm` 时，若被删除槽位正是当前 `active.json.active_slot`，内核须同步将 `active.json.active_slot` 置为 `null` 并清理旧的 `game_play/image/map.svg` 与 `game_play/image/world_map.svg`，杜绝悬空指针与残图。  
* **存档版本严格校验（v0.7.5 不兼容旧档平滑迁移）**：`loadSave()` 严格校验 `meta.schema_version === "0.7.5"`，遇到更早版本存档一律返回软错误 **`SAVE_VERSION_INCOMPATIBLE`**（`usage_hint` 引导玩家使用 `save new` 开立新档或 `save delete` 清理旧档）；`save list` 通过只读 `readSaveMeta()` 正常列出旧档供用户识别与清理，`persistSave()` 写回时始终以 `roomsById[player.room_id].region_id` 作为 `meta.region_id` 的唯一真源。
* **未选档防呆与跨档地图同步**：无有效 `active_slot` 时，非 `save` / `guide` 命令返回 `NO_ACTIVE_SAVE` 软错误；每次执行 `save new`、`save load`、`save reset` 或 `lang` 时，内核必须立即按目标存档的 `explored_rooms`、`explored_regions` 与 `lang` 同步重绘 `game_play/image/map.svg` 与 `game_play/image/world_map.svg`。

# **3.4 新游戏冷启动与续玩交互流程**

1. **开局探查**：新会话启动后，兼容客户端自动加载 `game_play/AGENTS.md`（或经 `CLAUDE.md` / `GEMINI.md` 通过 `@./AGENTS.md` 内联导入，其余客户端由兜底口令触发），AI 第一步固定执行 `.\llmd.cmd save list`。  
2. **尚无存档**：若玩家用英文开场，AI 直接以英文沟通并建档附加 `--lang en`。AI 以克制武侠口吻请玩家定下名号（并可选询问是否自定义臂力/悟性/根骨/身法 80 点天赋，未提则默认均衡 20），调用 `.\llmd.cmd save new [slot_id] --name "<名号>" [--attrs ...] [--lang zh/en]`，自寒舍展开序幕。  
3. **已有存档**：  
   * 若玩家明确续玩且 `active_slot` 有效，直接调用 `.\llmd.cmd save load {active_slot}`，依据返回的 `lang`、`hud`、`context` 与自动注入的 `memories` 简述前情并立即续玩。  
   * 若存在多个存档且未指明，列出各卷名号、语言、所在地点与虚拟时间，请玩家择一续写或另起新档。

# **4\. 核心游戏机制规格**

# **4.1 离散动作时钟、切日规则与闭关批处理**

采用**纯离散虚拟时间驱动**（换算标准：1 时辰 \= 8 刻 \= 2 小时，1 昼夜 \= 12 时辰 \= 96 刻；world.json.time.total\_ke 以元年三月初一子时一刻为 0 单调递增，开局辰时二刻为 33；每日子时一刻 Zi Q1，即 floor(total\_ke / 96\) 跨日时为虚拟日切日点，统一重置每日微任务计数、林教头每日切磋指点、张阿婆每日赠粮、NPC alerted 标记及 `sandbox_daily_usage`）。

* **双语双历法与动作耗时**：支持 `shichen`（默认，兼容 v0.5.1）、`clock`（24 小时钟点制）与 `auto`（按所在城池 `theme` 自动切换：`wuxia` / `crossroads` 渲染为 `shichen`，`western_fantasy` 渲染为 `clock`），可随时通过 `timefmt` 切换。所有历法均以 `total_ke` 为唯一真理源：设 `ke_of_day = total_ke % 96`，则 `hour = floor(ke_of_day / 4)`、`minute = (ke_of_day % 4) * 15`（简化约定：`total_ke % 96 = 0` 同时对应 `子时一刻` 与 `00:00`，开局 `total_ke = 33` 严格对应 `庆历元年 三月初一 辰时二刻` / `Year 1, M3 D1 · Chen Q2` 与 `新历元年 3月1日 08:15` / `Year 1, Mar 1 · 08:15`；虚拟历每月固定 30 天）。动作耗时划分如下：  
  * **0 刻**：`save`、`lang`、`world`、`timefmt`、`look`、`status`、`bag`、`enable`、`jiali`、`guide`、`memory`、`event-effect`。  
  * **1 刻**：`go`、`trade`、`talk`、`take`（常规拾取）、`check`（战外）、`exert recover`（战外）、`use`（装备/服药/进食/饮水/灌水）、`fight`（每段交手）。  
  * **2 刻**：`take water_bucket`（客栈打水任务在古井打水，同步耗 15 饱食、10 精力）。  
  * **城际旅行（`travel`）**：按 `regions.json` 对应路线消耗 `travel_shichen` 时辰（`--carriage` 雇马车则耗时与饱食/精力消耗减半向下取整，并一次性校验扣除 `carriage_silver`，银两不足返回 `INSUFFICIENT_RESOURCE` 且原位不动）。为防止玩家在新城身无分文且低饱食时软锁，`travel` 不因饱食或精力不足而拒绝出发：不足部分在扣除至 `0` 后按每 2 点缺口折算 1 点气血力竭损伤（`floor((food_deficit + jingli_deficit) / 2)`，最低保留 `hp = 1` 绝不致死）并附带 `travel_exhausted` 事件。旅途推进时间正常触发跨日重置与 NPC 刷新，**保留 `+3 内力/时辰` 自然回复，但不触发自然精力回复**；抵达后将目标城写入 `explored_regions`、将 `entry_room` 写入 `explored_rooms`、清除战前 `tactical_debuff`，并同步重绘 `map.svg` 与 `world_map.svg`。  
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

保留《北大侠客行》核心武学耦合手感（基本功与长安中阶武学上限放宽至 **60 级**，平安镇入门武学上限保持 30 级，完整公式见 [Formulas_and_Schema.md](./Formulas_and_Schema.md)）：

* **角色核心属性**（移除孤儿属性"精神"）：  
  * **先天四维**（开局 80 点自由分配，每项 10\~30，默认各 20）：臂力（`str`，影响伤害与体能检定）、悟性（`int`，影响潜能升级消耗与每时辰练功转化速率）、根骨（`con`，影响气血上限、精力上限与打坐增幅）、身法（`dex`，影响命中、闪避、逃跑与轻功检定）。  
  * **动态状态**：气血（`hp`）、内力（`neili`）、精力（`jingli`）、饱食度（`food`，0\~100）。  
  * **双轨成长**：实战经验（`exp`）决定武功等级上限，潜能（`potential`）用于升级武功。  
* **核心成长公式**：  
  * **等级上限**：`max_level = min(60, floor(sqrt(exp / 2)) + 5)`（10 级需 50 exp，15 级需 200 exp，20 级需 450 exp，30 级需 1250 exp，40 级需 2450 exp，60 级需 6050 exp）；单门武功同时受自身 `max_level`（平安镇特殊武学 30 / 基本功与长安特殊武学 60）制约。  
  * **潜能升级消耗**：升至目标等级 L 需消耗 `max(1, floor(L * 10 / 悟性))` 点潜能（默认悟性 20 下，三套 6 门武功全练至 15 级总需 318 潜能，与 200 exp 同期产出紧密咬合）；`train practice` 按 1 潜能 \= 1 熟练度推进，中断进度保留于 `skills[id].progress`。  
  * **有效等级**：`有效等级 = floor(基本功等级 / 2) + 特殊武功等级`（未激发特殊武功时特殊武功按 0 计）。特殊武功等级不得超过对应基本功等级；更换或卸下内功时，内核自动将 `jiali` 截断至新的有效内功等级上限。  
* **拜师、运功、加力与绝招**：  
  * 向林教头请教（`talk master_lin`）免费解锁三套特殊武功 1 级（无好感门槛，内核自动写入拜师纪事）；每日首次切磋（`spar`）得指点收益（`+25 exp / +35 potential`）。  
  * **加力（jiali）**：设定每次主动出招附带并消耗的内力值（`0 ~ 有效内功等级`）；当前内力不足 `jiali` 时，本招自动按剩余内力生效并清零，不打断出招。  
  * **运功（exert recover）**：由当前激发内功的 `exert.recover` 数据驱动——`tuna_force` 耗 15 内力回 35 气血，`zhongnan_force` 耗 20 内力回 60 气血（战外 `.\llmd.cmd exert recover` 推 1 刻；战中走 `fight --action exert`）。  
  * **绝招（perform）**：由当前激发武功的 `perform` 数据驱动——`qingyun_sword` 15 级解锁 `qingyun`（耗 25 内力、1.8x 伤 + 1 `busy`）；`zhongnan_sword` 20 级解锁 `seven_stars`（七星聚顶，耗 35 内力、2.0x 伤 + 1 `busy`）。

# **4.3 策略分段战斗状态机、死斗获救与通关闭环**

战斗采用**持久化策略分段制**：

1. **战斗锁定与放行白名单（active\_combat）**：开战后内核在 `world.json` 持久化 `active_combat`。战斗期间对 `go`、`travel`、`train`、`rest`、`trade`、`talk`、`take` 返回 `IN_COMBAT` 软错误；**放行白名单**：`fight`、`use`（仅限金创药疗伤）、`check`（仅限战中战术检定 `--target --tactic`）、`look`、`status`、`bag`、`jiali`、`guide`、`world`、`timefmt`、`save list`、`save copy`、`lang`、`memory add`。  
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
5. **死斗战败结算（重伤获救）**：`kill` 模式玩家气血归零时，清空 `active_combat`、对手回满、**绝不扣减 `exp` 或武功等级**；玩家被抬回当前所在城池在 `regions.json` 中配置的 **`rescue_room`**（如平安镇回 `home` 寒舍、长安回 `ca_pharmacy` 济世堂等），推进 2 时辰、气血拉回 20%、内力清零、扣除身上 **30% 银两**（向下取整），内核自动写入一条战败纪事并重绘局部 `map.svg`。  
6. **击败 Boss 通关闭环与西行解锁**：击败独眼刀客一次性结算 `+100 exp / +80 potential / +50 银两`，写入 `flags.boss_defeated = true` 与硬事件纪事，Boss 永久退场；战报附带 `demo_cleared` 战绩事件（耗时天数、破关方式、最终有效剑法等级）与 `region_unlocked` 事件（解锁通往长安的西行官道）；镇民对话触发庆贺与指向城西官道（`road` → `travel changan`）的送别指引；**通关后不锁档**，可继续漫游。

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
* **硬事件内核自动记录**：首次向林教头拜师学艺、死斗战败抬回当前城池复活点（`rescue_room`）、击败独眼刀客三类里程碑事件，由内核自动写入 `memories.json`，不完全依赖 AI 自觉。  
* **自动注入与跨语兼容**：`go`、`look`、`talk`、`fight`、`status`、`save load` 自动将关联实体纪事注入 `context.memories`，支持中英混合存储并由 LLM 以当前存档语言自然演绎。

# **5\. 双语本地化架构（中文默认 / 英文支持）**

# **5.1 设计原则：硬锚点双语 \+ 软叙事直译**

| 层级 | 处理策略 | 具体实现规格 |
| :---- | :---- | :---- |
| **静态硬名词**（`src/data/`） | **硬双语锚定** | 所有房间名、NPC 名、武功/绝招名、物品名、微任务名均以 `{"zh": "...", "en": "..."}` 存储；CLI 指令名与内部 ID 保持全英文不变。 |
| **动态舆图**（`map.svg` \+ `ascii_map`） | **内核按语言重绘** | `map.svg` 与 `context.ascii_map` 均按当前 `lang` 实时生成；SVG 支持英文长名自动加宽或双行折行排版。 |
| **战报、事件与软记忆** | **LLM 跨语言直译** | 内核不维护双语长文本剧情库；结构化事件与 `memories.json` 由 AI Agent 按当前 `lang` 直接演绎。 |
| **通信信封与历法** | **显式传递 lang** | JSON 顶层固定返回 `"lang"`（`"zh"` / `"en"`），同步输出对应语言的 `hud.room_name` 与含刻位的 `hud.time`。 |
| **GM 宪章**（`game_play/AGENTS.md`） | **单份宪章适配** | 单份宪章严格跟随 JSON `"lang"`，内置双语 HUD 范例与 Wuxiaworld 译风锚定表。 |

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

# **6. 世界架构、五城骨架与内容矩阵（v0.6.1）**

v0.6.1 将单城新手村扩展为**“大世界 + 区域内网格”两层地图架构**：在世界横轴上铺开“东武侠、西玄幻”五城丝路走廊（共 57 房），保留平安镇全部核心机制与 6 名核心 NPC，并为四座新城补齐 22 名内核实体氛围 NPC（其余约 2/3 市井闲人收敛至房间的 `ambient_hints` 字段）。

## **6.1 世界层拓扑、五城清单、路线矩阵与迷雾规则（`src/data/regions.json`）**

```text
[Scarborough] === [King's City] === [Tianyuan City] === [Chang'an] === [Ping'an Town]
   (x=0,y=0)         (x=1,y=0)          (x=2,y=0)        (x=3,y=0)       (x=4,y=0)
  西境海港终局         西方王都            东西商埠          中原古都         新手村
```

| 城池 ID | 中英文名 | 文化基调 (`theme`) | 房名前缀 (`room_prefix`) | 建议有效武功等级 (`level_hint`) | 重伤复活点 (`rescue_room`) | 房间数 | 实体 NPC 数 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `pingan` | 平安镇 / Ping'an Town | `wuxia` | `""`（向后兼容） | `5-20` | `home`（寒舍） | 10 | 6（核心） |
| `changan` | 长安 / Chang'an | `wuxia` | `ca_` | `18-30` | `ca_pharmacy`（济世堂） | 12 | 5（氛围） |
| `tianyuan` | 天元城 / Tianyuan City | `crossroads` | `ty_` | `25-35` | `ty_teahouse`（听雨茶楼） | 12 | 6（氛围） |
| `kings_city` | 君王城 / King's City | `western_fantasy` | `kc_` | `35-50` | `kc_cathedral`（圣光大教堂） | 12 | 5（氛围） |
| `scarborough` | 斯卡布罗 / Scarborough | `western_fantasy` | `scar_` | `45-60` | `scar_inn`（海鸥旅店） | 11 | 6（氛围） |

*注：`level_hint` 统一定义为**建议有效武功等级**（基本功/2 + 特殊武功），仅作探索建议与 `travel_routes` 提示；v0.6.1 仍保留单门武功 30 级上限（理论有效上限 45 级），武功上限放宽留待 v0.6.2 落地。*

### **双向城际路线矩阵（`regions.json.routes` 单点真理源）**

每条双向走廊在 `regions.json.routes` 中仅定义一次，加载时由 `data.js` 自动反推出城门房间的 `travel_exits`（不在 `rooms.json` 中冗余存储）：

| 双向路段 | 东端城池 / 城门 | 西端城池 / 城门 | 徒步消耗（时辰 / 饱食 / 精力） | 马车 `--carriage`（银两 / 时辰 / 饱食 / 精力） | 通行门槛 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `pingan` ↔ `changan` | `pingan` / `road` | `changan` / `ca_east_gate` | 4 时辰 / 25 / 20 | 8 两 / 2 时辰 / 12 / 10 | 西行需 `boss_defeated`；东返无锁 |
| `changan` ↔ `tianyuan` | `changan` / `ca_west_gate` | `tianyuan` / `ty_east_gate` | 6 时辰 / 35 / 30 | 15 两 / 3 时辰 / 17 / 15 | 无硬锁（仅提示建议等级） |
| `tianyuan` ↔ `kings_city` | `tianyuan` / `ty_west_gate` | `kings_city` / `kc_east_gate` | 8 时辰 / 45 / 35 | 22 两 / 4 时辰 / 22 / 17 | 无硬锁（仅提示建议等级） |
| `kings_city` ↔ `scarborough` | `kings_city` / `kc_west_gate` | `scarborough` / `scar_east_gate` | 6 时辰 / 35 / 30 | 18 两 / 3 时辰 / 17 / 15 | 无硬锁（仅提示建议等级） |

*注：`--carriage` 雇马车规则为耗时与饱食/精力消耗减半（向下取整），并扣除对应 `carriage_silver`；饱食/精力不足时仍可出发（触发 `travel_exhausted` 扣血至最低 1 HP，详见第 4.1 节）。*

### **世界大地图迷雾规则（邻接可见 + 防剧透）**

* 凡存在于 `player.explored_regions` 的城池，以及与任意已探索城池通过 `routes` 直接相邻的城池，在 `world` 指令的 `world_ascii_map`、`world_map.svg` 与 `data.regions` 中显示真实信息；更远未揭示城池统一渲染为 `[?]`，且 `data.regions` **不得暴露未揭示城池的 `id`、`name`、`theme`、`level_hint` 与 `rescue_room`**（防止提前剧透）。
* 当前所在城池在字符图中以 `[*城名*]` 高亮（SVG 中以朱红边框高亮）。开局位于平安镇时：`[?] === [?] === [?] === [长安] === [*平安镇*]`。

## **6.2 区域层房间矩阵（共 57 房，`src/data/rooms.json`）**

所有房间均包含必填字段 `region_id`，并严格落在 `x ∈ [-2, 2]`（平安镇为 `5×3` 网格 `y ∈ [-1, 1]`，四座大城为 `5×5` 网格 `y ∈ [-2, 2]`；向右 `+x`，向下 `+y`）的规整网格内。`map.js` 采用按当前 `region_id` 过滤房间、动态计算包围盒并从 `exits` 自动推导 `-` / `|` 连线的数据驱动渲染器（平安镇输出 5 行、四座大城输出 9 行）。

### **6.2.1 平安镇（`pingan` · `wuxia` · 10 房，向后兼容）**

```text
                           [悦来客栈] (inn)
                                | (north)
[城西官道] --- [西大街] --- [青石广场] --- [回春药铺] --- [镇东古井]
 (road)     (west_street)   (square)      (pharmacy)       (well)
                  |             |              |
              [城郊破庙]     [振远武馆] --- [老柳巷] --- [寒舍]
               (temple)       (dojo)        (alley)      (home)
```

| 房间 ID | 中英文名 | 坐标 | 出口连接 | can_rest / 费用 | can_train | can_refill | 场景特征与环境提示 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `home` | 寒舍 / Humble Cottage | (2, 1) | 西->`alley` | 是 / 0两（需 food≥10，回30% HP+自然回复） | 是 | 否 | 出生点与平安镇重伤复活点；简陋旧屋，安全闭关。 |
| `alley` | 老柳巷 / Old Willow Alley | (1, 1) | 北->`pharmacy`，西->`dojo`，东->`home` | 否 / - | 否 | 否 | 居民窄巷，街区回环；常驻张阿婆。 |
| `square` | 青石广场 / Bluestone Square | (0, 0) | 北->`inn`，东->`pharmacy`，南->`dojo`，西->`west_street` | 是 / 0两（需 food≥10，回30% HP+自然回复） | 否 | 否 | 小镇中心，石板路与古槐树。 |
| `inn` | 悦来客栈 / Yuelai Inn | (0, -1) | 南->`square` | 是 / 3两（全状态100%） | 是 | 是 | 住店全满、闭关、灌水、买干粮、店小二情报与打水微任务。 |
| `pharmacy` | 回春药铺 / Huichun Apothecary | (1, 0) | 西->`square`，南->`alley`，东->`well` | 否 / - | 否 | 否 | 专卖金创药（好感≥10享8折）、接取送药微任务。 |
| `well` | 镇东古井 / East Village Well | (2, 0) | 西->`pharmacy` | 是 / 0两（需 food≥10，回30% HP+自然回复） | 否 | 是 | 免费灌水、打水任务点；井旁有歪脖子树，保留“挂剑归隐”重开意象（`save reset --confirm`）。 |
| `dojo` | 振远武馆 / Zhenyuan Martial Hall | (0, 1) | 北->`square`，东->`alley` | 是 / 0两（需 food≥10，回30% HP+自然回复） | 是 | 否 | 林教头免费传艺、每日切磋、购买精铁长剑、闭关与偏院打盹。 |
| `west_street` | 西大街 / West Street | (-1, 0) | 东->`square`，西->`road`，南->`temple` | 否 / - | 否 | 否 | 石板长街，向西直通官道、南面岔路通往破庙；*闲人*：收摊回家的货郎。 |
| `road` | 城西官道 / West Post Road | (-2, 0) | 东->`west_street` | 否 / - | 否 | 否 | 野外土路，游荡泼皮无赖；最西端出镇官道起点（`travel changan`）。 |
| `temple` | 城郊破庙 / Ruined Temple | (-1, 1) | 北->`west_street` | 否 / - | 否 | 否 | 关底场景，`env_hints` 标注倾倒香案、腐朽横梁、昏暗油灯供智取参考，盘踞独眼刀客。 |

### **6.2.2 长安（`changan` · `wuxia` · 12 房 · `5×5`）**

```text
                            [终南别院]
                                |
             [威远镖局]  -  [醉仙楼]
                |             |
[开远西门] - [西市坊]   -  [钟楼广场]  -  [东市坊]   - [长乐东门]
                |             |              |
             [长安铁匠铺] - [济世堂]    -  [槐荫古井]
                                             |
                                          [青砖暗巷]
```

| 房间 ID | 中英文名 | 坐标 | 出口 (`exits`) | rest / 费用 | train | refill | `env_hints`（中 / 英）与 `ambient_hints` 街头闲人 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ca_east_gate` | 长乐东门 / Changle East Gate | (2, 0) | W:`ca_east_market` | 否 | 否 | 否 | 青砖城楼、官道石碑、来往车马 / Grey-brick gatehouse, post-road stele, passing carriages；*闲人*：拄戟打盹的东门守城兵。 |
| `ca_east_market` | 东市坊 / East Market | (1, 0) | W:`ca_square`, E:`ca_east_gate`, S:`ca_well` | 否 | 否 | 否 | 绸缎酒幌、喧闹茶摊、青石长街 / Silk banners, lively tea stalls, bluestone avenue；*闲人*：街头顶碗杂耍艺人、摇扇闲逛的绸缎商。 |
| `ca_sword_hall` | 终南别院 / Zhongnan Pavilion | (0, -2) | S:`ca_inn` | 否 | 是 | 否 | 苍松翠柏、试剑青石、悬剑匾额 / Ancient pines, sword-testing stone, inscribed plaque；*闲人*：一边扫落叶一边仰望牌匾的剑童。 |
| `ca_square` | 钟楼广场 / Bell Tower Square | (0, 0) | W:`ca_west_market`, E:`ca_east_market`, N:`ca_inn`, S:`ca_pharmacy` | 是 / 0 | 否 | 否 | 飞檐钟楼、说书茶棚、四通大道 / Upturned-eave bell tower, storytelling awning, four-way plaza；*闲人*：捋须测字的算命先生、抱剑倚柱的歇脚游侠。 |
| `ca_inn` | 醉仙楼 / Drunken Immortal Inn | (0, -1) | N:`ca_sword_hall`, S:`ca_square`, W:`ca_escort` | 是 / 5 | 是 | 是 | 雕花酒楼、红灯高悬、醇厚酒香 / Carved timber inn, hanging red lanterns, rich wine aroma；*闲人*：嗑瓜子打听长安八卦的老茶客。 |
| `ca_pharmacy` | 济世堂 / Jishi Medical Hall | (0, 1) | N:`ca_square`, W:`ca_smithy`, E:`ca_well` | 否 | 否 | 否 | 百格药柜、悬壶金匾、浓郁草药香 / Hundred-drawer cabinet, gilded gourd plaque, herbal scent；*闲人*：鼻尖沾着药粉的捣药学徒。 |
| `ca_west_market` | 西市坊 / West Market | (-1, 0) | W:`ca_west_gate`, E:`ca_square`, N:`ca_escort`, S:`ca_smithy` | 否 | 否 | 否 | 胡商驼队、香料货摊、江湖悬赏榜 / Caravan camels, spice stalls, Jianghu bounty board；*闲人*：盯着悬赏榜啧啧称奇的看榜闲汉。 |
| `ca_escort` | 威远镖局 / Weiyuan Escort | (-1, -1) | S:`ca_west_market`, E:`ca_inn` | 否 | 是 | 否 | 黑色镖旗、演武木桩、整装镖车 / Black escort banners, sparring posts, loaded wagons；*闲人*：爱拍大腿讲走镖旧事的退役老镖师。 |
| `ca_smithy` | 长安铁匠铺 / Chang'an Smithy | (-1, 1) | N:`ca_west_market`, E:`ca_pharmacy` | 否 | 否 | 否 | 炽热锻炉、淬火水槽、精钢刀剑架 / Blazing forge, quenching trough, tempered blade racks；*闲人*：满头大汗拉风箱的铁匠学徒。 |
| `ca_west_gate` | 开远西门 / Kaiyuan West Gate | (-2, 0) | E:`ca_west_market` | 否 | 否 | 否 | 巍峨西门、漫天黄尘、清脆驼铃 / Towering west gate, swirling dust, ringing camel bells；*闲人*：查验西行路引的驿卒。 |
| `ca_well` | 槐荫古井 / Locust Shade Well | (1, 1) | N:`ca_east_market`, W:`ca_pharmacy`, S:`ca_back_alley` | 是 / 0 | 否 | 是 | 青苔石井、老槐树荫、清冽泉水 / Mossy stone well, old locust shade, cool spring water；*闲人*：井边聊邻里琐事的洗衣妇。 |
| `ca_back_alley` | 青砖暗巷 / Grey-Brick Alley | (1, 2) | N:`ca_well` | 否 | 否 | 否 | 斑驳高墙、潮湿青砖、昏暗灯笼 / Weathered high walls, damp flagstones, dim swaying lantern；*闲人*：墙角打盹的野猫与穿行短工。 |

### **6.2.3 天元城（`tianyuan` · `crossroads` · 12 房 · `5×5`）**

```text
                                           [听雨茶楼]
                                               |
             [黑麦酒馆]     [万国钱庄]  -  [江南会馆]
                |              |               |
[西域关门] - [西坊佣兵街] - [天元集市]  -  [东坊武市] - [中原东门]
                |              |
             [炼金工坊]  -  [十字喷泉]
                |
            [星火秘术馆]
```

| 房间 ID | 中英文名 | 坐标 | 出口 (`exits`) | rest / 费用 | train | refill | `env_hints`（中 / 英）与 `ambient_hints` 街头闲人 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ty_east_gate` | 中原东门 / Central Plains Gate | (2, 0) | W:`ty_east_street` | 否 | 否 | 否 | 朱红牌楼、中原商队、关防告示 / Vermilion archway, eastern merchant wagons, border notices；*闲人*：夹着账簿念叨商队数量的东门关防书吏。 |
| `ty_east_street` | 东坊武市 / East Martial Street | (1, 0) | W:`ty_bazaar`, E:`ty_east_gate`, N:`ty_guildhall` | 否 | 否 | 否 | 兵器货摊、镖车队列、东土游侠 / Weapon stalls, escort carts, wandering eastern swordsmen；*闲人*：提着刀鞘吐槽西方重剑太沉的逛街刀客。 |
| `ty_teahouse` | 听雨茶楼 / Listening Rain Teahouse | (1, -2) | S:`ty_guildhall` | 是 / 5 | 是 | 是 | 竹帘雅座、清茶袅袅、丝路风闻 / Bamboo-screened booths, fragrant tea steam, Silk Road rumors；*闲人*：认真抄录西方奇闻的游学书生。 |
| `ty_guildhall` | 江南会馆 / Jiangnan Guildhall | (1, -1) | N:`ty_teahouse`, W:`ty_exchange`, S:`ty_east_street` | 否 | 是 | 否 | 飞檐门楼、青石演武坪、门派名帖 / Sweeping eaves, bluestone courtyard, sect calling cards；*闲人*：勤快扫地、爱炫耀各派高手曾此落脚的会馆杂役。 |
| `ty_bazaar` | 天元集市 / Tianyuan Grand Bazaar | (0, 0) | W:`ty_west_street`, E:`ty_east_street`, N:`ty_exchange`, S:`ty_fountain` | 是 / 0 | 否 | 否 | 彩布天幕、丝绸与香料、各国商旅 / Colorful canopies, silk and spices, merchants of all lands；*闲人*：高声招揽的香料吆喝客（不交易）、惊叹奇景的东西行脚客。 |
| `ty_exchange` | 万国钱庄 / Grand Exchange | (0, -1) | E:`ty_guildhall`, S:`ty_bazaar` | 否 | 否 | 否 | 精铁栅栏、算盘与天平、各地汇票 / Iron grilles, abacus and balance scales, regional banknotes；*闲人*：排队核对汇票的南北行商。 |
| `ty_fountain` | 十字喷泉 / Crossroads Fountain | (0, 1) | N:`ty_bazaar`, W:`ty_alchemy` | 是 / 0 | 否 | 是 | 双狮石雕喷泉、清澈水池、休憩石阶 / Twin-lion stone fountain, clear basin, resting steps；*闲人*：坐在石阶喂鸽子指路的喷泉歇脚客。 |
| `ty_west_street` | 西坊佣兵街 / Mercenary Street | (-1, 0) | W:`ty_west_gate`, E:`ty_bazaar`, N:`ty_tavern`, S:`ty_alchemy` | 否 | 否 | 否 | 石砌拱廊、锁子甲铺、佣兵委托板 / Stone arcades, mail-armor shop, mercenary contract board；*闲人*：抛接彩球短刀的异域杂耍师、抱臂看锁子甲的挑甲佣兵。 |
| `ty_tavern` | 黑麦酒馆 / Rye & Ale Tavern | (-1, -1) | S:`ty_west_street` | 是 / 5 | 是 | 是 | 橡木长桌、温暖壁炉、麦酒泡沫 / Oak long tables, crackling hearth, foaming rye ale；*闲人*：哼着走调西域小曲的醉醺醺吟游乐手。 |
| `ty_alchemy` | 炼金工坊 / Alchemy Workshop | (-1, 1) | N:`ty_west_street`, E:`ty_fountain`, S:`ty_arcane_hall` | 否 | 否 | 否 | 琉璃蒸馏器、发光药瓶、奇异硫磺味 / Glass alembics, glowing phials, faint sulfur scent；*闲人*：捂着鼻子抱怨硫磺味太冲的炼金小学徒。 |
| `ty_arcane_hall` | 星火秘术馆 / Spark Arcane Hall | (-1, 2) | N:`ty_alchemy` | 否 | 是 | 否 | 刻纹石柱、漂浮烛火、星象挂图 / Runed pillars, floating candlelights, astral charts；*闲人*：抄写符文笔记的魔法学徒。 |
| `ty_west_gate` | 西域关门 / West Frontier Gate | (-2, 0) | E:`ty_west_street` | 否 | 否 | 否 | 巨石哨塔、西行界碑、大漠长风 / Stone watchtower, western boundary stele, desert wind；*闲人*：牵着骆驼整理水囊的西域商旅。 |

### **6.2.4 君王城（`kings_city` · `western_fantasy` · 12 房 · `5×5`）**

```text
                           [圣光大教堂]
                                |
             [秘法高塔]  -  [白银骑士团]
                |               |
[海崖西门] - [秘法街区]  -  [王都广场]   -  [铁匠大街] - [狮心东门]
                |               |               |
             [暗影酒馆]  -  [金狮旅店]   -  [锻造行会]
                                                |
                                            [王城水泉]
```

| 房间 ID | 中英文名 | 坐标 | 出口 (`exits`) | rest / 费用 | train | refill | `env_hints`（中 / 英）与 `ambient_hints` 街头闲人 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `kc_east_gate` | 狮心东门 / Lionheart East Gate | (2, 0) | W:`kc_smith_street` | 否 | 否 | 否 | 巨石吊桥、金狮战旗、铁甲城卫 / Stone drawbridge, golden lion banners, mailed gate guards；*闲人*：核对进城马车税单的城门税吏。 |
| `kc_smith_street` | 铁匠大街 / Steel Street | (1, 0) | W:`kc_royal_square`, E:`kc_east_gate`, S:`kc_smithy` | 否 | 否 | 否 | 铁砧叮当、战马栓桩、重甲军械铺 / Ringing anvils, warhorse posts, heavy armories；*闲人*：拍着战马脖子的牵马马夫、眼巴巴打量重剑铺的见习战士。 |
| `kc_knight_hall` | 白银骑士团 / Silver Knight Hall | (0, -1) | N:`kc_cathedral`, S:`kc_royal_square`, W:`kc_mage_tower` | 否 | 是 | 否 | 银色盾徽、大理石校场、长剑架 / Silver crest, marble training yard, greatsword racks；*闲人*：一边擦亮银盾一边挺胸讲述骑士荣耀的擦甲侍童。 |
| `kc_royal_square` | 王都广场 / Royal Square | (0, 0) | W:`kc_arcane_ward`, E:`kc_smith_street`, N:`kc_knight_hall`, S:`kc_inn` | 是 / 0 | 否 | 否 | 鹅卵石大道、王者雕像、皇家赏金榜 / Cobblestone plaza, royal statue, crown bounty board；*闲人*：摇铜铃播报消息的王都传令官、挑剔路脏却爱打听东方传闻的落魄贵族。 |
| `kc_cathedral` | 圣光大教堂 / Cathedral of Light | (0, -2) | S:`kc_knight_hall` | 是 / 0 | 否 | 否 | 彩绘玻璃窗、圣洁烛光、静谧长椅 / Stained-glass windows, warm candlelight, quiet pews；*闲人*：默默点燃祈祷蜡烛的教区修士。 |
| `kc_inn` | 金狮旅店 / Golden Lion Inn | (0, 1) | N:`kc_royal_square`, W:`kc_under_tavern`, E:`kc_smithy` | 是 / 8 | 是 | 是 | 鎏金招牌、柔软羽绒床、烤肉香气 / Gilded signboard, feather beds, aroma of roast meat；*闲人*：翘着靴子把抓捕通缉犯经历吹得天花乱坠的赏金猎人。 |
| `kc_arcane_ward` | 秘法街区 / Arcane Ward | (-1, 0) | W:`kc_west_gate`, E:`kc_royal_square`, N:`kc_mage_tower`, S:`kc_under_tavern` | 否 | 否 | 否 | 悬浮提灯、羊皮卷书摊、水晶饰品 / Floating lanterns, parchment stalls, crystal trinkets；*闲人*：神秘兮兮炫耀魔法传闻（不卖货）的羊皮卷闲汉。 |
| `kc_mage_tower` | 秘法高塔 / Arcane Spire | (-1, -1) | S:`kc_arcane_ward`, E:`kc_knight_hall` | 否 | 是 | 否 | 螺旋石阶、奥术法阵、浩瀚魔典 / Spiral stone stairs, arcane circle, towering grimoires；*闲人*：抱着厚重魔典气喘吁吁抱怨楼梯太长的守塔法师学徒。 |
| `kc_under_tavern` | 暗影酒馆 / Shadow Cellar Tavern | (-1, 1) | N:`kc_arcane_ward`, E:`kc_inn` | 否 | 否 | 否 | 地下石窖、低语暗桌、匕首划痕 / Underground cellar, whispered tables, dagger-scarred wood；*闲人*：晃着骨骰哈哈大笑的掷骰闲客。 |
| `kc_smithy` | 锻造行会 / Blacksmith Guild | (1, 1) | N:`kc_smith_street`, W:`kc_inn`, S:`kc_well` | 否 | 否 | 否 | 秘银熔炉、符文铁砧、大师锻造台 / Mithril furnace, runed anvil, master smithing bench；*闲人*：满脸炭灰讲解秘银锻造火花的看炉铁匠徒弟。 |
| `kc_well` | 王城水泉 / Royal Cistern | (1, 2) | N:`kc_smithy` | 是 / 0 | 否 | 是 | 石砌蓄水池、雕花出水口、清凉井水 / Stone cistern, carved spouts, cool fresh water；*闲人*：抹汗歇脚闲聊哪家酒馆麦酒最实在的挑水杂役。 |
| `kc_west_gate` | 海崖西门 / Sea-Cliff Gate | (-2, 0) | E:`kc_arcane_ward` | 否 | 否 | 否 | 咸湿海风、海崖驿道、白石岗楼 / Salty sea breeze, cliffside post road, white-stone guardhouse；*闲人*：裹紧披风提醒西去斯卡布罗常起大雾的海崖门卫兵。 |

### **6.2.5 斯卡布罗（`scarborough` · `western_fantasy` · 11 房 · `5×5`）**

```text
                                [四季百草铺]
                                     |
               [迷雾灯塔]    -  [符文工坊]
                  |                  |
[Sea-Worn Ruins]-[海港码头] - [Scarborough Fair] - [海风大街] - [港城东门]
                  |                  |
               [礁石暗湾]    -  [海鸥旅店]
                                     |
                                [淡水石井]
```
*(中文拓扑：`[远古海蚀遗迹]-[海港码头] - [斯卡布罗集市] - [海风大街] - [港城东门]`)*

| 房间 ID | 中英文名 | 坐标 | 出口 (`exits`) | rest / 费用 | train | refill | `env_hints`（中 / 英）与 `ambient_hints` 街头闲人 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `scar_east_gate` | 港城东门 / Harbor East Gate | (2, 0) | W:`scar_main_street` | 否 | 否 | 否 | 海盐风化白石拱门、盘旋海鸥、港城木牌 / Salt-worn white stone arch, circling gulls, harbor signpost；*闲人*：操浓重海滨口音欢迎客人的港城守门人。 |
| `scar_main_street` | 海风大街 / Sea-Wind Avenue | (1, 0) | W:`scar_fair`, E:`scar_east_gate` | 否 | 否 | 否 | 木瓦街屋、渔网酒桶、悠扬海风钟声 / Timber-roofed houses, fishing nets, chiming sea bells；*闲人*：手指翻飞补渔网聊奇特鱼获的补网老妇。 |
| `scar_rune_shop` | 符文工坊 / Runesmith Workshop | (0, -1) | N:`scar_herb_shop`, S:`scar_fair`, W:`scar_lighthouse` | 否 | 否 | 否 | 微光符石、刻刀与秘银线、古怪法器 / Glowing runestones, engraving chisels, arcane curios；*闲人*：盯着发光符石直揉眼睛的符文杂工。 |
| `scar_fair` | 斯卡布罗集市 / Scarborough Fair | (0, 0) | W:`scar_harbor`, E:`scar_main_street`, N:`scar_rune_shop`, S:`scar_inn` | 是 / 0 | 否 | 否 | 满街异域商棚、吟游诗人鲁特琴声、五彩旗帜 / Exotic market stalls, bard's lute music, colorful pennants；*闲人*：拿贝壳吹嘘远古秘宝的吹嘘古董客（不卖货）、兴奋四望的远道赶集客。 |
| `scar_herb_shop` | 四季百草铺 / Four-Herbs Apothecary | (0, -2) | S:`scar_rune_shop` | 否 | 否 | 否 | 干枯香芹、鼠尾草、迷迭香与百里香、秘药瓶 / Dried parsley, sage, rosemary and thyme, elixir vials；*闲人*：打包干草扎的药铺伙计。 |
| `scar_inn` | 海鸥旅店 / The Seagull Inn | (0, 1) | N:`scar_fair`, W:`scar_cove`, S:`scar_well` | 是 / 10 | 是 | 是 | 海景木窗、朗姆酒桶、温暖壁炉 / Sea-view timber windows, rum casks, warm hearth；*闲人*：拍木桌高唱海员号子的唱船歌水手。 |
| `scar_harbor` | 海港码头 / Scarborough Harbor | (-1, 0) | W:`scar_ruins`, E:`scar_fair`, N:`scar_lighthouse`, S:`scar_cove` | 否 | 否 | 否 | 远洋帆船、迷雾防波堤、通往遗迹的木栈道 / Ocean-going vessels, misty breakwater, wooden walkway to ruins；*闲人*：扛货箱喘粗气的码头搬运工、靠木桩看海鸥的望海闲客。 |
| `scar_lighthouse` | 迷雾灯塔 / Misty Lighthouse | (-1, -1) | S:`scar_harbor`, E:`scar_rune_shop` | 否 | 是 | 否 | 悬崖白塔、旋转魔法灯火、海涛声 / Cliffside white tower, rotating arcane beacon, crashing surf；*闲人*：擦拭铜镜的灯塔见习生。 |
| `scar_cove` | 礁石暗湾 / Smuggler's Cove | (-1, 1) | N:`scar_harbor`, E:`scar_inn` | 否 | 否 | 否 | 潮汐洞窟、搁浅残船、湿滑黑礁 / Tidal caves, wrecked hull, slick black reefs；*闲人*：提竹篮翻找漂流物提醒涨潮危险的拾荒海客。 |
| `scar_well` | 淡水石井 / Freshwater Stone Well | (0, 2) | N:`scar_inn` | 是 / 0 | 否 | 是 | 海岸淡水泉眼、木制辘轳、清甜井水 / Coastal freshwater spring, wooden windlass, sweet well water；*闲人*：往水桶灌淡水的打水船员。 |
| `scar_ruins` | 远古海蚀遗迹 / Sea-Worn Ruins | (-2, 0) | E:`scar_harbor` | 否 | 否 | 否 | 海蚀断柱、潮汐祭坛、残破星图石碑 / Sea-worn columns, tidal altar, shattered star-chart stele；*闲人*：举着火把张望海雾的雇佣向导。 |

## **6.3 玩家初始档案（新存档与 reset 模板）**

* **初始位置**：`home`（寒舍 / Humble Cottage），`explored_rooms: ["home"]`，`explored_regions: ["pingan"]`。
* **先天四维**：开局 80 点自由分配（每项 10~30，省略则默认 `20, 20, 20, 20`）；默认面板气血 `100/100`、内力 `30/30`、精力 `80/80`、饱食度 `80/100`（若自定义根骨，气血上限与精力上限按 [Formulas_and_Schema.md](./Formulas_and_Schema.md) 公式实时计算）。
* **初始成长与资产**：`exp: 0`、`potential: 50`、银两 **30 两**（货币字段）；初始背包含干粮 x2、**麻绳 x1**（不可掉落/出售）、**水壶 x1**（不可掉落/出售，盛水 3/3）、**山河百灵卷 / 回响魔典（`spirit_scroll`）x1**（不可掉落/出售）。
* **初始武功**：基本内功 5 级、基本剑法 5 级、基本轻功 5 级（未激发特殊武功）。

## **6.4 武学清单（4 基本功 + 10 特殊武学/法术，上限 30/60 级，`skills.json` 数据驱动）**

所有武功/法术统一含 `tradition`（`wuxia`/`western`）、`scaling_attr`、`max_level`、`meditate_gain`、`exert` 与 `perform` 字段；支持 `force`/`sword`/`dodge`/`magic` 四槽位自由魔武混搭：

| 武功 ID | 中文名（默认） | 英文名（Style B） | 类别 | 关联基本功 | 上限 | 核心效果与解锁招式 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `basic_force` | 基本内功 | Basic *Neigong* | 基本功 | - | 60 | 决定内力上限增长速率与特殊内功/斗气上限。 |
| `basic_sword` | 基本剑法 | Basic Swordplay | 基本功 | - | 60 | 提升剑类武器命中与伤害，制约特殊剑法上限。 |
| `basic_dodge` | 基本轻功 | Basic *Qinggong* | 基本功 | - | 60 | 提升基础闪避率，制约特殊轻功上限。 |
| `basic_magic` | 基础冥想术 | Basic Arcana | 基本功 | - | 60 | 西方奥术入门，受悟性（`int`）驱动，制约特殊魔法上限。 |
| `tuna_force` | 基础吐纳诀 | Basic *Tuna* Breathing Art | 特殊内功 | `basic_force` | 30 | 打坐增益 `8 + floor(con/10)`；解锁 `exert recover`（15 内力回 35 HP）。 |
| `qingyun_sword` | 青云剑法 | Azure Cloud Swordplay | 特殊剑法 | `basic_sword` | 30 | 需装备剑；15 级解锁 `perform qingyun`（25 内力，1.8x + 1 `busy`）。 |
| `caoshangfei_dodge` | 草上飞 | Skimming the Grass (*Caoshangfei*) | 特殊轻功 | `basic_dodge` | 30 | 提升闪避、逃跑率与身法类 `check` 检定。 |
| `zhongnan_force` | 终南玄功 | Zhongnan Arcane *Neigong* | 特殊内功 | `basic_force` | 60 | 丘道长传授；打坐增益 `12 + floor(con/8)`；`exert recover`（20 内力回 60 HP）。 |
| `zhongnan_sword` | 全真七星剑 | Seven-Star Swordplay | 特殊剑法 | `basic_sword` | 60 | 丘道长传授；需装备剑；20 级解锁 `perform seven_stars`（35 内力，2.0x + 1 `busy`）。 |
| `yanyun_dodge` | 雁行步 | Wild Goose Step | 特殊轻功 | `basic_dodge` | 60 | 丘道长传授；中阶轻功，上限 60 级。 |
| `knight_aura` | 骑士斗气 | Knight's Aura | 特殊内功（西方） | `basic_force` | 60 | 罗兰教官传授；打坐增益 `14 + floor(con/8)`；`exert recover`（22 内力回 70 HP）。 |
| `spark_bolt` | 星火术 | Spark Bolt | 特殊魔法（西方） | `basic_magic` | 60 | 艾琳导师传授；需持法杖、`int` 结算；15 级解锁 `perform arcane_flare`（30 内力，2.1x + 1 `busy`）。 |
| `crusader_blade` | 十字斩剑术 | Cross-Slash Blade | 特殊剑法（西方） | `basic_sword` | 60 | 罗兰教官传授；需装备剑；18 级解锁 `perform cross_slash`（32 内力，1.95x + 1 `busy`）。 |
| `windstep_dodge` | 疾风步 | Zephyr Step | 特殊轻功（西方） | `basic_dodge` | 60 | 罗兰教官传授；西方迅捷身法，上限 60 级。 |

## **6.5 NPC 清单（共 59 名：平安镇 6 名 + 长安 7 名 + 天元城 7 名功能/战斗 + 22 名氛围 NPC + 12 名特色女伴 + 5 名西域/西境高阶男伴）**

### **6.5.1 平安镇核心 NPC（6 名）**

| NPC ID | 中英文名 | 房间 | 战斗权限与战力 | voice 口吻、商业/好感收益与关键交互 |
| :--- | :--- | :--- | :--- | :--- |
| `granny_zhang` | 张阿婆 / Granny Zhang | `alley` | 禁战（HP 50） | 慈祥唠叨、操心邻里；派发“寻回针线包”微任务；**好感 ≥10 时每日普通 `talk granny_zhang` 自动免费赠 1 份干粮**（触发 `affinity_perk`，与 `quest` 流程解耦）；通关后送别并提示城西官道已通。 |
| `xiaoer` | 店小二 / Inn Waiter (*Xiao'er*) | `inn` | 禁战（HP 60） | 市井圆滑、眼观六路；**出售干粮、桂花糕、烧鸡**（含 50% 回收）；派发“客栈打水”微任务；**好感 ≥10 时普通 `talk xiaoer` 透露破庙弱点**（置 `temple_intel_known = true`，首次对 Boss 战术检定一次性享 DC -2）。 |
| `shopkeeper` | 药铺掌柜 / Apothecary Keeper | `pharmacy` | 禁战（HP 70） | 精明稳重、言辞讲究；**专卖金创药**（含 50% 回收）；派发“药铺送药”微任务；**好感 ≥10 买药享 8 折（4 两）**。 |
| `master_lin` | 林教头 / Instructor Lin | `dojo` | 仅 `spar`（有效 25 级，HP 260，木剑 +4，加力 5） | 严厉沉稳、惜字如金；**出售精铁长剑**（含 50% 回收）；`talk` 免费传三套特殊武功 1 级；每日首次切磋指点（`+25 exp / +35 potential`）。 |
| `thug` | 泼皮无赖 / Street Ruffian | `road` | `spar` / `kill`（有效 8 级，HP 90，空手） | 嚣张怯懦、见势不妙便求饶；仅 `kill` 击败（HP ≤10% 触发 `npc_beg_mercy` 当即结束战斗或击倒）得 `+40 exp / +50 potential / +5 银两`；离场满 2 时辰（16 刻）或次日刷新。 |
| `bandit_boss` | 独眼刀客 / One-Eyed Saber Bandit | `temple` | 仅 `kill`（有效 22 级，HP 240，内力 120，鬼头刀 +10，默认加力 10，留蓝底线 25） | 粗鄙暴躁、吃暗亏必骂阵，识破偷袭则冷笑嘲讽；HP <50% 自动重斩一次，HP <35% 概率运功回气一次；支持硬刚与智取双路径；击败一次性结算 `+100 exp / +80 potential / +50 银两` 并解锁西往长安。 |

### **6.5.2 长安功能/剧情/战斗 NPC（7 名）**

| NPC ID | 中英文名 | 房间 | 战斗权限与战力 | 职责与交互 |
| :--- | :--- | :--- | :--- | :--- |
| `ca_master_qiu` | 丘道长 / Master Qiu | `ca_sword_hall` | 仅 `spar`（有效 35，HP 380，内力 200，武器 +16，加力 10） | 免费传授 3 门终南中阶武学（需 `boss_defeated == true`）；每日切磋指点（`+45 exp / +60 potential`）。 |
| `ca_escort_chief` | 赵总镖头 / Chief Escort Zhao | `ca_escort` | 仅 `spar`（有效 30，HP 320，内力 150，武器 +12，加力 8） | 派发「寻回镖牌」微任务；每日切磋指点（`+35 exp / +45 potential`）。 |
| `ca_innkeeper` | 醉仙楼掌柜 / Drunken Innkeeper | `ca_inn` | 禁战（HP 60） | 出售干粮、胡饼；派发「古井汲泉」微任务；好感 ≥10 透露长安 Boss 弱点（`changan_intel_known = true`，首次战术检定 DC -2）。 |
| `ca_apothecary` | 济世堂大夫 / Physician Shen | `ca_pharmacy` | 禁战（HP 70） | 出售金创药、玉露丸（好感 ≥10 享 8 折）；派发「济世送药」微任务。 |
| `ca_blacksmith` | 长安铁匠 / Chang'an Smith | `ca_smithy` | 禁战（HP 80） | 出售精铁长剑、百炼钢剑。 |
| `ca_desert_raider` | 沙盗斥候 / Desert Raider | `ca_west_gate` | `spar` / `kill`（有效 18，HP 160，内力 40，弯刀 +8，加力 4） | 可刷新练级怪（HP ≤10% 讨饶胜出，`+75 exp / +90 potential / +12 银两`，2 时辰或次日刷新）。 |
| `ca_outlaw_boss` | 铁面判官 / Iron-Mask Outlaw | `ca_back_alley` | 仅 `kill`（有效 32，HP 380，内力 180，钢刀 +16，加力 14，留蓝 35） | 长安阶段 Boss：重斩 1.5x / 回气 +55 HP；击败得 `+220 exp / +180 potential / +120 银两`，置 `changan_crisis_cleared = true` 并永久退场。 |

### **6.5.3 天元城东西两区功能/战斗 NPC（7 名）**

| NPC ID | 中英文名 | 房间 | 战斗权限与战力 | 职责与交互 |
| :--- | :--- | :--- | :--- | :--- |
| `ty_tea_host` | 听雨掌柜 / Teahouse Proprietor | `ty_teahouse` | 禁战（HP 60） | 出售干粮、胡饼、西域香茶；派发「喷泉取水」微任务。 |
| `ty_guild_elder` | 沈青崖 / Elder Shen Qingya | `ty_guildhall` | 仅 `spar`（有效 38，HP 420，武器 +18） | 派发「寻回印信」微任务；每日切磋指点（`+55 exp / +70 potential`）。 |
| `ty_archmage_lin` | 星火导师艾琳 / Magister Aylin | `ty_arcane_hall` | 仅 `spar`（有效 36，HP 360，武器 +16） | 免费传授 `basic_magic` 与 `spark_bolt`；每日切磋指点（`+55 exp / +70 potential`）。 |
| `ty_merc_captain` | 佣兵教官罗兰 / Captain Roland | `ty_west_street` | 仅 `spar`（有效 36，HP 400，武器 +18） | 出售星火法杖、骑士大剑；免费传授 `knight_aura`、`crusader_blade`、`windstep_dodge`；每日切磋（`+50 exp / +65 potential`）。 |
| `ty_alchemist` | 炼金师巴尔 / Alchemist Bal | `ty_alchemy` | 禁战（HP 70） | 出售玉露丸、星辉秘药（好感 ≥10 享 8 折）；派发「递送秘药瓶」微任务。 |
| `ty_tavern_keeper` | 黑麦老板娘 / Rye Tavern Matron | `ty_tavern` | 禁战（HP 60） | 出售胡饼、西域香茶；好感 ≥10 透露西域关门 Boss 弱点（`tianyuan_intel_known = true`，首次战术检定 DC -2）。 |
| `ty_sand_warlord` | 大漠魔剑客卡里姆 / Desert Spellblade Karim | `ty_west_gate` | 仅 `kill`（有效 40，HP 480，内力 240，武器 +20，加力 16，留蓝 40） | 天元城阶段 Boss：重斩 1.5x / 回气 +75 HP；击败得 `+320 exp / +260 potential / +180 银两`，置 `tianyuan_crisis_cleared = true` 并永久退场。 |

### **6.5.4 四座新城核心氛围 NPC（22 名 · `src/data/npcs.json`）**

统一模板约定：`"role": "ambient"`、`allowed_modes` 为 12 名武人/施法者 `["spar"]`、10 名纯市井文职 `[]`（执行 `fight` 返回 `NON_COMBAT_NPC`）、`merchant_items: []`（无商店、无任务）、`recruitable: true`、`capturable: true`、`respawn_shichen: null`，并按人设与城池梯度配置 `effective_level`、`hp_max`、`neili_max`、`weapon_atk`、`default_jiali`、`alignment_tag`、`initial_affinity`、`trait`（及 `assist_skills`）与 `fav_items`（12 名跨五城女伴清单详见 [Companions_and_Scroll.md](./Companions_and_Scroll.md) §5）。

| 城池 | 所在房间 | NPC ID | 中英文名 | `voice`（中 / 英） |
| :--- | :--- | :--- | :--- | :--- |
| 长安 | `ca_square` | `ca_storyteller` | 茶棚说书人 / Teahouse Storyteller | 摇扇拍木、抑扬顿挫，专讲关中江湖与终南旧闻（只说书闲聊，不卖货）。 / Rhythmic and theatrical; fans himself while spinning tales of Guanzhong Jianghu and Zhongnan legends (chat only, no wares). |
| 长安 | `ca_inn` | `ca_drunkard` | 醉仙楼酒客 / Boasting Drinker | 满脸通红、大舌头吹牛，逢人便夸当年单挑山贼的威风。 / Flushed and slurring; boasts loudly to anyone nearby about single-handedly routing mountain bandits. |
| 长安 | `ca_west_market` | `ca_hu_merchant` | 胡商驼夫 / Caravan Drover | 汉话带着胡音、爽朗豪迈，爱聊西行天元城的沙尘与奇货（只闲聊路况，不卖货）。 / Hearty with a Western accent; loves chatting about desert winds and curios on the road to Tianyuan (chat only, does not trade). |
| 长安 | `ca_west_gate` | `ca_west_sentry` | 西门老卒 / West Gate Veteran | 眯眼望向西边官道，提醒出城去天元城一定要备足干粮。 / Squints down the western post road; reminds travelers heading to Tianyuan to pack plenty of rations. |
| 长安 | `ca_back_alley` | `ca_alley_beggar` | 暗巷老乞丐 / Alley Beggar | 缩在墙根晒太阳、眼神精明，偶尔吐露几句含糊的江湖暗语。 / Slouched in a sunny corner with sharp eyes; mutters cryptic Jianghu slang now and then. |
| 天元城 | `ty_teahouse` | `ty_silk_broker` | 丝绸掮客 / Silk Broker | 精明客套、笑眯眯，边品茶边聊长安与君王城的货价差（只谈行情，不卖货）。 / Shrewd and polite; sips tea while comparing silk prices between Chang'an and King's City (chat only, no trade). |
| 天元城 | `ty_bazaar` | `ty_caravan_guide` | 丝路驼队向导 / Caravan Guide | 嗓音沙哑、见多识广，爱聊大漠风沙与东西方稀奇物产。 / Raspy-voiced and well-traveled; shares tales of desert storms and East-West rarities. |
| 天元城 | `ty_exchange` | `ty_abacus_clerk` | 钱庄算盘手 / Exchange Clerk | 噼里啪啦拨着算盘，解释各地银两银币在此如何通用折算。 / Clacks an abacus briskly; explains how eastern taels and western silver coins exchange seamlessly here. |
| 天元城 | `ty_tavern` | `ty_mercenary_boaster` | 吹牛佣兵 / Boastful Mercenary | 拍着黑麦酒杯大笑，吹嘘自己在西边见过巨龙与火球术。 / Slams his ale mug laughing, bragging about seeing dragons and fireballs out west. |
| 天元城 | `ty_arcane_hall` | `ty_spark_novice` | 秘术见习生 / Arcane Novice | 盯着漂浮烛火出神，兴奋地讨论东方的“内力”和“魔力”是否同源。 / Stares at floating candles, excitedly debating whether eastern Neili and western Mana share one root. |
| 天元城 | `ty_west_gate` | `ty_west_scout` | 西域斥候 / Frontier Scout | 披着风沙斗篷、干练警觉，提醒西去君王城路途遥远需备车马。 / Cloaked against the sand and alert; warns that King's City lies far west and favors a carriage. |
| 君王城 | `kc_east_gate` | `kc_gate_halberdier` | 狮心门戟兵 / Lionheart Halberdier | 站姿笔挺、口吻威严，盘问一句来意后便提醒城内禁斗。 / Ramrod-straight and stern; challenges newcomers briefly before warning against brawling inside the walls. |
| 君王城 | `kc_royal_square` | `kc_bard` | 广场吟游诗人 / Plaza Bard | 拨弄鲁特琴、辞藻华丽，吟唱白银骑士荣耀与王都八卦。 / Plucks a lute with florid verse, singing of Silver Knight glory and royal gossip. |
| 君王城 | `kc_cathedral` | `kc_quiet_pilgrim` | 祈祷朝圣者 / Quiet Pilgrim | 语调轻柔虔诚，感叹圣光大教堂的彩绘玻璃能抚平旅途疲惫。 / Soft-spoken and devout; remarks how the stained glass soothes a traveler's weariness. |
| 君王城 | `kc_inn` | `kc_gossip_squire` | 休假骑士侍从 / Off-Duty Squire | 边啃烤肉边眉飞色舞，热衷八卦骑士团比武与秘法高塔怪事。 / Chewing roast meat excitedly; loves gossiping about knightly tourneys and oddities at the Arcane Spire. |
| 君王城 | `kc_under_tavern` | `kc_hooded_drinker` | 兜帽酒客 / Hooded Drinker | 压低帽檐、声音沙哑，在阴影里低声聊着暗巷与黑市的风声。 / Hood pulled low, raspy voice; murmurs rumors of dark alleys and black-market whispers. |
| 斯卡布罗 | `scar_fair` | `scar_fair_bard` | 集市琴师 / Fairground Minstrel | 语气温和带点谜语味，常哼唱关于香芹、鼠尾草、迷迭香与百里香的古谣。 / Gentle and riddling; hums old ballads of parsley, sage, rosemary, and thyme. |
| 斯卡布罗 | `scar_herb_shop` | `scar_herb_sorter` | 晒草学徒 / Herb-Sorting Apprentice | 满身清香、细声细气，如数家珍地介绍店里晒干的四种招牌香草（只闲聊，不卖货）。 / Fragrant and soft-spoken; proudly describes the shop's four signature dried herbs (chat only, does not sell). |
| 斯卡布罗 | `scar_inn` | `scar_old_sailor` | 老水手 / Old Sailor | 叼着烟斗、嗓门粗哑，逢人便吹嘘迷雾海的幽灵船与海怪。 / Pipe clenched in teeth, gruff voice; spins tall tales of ghost ships and sea monsters in the mist. |
| 斯卡布罗 | `scar_harbor` | `scar_fisherman` | 码头渔夫 / Harbor Fisherman | 朴实健谈，晒着渔网闲聊潮汐变化与海蚀遗迹传来的怪声。 / Plainspoken and chatty; mends nets while talking of shifting tides and strange echoes from the ruins. |
| 斯卡布罗 | `scar_lighthouse` | `scar_lamp_keeper` | 添油灯塔仆役 / Lighthouse Keeper | 说话慢悠悠，守着旋转魔法灯火讲起海雾最浓时的奇景。 / Unhurried and calm; tends the rotating arcane beacon and recalls sights seen in the thickest sea fog. |
| 斯卡布罗 | `scar_ruins` | `scar_ruin_scholar` | 拓碑老学者 / Relic Scholar | 戴着单边镜临摹残破星图，喃喃自语这处海蚀遗迹绝非寻常建筑。 / Peers through a monocle copying shattered star charts, muttering that these ruins are no ordinary stonework. |

## **6.6 核心物品清单（15 类常规物品 + 9 件任务物件；银两为货币字段）**

v0.6.3 新增天元城 4 类常规物品与 3 件任务物件：`oak_staff`（星火法杖，+18 攻，40 银，法杖类）、`knight_greatsword`（骑士大剑，+28 攻，80 银，剑类）、`arcane_elixir`（星辉秘药，18 银，8 折 14 银，战中回 160 HP）、`spiced_tea`（西域香茶，6 银，+45 饱食/+55 精力）；任务物件 `guild_seal`、`alchemy_vial`、`fountain_jar`。v0.7.5 新增随身法宝 `spirit_scroll`（类型 `artifact`，`undroppable: true`，随 `region_theme` 动态显示为「山河百灵卷」/「回响魔典」）。

| 物品 ID | 中英文名 | 类型与售卖点 | 价格（银两） | 效果说明 |
| :--- | :--- | :--- | :--- | :--- |
| `iron_sword` | 精铁长剑 / Refined Iron Sword | 武器（剑）· 振远武馆 / 长安铁匠 | 10（卖 5） | 装备后攻击力 +12。 |
| `steel_sword` | 百炼钢剑 / Tempered Steel Sword | 武器（剑）· 长安铁匠铺 | 45（卖 22） | 装备后攻击力 +22，兼容所有剑法与绝招。 |
| `jinchuang_yao` | 金创药 / *Jinchuang* Healing Powder | 消耗品 · 回春药铺 / 济世堂 | 5（8 折 4；卖 2） | 立即恢复 60 气血（战中可用，触发抢攻/busy 抵消）。 |
| `yulu_wan` | 玉露丸 / Jade Dew Pill | 消耗品 · 济世堂 | 12（8 折 9；卖 6） | 立即恢复 120 气血（战中可用，触发抢攻/busy 抵消）。 |
| `ration` | 干粮 / Travel Rations | 消耗品 · 悦来客栈 / 醉仙楼 | 2（卖 1） | 恢复 40 点饱食度与 20 点精力。 |
| `osmanthus_cake` | 桂花糕 / Osmanthus Cake | 消耗品 · 悦来客栈 | 3（卖 1） | 恢复 30 点饱食度与 35 点精力。 |
| `roast_chicken` | 烧鸡 / Roast Chicken | 消耗品 · 悦来客栈 | 5（卖 2） | 恢复 80 点饱食度与 30 点精力。 |
| `hubing` | 芝麻胡饼 / Sesame Flatbread | 消耗品 · 醉仙楼 | 4（卖 2） | 恢复 65 点饱食度与 35 点精力。 |
| `hemp_rope` | 麻绳 / Hemp Rope | 初始道具（不可掉落/出售） | - | 专用于破庙爬横梁、设绊马索等沙盒与智取 `check` 检定（与歪脖子树彻底解绑）。 |
| `water_flask` | 水壶 / Water Flask | 初始道具（不可掉落/出售） | - | 盛水容量 3/3。`use water_flask` 每口恢复 **7 点饱食度（仅当当前饱食度 <21 时生效，最高把饱食度补至 21）+ 5 点精力**；在所有 `can_refill: true` 房间执行 `use water_flask --refill` 免费灌满。 |

*角色货币字段*：**银两 / 银币（`silver`）**，记录于 `player.json.silver`，在 `wuxia` / `crossroads` 区域演绎为“银两 / Silver *taels*”，在 `western_fantasy` 区域演绎为“银币 / Silver *coins*”，不占背包物品类目。

微任务临时物件（不可交易）：`sewing_kit`（针线包）、`herb_parcel`（草药包）、`water_bucket`（井水桶）、`escort_token`（威远镖牌）、`ca_herb_box`（济世药匣）、`spring_bucket`（槐荫泉桶）。

## **6.7 日常微任务清单（`src/data/quests.json`，每日子时一刻重置）**

* **并发、计次与跨日规则**：玩家可同时持有多个不同 `quest_id` 的微任务（同一 `quest_id` 同时限 1 项）；每日限次统一在**交付完成时**累加；跨子时一刻保留进行中的任务与任务物件，次日交付计入次日额度。
* **交付冲突优先级**：`talk <npc> quest [quest_id]` 支持可选 `[quest_id]` 精准指定；省略时固定**优先交付已满足条件的任务**（若同 NPC 同时有两条可交，一次按顺序结算一条并提示尚有另一项待交），无可交项时再尝试接取新任务。

| 任务 ID | 中英文名 | 派发 NPC | 完整指令流程 | 奖励与消耗 | 每日限次 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `find_sewing_kit` | 寻回针线包 / Lost Sewing Kit | 张阿婆 (`granny_zhang`) | `talk granny_zhang quest` 接取 -> 内核在 `square / well / inn` 随机刷出 `sewing_kit` -> 前往 `take sewing_kit` -> 回老柳巷 `talk granny_zhang quest` 交付。 | +20 exp / +25 potential / +2 银两 | 1 次/日 |
| `deliver_herbs` | 药铺送药 / Herb Delivery | 药铺掌柜 (`shopkeeper`) | `talk shopkeeper quest` 领 `herb_parcel`（内核随机指定收件人为 `granny_zhang` 或 `master_lin`）-> 直接向目标 NPC 执行 `talk <target_npc> quest` 交付领奖。 | +20 exp / +25 potential / +3 银两 | 3 次/日 |
| `ca_find_token` | 寻回镖牌 / Lost Escort Token | 赵总镖头 (`ca_escort_chief`) | `find_item`：随机刷于 `ca_square / ca_east_market / ca_west_market`，拾取后交回。 | +40 exp / +50 potential / +8 银两 | 2 次/日 |
| `ca_deliver_medicine` | 济世送药 / Chang'an Medicine Run | 济世堂大夫 (`ca_apothecary`) | `deliver_item`：送往 `ca_master_qiu` 或 `ca_escort_chief`。 | +35 exp / +45 potential / +6 银两 | 3 次/日 |
| `ca_draw_spring` | 古井汲泉 / Draw Locust Spring | 醉仙楼掌柜 (`ca_innkeeper`) | `fetch_action`：赴 `ca_well` 执行 `take spring_bucket`（耗 15 饱食、10 精力、推 2 刻），提回交差。 | +30 exp / +40 potential / +6 银两 | 3 次/日 |
| `ty_lost_seal` | 寻回印信 / Lost Guildhall Seal | 沈青崖 (`ty_guild_elder`) | `find_item`：随机刷于 `ty_bazaar / ty_east_street / ty_fountain`，拾取交回。 | +50 exp / +65 potential / +10 银两 | 2 次/日 |
| `ty_deliver_vial` | 递送秘药瓶 / Deliver Alchemy Vial | 炼金师巴尔 (`ty_alchemist`) | `deliver_item`：送往 `ty_archmage_lin` 或 `ty_merc_captain`。 | +45 exp / +60 potential / +9 银两 | 3 次/日 |
| `ty_brew_tea` | 喷泉取水 / Draw Fountain Water | 听雨掌柜 (`ty_tea_host`) | `fetch_action`：赴 `ty_fountain` 执行 `take fountain_jar`（耗 15 饱食、10 精力、推 2 刻），送回茶楼。 | +45 exp / +55 potential / +9 银两 | 3 次/日 |

# 7. CLI 指令集、JSON 信封与枚举契约

## 7.1 核心子命令清单（共 26 个顶层子命令，按 5 组归类）

所有子命令均支持 `--help` 自解释参数（Windows 用 `.\llmd.cmd`，macOS/Linux 用 `./llmd`；`debug_mode: true` 下均支持附加 `--seed <n>`）：

| 分组 | 子命令 | 典型调用示例 | 核心职责 |
| :--- | :--- | :--- | :--- |
| **存档、语言与历法 (3)** | `save` | `.\llmd.cmd save {list/new/load/copy/delete/reset} ...` | 列出存档、新建档（`[slot_id] --name "<名号>" [--attrs str,int,con,dex] [--lang zh/en] [--stdin]`）、读档、SL 备份、删档（删激活档同步置空 `active_slot` 与舆图）与原地重置（`reset/delete` 前自动静默备份至 `.llmd/backups/`）。 |
| | `lang` | `.\llmd.cmd lang {zh/en}` | 实时切换当前存档语言，更新 `meta.json` 并重绘 `map.svg`、`world_map.svg` 与 `ascii_map`。 |
| | `timefmt` | `.\llmd.cmd timefmt {shichen/clock/auto}` | 0 刻、战中放行。实时切换当前存档历法显示格式并写入 `meta.json.time_format`。 |
| **感知与移动 (6)** | `look` | `.\llmd.cmd look [target_id]` | 查看房间环境、出口、在场 NPC/地面物品（含 `well` 处激活 `fetch_water` 时动态露出的 `water_bucket`）与 `ambient_hints` 闲人提示，或细看目标。 |
| | `go` | `.\llmd.cmd go {north/south/east/west}` | 移动至相邻房间，推进 1 刻、耗 1 饱食/1 精力，重绘 `map.svg` 并注入记忆；若在城门向外方向无路可走且存在城际路线，`NO_EXIT` 的 `usage_hint` 提示使用 `travel {region_id}`。 |
| | `world` | `.\llmd.cmd world` | 0 刻、战中放行。返回已揭示城池列表（含邻接迷雾脱敏）与 `world_ascii_map`，并刷新 `game_play/image/world_map.svg`（不覆盖局部 `map.svg`）。 |
| | `travel` | `.\llmd.cmd travel {region_id} [--carriage]` | 仅在含对应出城路线的城门/官道执行；校验 `unlock_flag` 与（若乘马车）银两；饱食/精力不足时仍可出发并扣血至最低 1 HP（触发 `travel_exhausted`）；抵达后更新 `explored_regions` / `explored_rooms`、清战前 debuff 并重绘双图。 |
| | `status` | `.\llmd.cmd status` | 查看四维、动态状态、武功与熟练度进度、激发、加力、进行中任务（含 `action_room`/`item_id`/`desc`）及玩家记忆（数据挂载于顶层 `data`）。 |
| | `bag` | `.\llmd.cmd bag` | 查看银两、已装备武器、常规物品、水壶剩余口数与任务物件（数据挂载于顶层 `data`）。 |
| **养成与配置 (5)** | `train` | `.\llmd.cmd train {meditate/practice} [--skill {id}] [--shichen {1~6}]` | 在 `can_train` 房间打坐（上限或当前内力未满均可，每完成 1 时辰回满当前内力）或耗潜能练功，保留中断熟练度。 |
| | `enable` | `.\llmd.cmd enable {force/sword/dodge} {skill_id/none}` | 激发或卸下特殊武功；变更内功自动截断 `jiali`。 |
| | `jiali` | `.\llmd.cmd jiali {value}` | 设定战斗出招附带并消耗的内力值（`0 ~ 有效内功等级`）。 |
| | `rest` | `.\llmd.cmd rest` | 推进 2 时辰歇息：客栈 3 两全满；免费安全点需 `food >= 10`，耗 10 饱食、回 30% 气血并结算 2 时辰自然回复（+10 精力/+6 内力）。 |
| | `exert` | `.\llmd.cmd exert recover` | 战外独立运功疗伤（须激发 `tuna_force`，耗 15 内力回 35 气血，推 1 刻）。 |
| **交互与战斗 (8)** | `use` | `.\llmd.cmd use {item_id} [--refill]` | 装备武器、吃药、吃干粮、喝水或灌满水壶（`well` 携 `fetch_water` 未取水桶时附带 `quest_reminder`）；战中服药触发抢攻判定（对手 `busy` 免伤并减 1 `npc_busy`）。 |
| | `take` | `.\llmd.cmd take {item_id}` | 拾取地面物品，或于古井执行 `take water_bucket` 完成打水任务动作。 |
| | `trade` | `.\llmd.cmd trade {list/buy/sell} [item_id] [qty]` | 绑定当前房间商人（武馆/客栈/药铺）查看货单或买卖（原价 50% 回收，药铺好感≥10享8折）。 |
| | `talk` | `.\llmd.cmd talk {npc_id} [quest [quest_id]] [--affinity <-3..+3>]` | 触发 NPC 硬交互（免费学艺、接交微任务、好感福利与通关庆贺）、每日好感微调（上限 ±6）并拉取专属记忆。 |
| | `gift` | `.\llmd.cmd gift {npc_id} {item_id}` | 每日赠礼（+2/+4 好感，囚徒另 +8 顺从度）；`item.effects.hp > 0` 伤药对受伤 `party`/`scroll_guest`/`scroll_prison` 成员喂药回血不受每日 1 次限制。 |
| | `party` | `.\llmd.cmd party {list/recruit/dismiss/swap/set-combat/stance} ...` | 管理 3 人随行小队、入卷客居轮换、指定主战位及切换三姿态（`assist`/`guard`/`support`，`stance` 与 `list` 战中放行）。 |
| | `scroll` | `.\llmd.cmd scroll {open/close/focus/capture/spar/release} ...` | 展卷入画、切焦、`world_room` 战外强捉、禁制区 1v1 幻境切磋驯服，以及达标私交解禁或放逐。 |
| | `fight` | `.\llmd.cmd fight {npc_id} [--mode {spar/kill}] [--stance {aggro/defend/evade}] [--action {attack/perform/exert/flee/capture/summon}] [--target {npc_id}]` | 发起或继续分段战斗（续战可省 `--mode`），支持战中残血 `capture` 与 `summon` 临阵换人，持久化 `active_combat`，返回 3~5 招战报与垃圾话/通关事件。 |
| **沙盒与辅助 (4)** | `check` | `.\llmd.cmd check --skill {attr/skill} --diff {easy/normal/hard} [--target {npc_id} --tactic {ambush/impaired/unbalanced}] [--cost {neili:n/jingli:n}]` | 执行 TRPG 检定；带 `--target --tactic` 时校验在场死斗 NPC、强制最低 DC 14、成功直挂战术劣势、成败均写 `alerted`；战中仅允许 `impaired/unbalanced`。 |
| | `event-effect` | `.\llmd.cmd event-effect [--silver {n}] [--hp {n}] [--neili {n}] [--affinity {npc:n}] [--flag {k=v}]` | 落实即兴支线奖惩，受每日非对称好感上限（+8/-15）与 `sb_` Flag 前缀约束。 |
| | `memory` | `.\llmd.cmd memory add --target {id} [--pin] [--stdin] "{纪事}"` | 写入长线江湖软纪事，支持 `--pin` 置顶与 `--stdin` 安全输入。 |
| | `guide` | `.\llmd.cmd guide {combat/companion/memory/sandbox/scroll}` | 按需读取详细规则模块（正文挂载于顶层 `data`，战斗中同样放行）。 |

## 7.2 统一 JSON 通信信封协议

所有命令的标准输出（stdout）**一律输出紧凑单行 UTF-8 JSON**：

```json
{
  "ok": true,
  "active_slot": "xiaoyao",
  "lang": "zh",
  "hud": {
    "player_name": "沈浪",
    "region_name": "平安镇",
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
    "region_id": "pingan",
    "region_theme": "wuxia",
    "room_id": "home",
    "exits": ["west"],
    "travel_routes": [],
    "npcs": [],
    "items": [],
    "ambient_hints": [],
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
* **context.ascii\_map**：数据驱动渲染的带 `|` 纵向连线紧凑字符地图（按当前 `region_id` 过滤房间、动态计算包围盒并从 `exits` 自动推导连线；输出 `2 * rows - 1` 行：平安镇 5 行、四座大城 9 行），按当前 `lang` 与 `explored_rooms` 实时生成，供不支持本地 SVG 渲染的 CLI 客户端直接内联展示。中文版宽度严格不超过 72 列（80 列终端零折行）。
* **context.travel\_routes & context.ambient\_hints**：非城门房间 `travel_routes` 为 `[]`；城门房间列出可出发的目标城 ID、名称、建议等级、是否解锁、徒步与马车消耗。`ambient_hints` 为当前语言下的街头闲人氛围提示数组（未配置时为 `[]`）。
* **context.items（动态任务物件提示）**：当 `fetch_water` 处于激活状态、玩家位于 `well` 且背包尚无 `water_bucket` 时，`context.items` 与 `look` 自动露出 `{ id: "water_bucket", name, action_hint: "take water_bucket" }`，执行 `take water_bucket` 后自动移除。
* **context.scroll_scene & 三级投影**：`in_scroll` 模式下挂载 `context.scroll_scene`（`spotlight` 上限 4 张完整卡、`other_roster` 极简名册、`scene_hook`），并隔离外界 `exits`/`npcs`/`items`；`bag`、`jiali`、`enable`、`train`、`use`、`rest` 等纯数值指令采用 `projection: "minimal"` 省略队友与画卷 `voice`/记忆。

# **7.3 统一错误码与事件类型枚举表**

## **错误码枚举（ok: false，退出码一律为 0，共 41 个）**

| 错误码 (error.code) | 触发条件 |
| :---- | :---- |
| `NO_ACTIVE_SAVE` | 无激活存档时调用游玩命令 |
| `SAVE_NOT_FOUND` / `SAVE_ALREADY_EXISTS` / `SAVE_VERSION_INCOMPATIBLE` | 读档/复制/删档目标不存在、新建槽位重名，或存档 `schema_version` 非 `"0.7.5"` |
| `INVALID_ARGS` / `INVALID_LANG` / `INVALID_ATTRS` / `INVALID_TIME_FORMAT` | 缺少必填参数、含路径穿越字符（`/` `\` `..`）、战中传入 `ambush`、不支持语言代码、四维配点超限或总和非 80、无效 `timefmt` 值或不存在的 `region_id` |
| `IN_COMBAT` / `NOT_IN_COMBAT` | 战斗中调用非白名单命令，或在非战斗状态调用战中限定动作 |
| `IN_SCROLL` / `NOT_IN_SCROLL` | 画卷 `in_scroll` 模式下调用外界专属命令，或在外界调用画卷专属命令 |
| `NON_COMBAT_NPC` / `COMBAT_MODE_FORBIDDEN` | 攻击非战斗 NPC、对非死斗 NPC 使用战术 `check`、对导师死斗、对 Boss 切磋、向外界死斗怪 `talk --affinity`/`gift`，或战中切换模式 |
| `NO_EXIT` / `ENTITY_NOT_FOUND` | 移动方向无路（若在城门且有出城路线则 `usage_hint` 提示 `travel`），或目标 NPC / 物品不在当前作用域 |
| `REGION_LOCKED` / `NO_TRAVEL_ROUTE` / `ALREADY_IN_REGION` | 目标路线存在未满足的 `unlock_flag`、当前房间非对应城门或无直达路线、试图 `travel` 至当前所在城池 |
| `ACTION_FORBIDDEN_IN_ROOM` | 在不满足 `can_rest` / `can_train` / `can_refill` 的房间执行对应指令 |
| `SKILL_REQUIREMENT_UNMET` | 未激发 `tuna_force` 调用 `exert`、未装备剑/法杖施展对应武学、等级未达绝招门槛或超 `max_level` |
| `INSUFFICIENT_RESOURCE` | 银两（含 `--carriage` 雇车费）、内力（含驱使囚徒出战门槛）、精力、饱食度（含免费打盹 `food < 10`）、潜能或水壶水量不足 |
| `ITEM_UNDROPPABLE` | 尝试出售、丢弃或赠送不可掉落道具（麻绳、水壶、山河百灵卷、任务物件或 `qty < 2` 的已装备武器） |
| `TARGET_ALREADY_ALERTED` | 当日已对该目标发动过战术 `check`，或对其 `daily_capture_locked` 战外强捉失败过 |
| `FEATURE_DISABLED` / `SANDBOX_CAP_EXCEEDED` | 对应 `config.json` 开关关闭，或 `event-effect` 超出当日上限 |
| `RESERVED_FLAG_FORBIDDEN` | 试图通过 `event-effect --flag` 覆写系统保留键 |
| `QUEST_LIMIT_REACHED` / `QUEST_NOT_ACTIVE` | 微任务达到当日上限、同 `quest_id` 重复接取，或未接任务直接执行 `take water_bucket` |
| `PIN_LIMIT_EXCEEDED` | 单个实体置顶纪事已达 `max_pinned_memories_per_entity` 上限 |
| `PARTY_FULL` / `SCROLL_PRISON_FULL` | `party swap` 满员且未指定替换对象，或禁制区已达 `1 + floor(max_level / 10)` 上限 |
| `AFFINITY_TOO_LOW` / `ALIGNMENT_INCOMPATIBLE` | 好感度未达招募门槛，或 `effective_level >= 30` 且无 `personal_bond` 的目标与主角正邪相悖 |
| `NPC_NON_RECRUITABLE` / `NPC_NON_CAPTURABLE` | 对不可招募（固定功能/未解禁死斗怪）或不可捕获（固定功能 NPC）目标执行招募/捕获 |
| `TARGET_NOT_WEAKENED` / `TARGET_TOO_STRONG` | 战中捕获血量未 `< 30%`（或对死斗怪直接战外捕获），或战外目标 `effective_level > player.max_level + 12` |
| `DAILY_GIFT_DONE` / `PRISONER_NOT_REFORMED` / `ALLY_ALREADY_RETREATED` | 当日已赠礼且目标满血或在 `world_room`、囚徒好感未达基础门槛试图解禁、或已退场伙伴本场不可再召唤 |

## **事件类型枚举（events\[\].type，共 46 个）**

| 事件类型 | 触发场景与 GM 演绎指引 |
| :---- | :---- |
| `train_complete` / `train_interrupt` / `qi_deviation` | 修炼完成、因资源耗尽/上限中断、或 2% 走火入魔扣血减蓝 |
| `combat_segment` / `combat_flee` / `combat_spar_end` | 分段战报数组、逃跑成败结果、切磋点到为止收手 |
| `combat_heal_counter` | 战中服金创药触发对手趁隙抢攻 1 招（或因对手 `busy` 免伤并扣减 1 招 `npc_busy`） |
| `combat_boss_skill` | 阶段 Boss 触发重斩或运功回气 |
| `ambush_triggered` / `ambush_spotted` | 开战首段战术劣势生效 / 识破偷袭，**强制对手按 `voice` 飙 1\~2 句江湖垃圾话** |
| `npc_beg_mercy` | 泼皮无赖等可刷新野怪 `kill` 血量 ≤10% 讨饶认输、当即结束战斗并结算奖励 |
| `player_defeated_rescued` | 死斗归零重伤抬回当前城池 `rescue_room`、扣 30% 银两并自动写入战败纪事 |
| `demo_cleared` / `region_unlocked` / `boss_defeated` | 击败独眼刀客一次性结算并解锁长安，或击败/捕获各地阶段 Boss（写入 `defeat_flag`） |
| `region_traveled` / `region_discovered` / `travel_exhausted` | 城际旅行完成、首次踏入新城镇、饱食/精力不足强行赶路触发力竭扣血（最低保留 1 HP） |
| `timefmt_changed` | 历法格式切换成功 |
| `check_result` / `debuff_applied` / `debuff_expired` | 检定四档结果、战术劣势直挂成功、离场或超 2 刻自动失效 |
| `quest_accepted` / `quest_completed` / `affinity_perk` | 微任务接交、药铺 8 折、张阿婆赠粮、店小二等透露 Boss 弱点 |
| `save_reset_complete` | 歪脖子树挂剑归隐重开（已完成静默备份） |
| `gift_given` / `party_recruited` / `party_dismissed` / `party_swapped` | 赠礼与喂药回血、招募入队或直入客居区、暂歇/送回、客居轮换 |
| `companion_action` / `companion_retreat` / `companion_furious_leave` | 主战三姿态协同与 `field_care` 战后包扎、伙伴 `<= 20%` 安全退场、强捉良民致正道跟班震怒离队 |
| `scroll_opened` / `scroll_closed` / `spotlight_shifted` | 展卷入画、收卷退回外界、`in_scroll` 下 4 卡 `spotlight` LRU 切焦 |
| `capture_window_opened` / `capture_success` / `capture_failed` / `betrayal_triggered` | 首触 `<30%` 捕捉窗口提醒、捕获入禁制区/杂兵克隆、捕获失败（战中遭免费抢攻）、背刺熟人跌至 `-80` |
| `prisoner_disobey` / `prisoner_backlash` / `scroll_ally_recalled` / `scroll_spar_complete` / `prisoner_released` | 囚徒抗命嘲讽、低顺从反噬扣血收回、段末缺蓝收回、幻境切磋结算、私交解禁或放逐 |

# **8\. GM 宪章、多客户端自动加载与视觉媒体规范**

# **8.1 多客户端入口与模块化 GM 宪章**

* **多客户端自动加载与核心宪章（`game_play/AGENTS.md`，控制在 8KB / 8192 字节以内；`CLAUDE.md` / `GEMINI.md` 为 2 行 `@./AGENTS.md` 导入桥接）**：将完整 GM 宪章直接收敛于 `game_play/AGENTS.md` 作为唯一真源（避免长对话 `/compact` 压缩丢规则），`CLAUDE.md` 与 `GEMINI.md` 通过 `@./AGENTS.md` 原生内联导入；采用清晰 5 大板块结构：  
  1. **绝对红线与安全传参**：唯一入口 `.\llmd.cmd` / `./llmd`，严禁读写 `.llmd/` 与上级目录，严格遵守软错误纪律；长文本优先使用全角引号或 `--stdin`（配合 PowerShell 单引号 here-string / Bash heredoc）。  
  2. **开局、配点、读档与挂剑重开**：开局先 `save list`，引导留名号与可选四维配点，歪脖子树仅以"挂剑归隐"触发 `save reset --confirm`。  
  3. **语言跟随、区域文风与单货币异名**：严格跟随 JSON `"lang"` 与 `context.region_theme` 自动切换叙事笔法——`wuxia` 保持克制白描武侠风（英文用 Wuxiaworld 拼音风），`crossroads` 呈现丝路东西交汇感，`western_fantasy` 切换为冷峻剑与魔法奇幻风；`silver` 在 `wuxia`/`crossroads` 称“银两 / Silver taels”，在 `western_fantasy` 称“银币 / Silver coins”；`spirit_scroll` 随区域切为「山河百灵卷」/「回响魔典」；明确固定功能 NPC 与可结伴氛围/女伴 NPC 的交互边界。  
  4. **GM 姿态、经典 MUD 排版与「无卡禁言」**：冷峻天道、遵循 `gm_hint`、固定顶部单行 HUD（含精力/饱食）、白描正文、禁 1/2/3 菜单、真 NPC 粗体区分（`context.npcs`/`party`/`scroll_scene` 实体用 `**名字**` 加粗，`ambient_hints` 背景路人不加粗）、严守「无卡禁言」（未在本轮 JSON 拿到 `voice` 卡的角色严禁代生成台词）与「有卡互动·活跃氛围」（鼓励挑 1~2 名持 `voice` 卡的在场 NPC/同伴自然搭话接茬）、支持 `ambush_triggered`/`ambush_spotted` 江湖骂阵、默认以代码块原样输出 `context.ascii_map`。  
  5. **26 子命令速查表与按需 guide**：补齐 `world`、`travel {region_id} [--carriage]`、`timefmt {shichen|clock|auto}`、`gift`、`party`、`scroll` 及 `train --skill`、`fight --mode` 等必填参数提示，按需读取 `guide combat / companion / memory / sandbox / scroll`。

# **8.2 视觉媒体双轨呈现（ascii\_map 默认 \+ map.svg / world\_map.svg）**

* 每次移动、城际旅行、开档、读档、重置或切语，内核采用**数据驱动渲染器**按当前 `region_id` 过滤房间并从 `exits` 推导连线，同步刷新局部 `game_play/image/map.svg` 与世界 `game_play/image/world_map.svg`（`world` 指令仅刷新 `world_map.svg` 而不覆盖 `map.svg`；删去当前激活档时同步清理两张 SVG）。  
* **默认展示策略**：`game_play/AGENTS.md` 默认一律以代码块原样输出 `context.ascii_map`（中文不超过 72 列确保 80 列终端零折行；英文按区域网格稳定输出对应行数：平安镇 5 行、四座大城 9 行），确保在所有 CLI 客户端稳定显示；仅当玩家明确要求查看矢量图时，可提示在编辑器中打开 `./image/map.svg` 或 `./image/world_map.svg`。

# **9\. 验收清单与后续演进方向**

# **9.1 核心验收用例（T1～T30，共 30 条）**

1. **沙箱隔离、多入口加载与四维配点验收**：在工作区仅打开 `game_play/`，验证自动加载 `AGENTS.md`（及 `CLAUDE.md` / `GEMINI.md` `@./AGENTS.md` 桥接）且写入 `.llmd/` 无沙箱越权拦截；`save new` 测试自定义 80 点四维、路径穿越字符拦截（返回 `INVALID_ARGS`）与省略 `slot_id` 自动生成，验证冷启动 `save list` 的 `data` 载荷与 `hud: null`，验证新版 HUD（30 两、精力/饱食）且无 1/2/3 菜单。  
2. **Windows PowerShell 编码与特殊字符安全通道验收**：在 Windows PowerShell 7（及配置 UTF-8 的 5.1）下以 `.\llmd.cmd` 运行，通过单引号 here-string 管道测试含中文与英文引号/特殊字符的 `memory add --stdin` 与 `--name`，确认无乱码、无截断且 JSON 合法。  
3. **10 房能力矩阵、双轨舆图与水壶/商店分工验收**：遍历 10 房验证 `map.svg` 与 5 行带连线 `ascii_map` 同步更新；验证武馆买剑、客栈买干粮、药铺专卖金创药及 50% 回收；验证 `use water_flask`（饱食 ≥21 时仅回 \+5 精力不涨饱食）与 `--refill` 灌满，且麻绳/水壶不可售。  
4. **日常微任务并发、跨日与好感收益闭环验收**：验证同时接取多条不同微任务（同 ID 限 1 项）、跨日保留任务物、交付时计次（针线包 1 次/日、送药 3 次/日、打水 3 次/日）与同 NPC 优先交付冲突消歧；刷好感 ≥10 验证药铺 8 折、普通 `talk` 触发张阿婆赠粮与店小二破庙弱点一次性 DC \-2。  
5. **侠客行武学、数值公式、回蓝与节流验收**：免费向林教头学 3 套武功 1 级（自动写拜师纪事）-\> 切磋指点（+25 exp / \+35 potential）-\> `enable` 激发（验证切换内功截断 `jiali`、未激发吐纳诀禁 `exert`）-\> `train --shichen` 验证升级消耗公式、中断保留 `progress`、上限封顶后空蓝仍可打坐回满、打坐 `hp_max` 顺涨与 2% 走火入魔 \-\> 免费打盹需 `food >= 10` 并结算自然回复（+10 精力/+6 内力）、每推进 1 时辰自然回 \+5 精力/+3 内力、切日子时一刻（`total_ke` 跨 96 整数倍）重置每日计数。  
6. **战斗权限、白名单、动作节奏与服药/战中 check 验收**：验证非战斗 NPC 禁战、林教头仅 `spar`、Boss 仅 `kill`、泼皮 `kill` 至 ≤10% 讨饶当即胜出；验证 `jiali` 扣蓝与 Boss 25 蓝保底线；验证 `fight --action perform` 结算后暂停、战中服药遇对手 `busy` 免伤并扣减 `npc_busy`、逃跑后对手满血；战中尝试 `go` 返回 `IN_COMBAT`，而 `guide/lang/save copy/memory add` 正常放行。  
7. **智取 Boss、护栏、垃圾话与通关闭环验收**：验证 `check` 修正公式、`--target` 合法性校验、战中禁 `ambush`、`--tactic` 强制最低 DC 14（含一次性破庙情报 DC \-2）、无论成败均写 `alerted` 禁二次偷袭、战外 Debuff 离场或超 2 刻失效而开战后移交 `active_combat` 停表、关 `enable_sandbox_effects` 仍可智取；验证 Boss 骂阵、重斩/回气 AI、击败结算、`demo_cleared` 结语与镇民庆贺。  
8. **死斗抬回寒舍、删档清理与挂剑归隐静默备份验收**：死斗归零验证不扣 `exp`/武功、自动抬回寒舍（扣 30% 银两、推 2 时辰、自动写战败纪事）；古井歪脖子树"挂剑归隐"触发 `save reset --confirm`，验证 `.llmd/backups/` 生成静默备份且状态与地图重置回 Day 1；验证删除当前激活档时 `active_slot` 置空并清理旧 `map.svg` 与 `world_map.svg`。  
9. **沙盒红线、绝对值上限与软错误验收**：验证 `max_hp_change` 累计绝对值、`max_affinity_gain`/`max_affinity_loss` 分 NPC 非对称计费、`sb_` Flag 前缀及拒绝覆写 `boss_defeated` / `temple_intel_*`；所有拒绝均返回退出码 0。  
10. **置顶记忆、跨会话继承与 `gm_hint` 防漂移验收**：测试 `memory add --pin`（超 2 条返回 `PIN_LIMIT_EXCEEDED`）在 FIFO 淘汰中常驻；跨会话与多档切换无串档；长对话触发 `gm_hint` 提醒。  
11. **双语切换、刻位精度与跨语记忆验收**：中文存档切英文验证 `Q1~Q8` 刻位、`save list` 实时渲染、`map.svg`/`ascii_map` 同步切换与 Wuxiaworld 译风直译旧记忆。

12. **v0.6.1 存档兼容策略演进与平安镇出镇门槛（T12）**：v0.7.5 起 `loadSave()` 对旧版存档返回 `SAVE_VERSION_INCOMPATIBLE` 而 `save list` 正常列显；未击败独眼刀客在 `road` 执行 `travel changan` 返回 `REGION_LOCKED`；击败或捕获 Boss 触发 `region_unlocked` 后，`travel changan` 与 `--carriage` 正常通行，长安以西 3 条路线无硬锁直达斯卡布罗；无效 `region_id` 返回 `INVALID_ARGS` 且不泄露未揭示城名。
13. **v0.6.1 双层舆图、邻接迷雾、全图对称性与氛围分层验收（T13）**：验证 `world` 仅在 `world_ascii_map`、`world_map.svg` 与 `data.regions` 中暴露已探索城池及其紧邻城池，`world_map.svg` 与局部 `map.svg` 互不覆盖且随 `save`/`lang` 同步刷新或清理；自动化脚本校验全图 57 个房间所有 `exits` 100% 双向对称、同城坐标无重叠、平安镇 `ascii_map` 为 5 行、四座大城为 9 行（中文 ≤72 列）；校验 22 名新城氛围 NPC 均支持 `look`/`talk` 且 `fight` 返回 `NON_COMBAT_NPC`，各新房间 `ambient_hints` 中英完备。
14. **v0.6.1 跨城资源校验、防软锁与异地重伤复活（T14）**：验证 `--carriage` 银两不足返回 `INSUFFICIENT_RESOURCE` 且原位不动；验证饱食/精力不足时 `travel` 仍可出发并触发 `travel_exhausted`（最低保留 1 HP，绝不软锁）；验证 `travel` 期间跨日重置生效、保留 `+3 内力/时辰` 但不白嫖自然精力回复，抵达后记录 `entry_room` 并清除战前 debuff；通过状态注入/单元测试验证在长安、天元城、君王城、斯卡布罗死斗战败分别抬回各自 `rescue_room`。
15. **v0.6.1 双历法实时切换、纪事动态格式化与零回归（T15）**：测试 `timefmt clock` / `shichen` / `auto` 在中英文下的输出格式，校验 `total_ke = 33` 严格对应 `辰时二刻` / `08:15`，跨 `total_ke = 96` 时两种历法日期同步进位；校验新写入纪事按当前语言与历法动态渲染而老条目平滑回退；`acceptance.test.js` 全部 T1～T11 用例 100% 保持零行为回归（`stage1.test.js` 静态数量断言同步更新为 57 房 / 28 NPC / 23 命令 / 27 错误码 / 25 事件类型）。
16. **v0.6.2 技能泛化与突破 30 级上限（T16）**：验证 `skills.json` 的 `tradition`/`scaling_attr`/`exert`/`perform`/`meditate_gain`；基本功与终南武学可练至 30 级以上，而平安镇入门武学保持 30 级上限；激发 `zhongnan_force` 后 `exert recover` 耗 20 内力回 60 HP；激发 `zhongnan_sword` 20 级可施展 `seven_stars`。
17. **v0.6.2 长安门派拜师、商店与装备闭环（T17）**：验证丘道长传艺、赵总镖头与丘道长每日切磋指点；长安三家商店买卖与 50% 回收、百炼钢剑加攻、玉露丸战中回 120 HP、胡饼回饱食精力及济世堂好感 8 折。
18. **v0.6.2 长安 3 个日常微任务数据驱动闭环（T18）**：验证 `ca_find_token`、`ca_deliver_medicine`、`ca_draw_spring`（含 `ca_well` 动态露出 `spring_bucket` 与 `take spring_bucket`）并发、限次与交付。
19. **v0.6.2 长安战斗梯度与阶段 Boss 闭环（T19）**：验证沙盗斥候击败奖励与刷新；醉仙楼掌柜好感 ≥10 触发 `changan_intel_known` 一次性 DC -2；铁面判官击败写入 `changan_crisis_cleared` 且永久退场；全套 T1～T15 零回归。
20. **v0.6.3 `basic_magic`、法杖与悟性施法（T20）**：验证 `enable magic spark_bolt`、持 `oak_staff` 按 `int` 结算伤害与 `arcane_flare` 绝招（30 内力 / 2.1x + 1 `busy`），以及 `steel_sword` / `knight_greatsword` 动态武器攻击力。
21. **v0.6.3 东西方魔武混搭构筑（T21）**：验证 `zhongnan_force` + `spark_bolt` + `yanyun_dodge` 与 `knight_aura` + `zhongnan_sword` + `windstep_dodge` 混搭生效，`knight_aura` 运功耗 22 内力回 70 HP、`crusader_blade` 施展 `cross_slash`。
22. **v0.6.3 天元城东西两区导师、商店与微任务（T22）**：验证艾琳导师、罗兰教官与沈青崖传艺/切磋；`arcane_elixir` 战中回 160 HP 与炼金师好感 8 折、`spiced_tea` 恢复；`ty_lost_seal`、`ty_deliver_vial`、`ty_brew_tea` 并发与交付。
23. **v0.6.3 天元城阶段 Boss 与零回归（T23）**：验证黑麦老板娘好感 ≥10 触发 `tianyuan_intel_known` 一次性 DC -2，击败大漠魔剑客卡里姆写入 `tianyuan_crisis_cleared` 且永久退场；全套 T1～T19 零回归。
24. **v0.7.5 善恶向性、分级招募与向性拒招（T24）**：验证 `alignment` 触发源与 11 档好感区间；验证 `gift` 每日限次与喂伤药不限次回血、向性相合 `-10` / 低阶相悖 `+15` / 高阶（`>= 30`）相悖返回 `ALIGNMENT_INCOMPATIBLE`、以及固定功能 NPC 与死斗怪 `NPC_NON_RECRUITABLE`。
25. **v0.7.5 三人小队、三姿态与四类特质（T25）**：验证 3 人上限与超员直入 `scroll_guest`、`party swap` 空位拉人/满员互换、`party dismiss` 暂歇与 `--return` 送回/远遁及 `combat_ally_id` 级联清理；验证 `assist`/`guard`/`support`、20% 退场与 `summon` 换人；验证 `guide`/`spar_partner`/`check_assist`/`field_care` 生效。
26. **v0.7.5 战中捕 Boss、杂兵克隆与统一结算（T26）**：验证 `<30%` 捕捉窗口与 `TARGET_NOT_WEAKENED` 前置拦截、捕获失败免费抢攻、捕获 `bandit_boss` 与击杀共享 `defeat_flag` 及全城 `+12` 好感；验证 `thug` 捕获克隆 `thug_1`、迁移旧纪事、原槽位刷新及 `repeatable` 槽位互不串号。
27. **v0.7.5 战外强捉、背刺与正道离队（T27）**：验证对 `effective_level > max_level + 12` 目标返回 `TARGET_TOO_STRONG` 零副作用、失败写 `daily_capture_locked`；验证背刺触发 `betrayal_triggered`（`-80` 好感、`-30` 向性）、同房目击 `-15` 与正道跟班 `companion_furious_leave` 离队及 `demote_oldest` 置顶防溢出。
28. **v0.7.5 囚徒驱使、抗命反噬与卷中切磋解禁（T28）**：验证禁制区容量 `1 + floor(max_level / 10)`、开战缺蓝跳过入场、低顺从 `prisoner_disobey` / `prisoner_backlash`（`hp >= 1`）与段末缺蓝 `scroll_ally_recalled`；验证 `scroll spar` 满血满蓝快照还原、每日首胜奖励、`PRISONER_NOT_REFORMED` 拦截与 `scroll release` 私交解禁豁免。
29. **v0.7.5 物理隔离、状态锁与 `scroll_scene` 投影（T29）**：验证 `in_scroll` 下 `IN_SCROLL` / `NOT_IN_SCROLL` 作用域、`look` 与 `hud.room_name` 双文化切换、`context` 外界字段全空、`spotlight` `2+2` 4 卡上限与 LRU 切焦、以及 `projection: "minimal"` 省略队友/画卷 `voice`。
30. **v0.7.5 `SAVE_VERSION_INCOMPATIBLE` 与跨城 Boss 声望（T30）**：验证 `loadSave()` 对非 `"0.7.5"` 旧档返回 `SAVE_VERSION_INCOMPATIBLE` 而 `save list` 正常列出；验证击败阶段 Boss 后原籍非囚徒可招 NPC `+12` 好感。

# **9.2 v0.6.2+ 演进路线**

* **v0.6.2**：`skills.json` 泛化（`tradition`、`scaling_attr`、数据驱动 `exert`/`perform`）、放宽 30 级武功上限、长安武林门派与剧情/功能 NPC 落地。
* **v0.6.3**：天元城东西两区功能 NPC 填充、引入 `basic_magic` 与首批西方入门斗气/法术、魔武混搭构筑闭环。
* **v0.7.5**：善恶向性、12 位特色女伴与 22 位氛围 NPC 补全、三人随行小队（三姿态协同 + 四类生活特质）、山河百灵卷 / 回响魔典双区捕获与驱使、上下文防爆投影与 `SAVE_VERSION_INCOMPATIBLE` 存档门禁落地。
* **后续规划**：`travel` 官道随机遭遇、区域化 `guides.json`、君王城（西方王都）与斯卡布罗（西境海港与终局遗迹）剧情/势力/Boss 内容填充、`docs/` 同步，以及单目录绿色编译分发与 SQLite 迁移。

## **相关附属文档**

- **同伴结伴、善恶向性与山河百灵卷系统**：已拆分为独立文档 [Companions_and_Scroll.md](./Companions_and_Scroll.md)，详见 [GDD/README.md](./README.md)。
- **核心数值公式与静态 Schema**：已拆分为独立文档 [Formulas_and_Schema.md](./Formulas_and_Schema.md)（原附录 A / B），详见 [GDD/README.md](./README.md)。
- **版本变更记录**：统一维护于根目录 [`CHANGELOG.md`](../CHANGELOG.md)。
- **仓库实时落地文件**：[`game_play/AGENTS.md`](../game_play/AGENTS.md)、[`game_play/CLAUDE.md`](../game_play/CLAUDE.md)、[`game_play/GEMINI.md`](../game_play/GEMINI.md)、[`README.md`](../README.md)、[`README.en.md`](../README.en.md)、[`README.zh.md`](../README.zh.md)。

