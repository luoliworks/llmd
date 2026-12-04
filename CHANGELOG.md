# Changelog

## v0.6.3 (2026-12-03)
- **天元城（第 3 章）与东西方混修体系**：
  - 新增西方基础魔法 `basic_magic` 与 `magic` 激发槽位，新增 5 门西方/混修技能（`basic_magic`、`knight_aura`、`spark_bolt`、`crusader_blade`、`windstep_dodge`），总计 14 门武功与魔法，支持「骑士斗气 + 东方剑法」等跨体系混搭。
  - 新增天元城 7 名功能 NPC（星火导师艾琳、佣兵教官罗兰、炼金师巴尔、沈青崖、听雨掌柜、黑麦老板娘、大漠魔剑客卡里姆）、4 件常规物品（`oak_staff`、`knight_greatsword`、`arcane_elixir`、`spiced_tea`）与 3 个天元城日常任务（`ty_lost_seal`、`ty_deliver_vial`、`ty_brew_tea`）。
  - 战斗系统支持法杖 + `magic` 按 `int`（悟性）结算伤害，修复武器攻击力动态读取 `items.json` 的 `atk` 字段；`schema_version` 与 `package.json` 升至 `0.6.3`。
  - 同步更新 `src/data/guides.json`、`docs/`（`GDD.md`、`TECH_SPEC.md`、`CONTENT.md`）与 `CHANGELOG.md` 至 `v0.6.3`。

## v0.6.2 (2026-12-03)
- **数据驱动内核重构与长安（第 2 章）**：
  - 将技能与任务全面数据驱动化（`tradition`、`scaling_attr`、`max_level`、`meditate_gain`、`exert`、`perform`），移除 `src/` 内平安镇硬编码；等级上限由 30 放宽至 60。
  - 新增长安 3 门中阶武功（`zhongnan_force`、`zhongnan_sword`、`yanyun_dodge`）、7 名功能 NPC（丘道长、赵总镖头、醉仙楼掌柜、济世堂大夫、长安铁匠、沙盗斥候、铁面判官）、3 件常规物品（`steel_sword`、`yulu_wan`、`hubing`）与 3 个长安日常任务（`ca_find_token`、`ca_deliver_medicine`、`ca_draw_spring`）。
  - 新增 `BOSS_DEFEATED` 事件类型（共 26 种事件）。

## v0.6.1 (2026-12-03)
- **双层世界地图、五大城市骨架与双历法**：
  - 新增 `src/data/regions.json`（5 区域、4 条双向城际路线）与 57 间房（平安镇 10 房含 `west_street`，长安 12 房、天元城 12 房、君王城 12 房、斯卡布罗 11 房，四大都市采用 `5×5` 网格），并落位 22 名核心环境路人（`ambient`）与房间 `env_hints`/`ambient_hints`。
  - 新增 3 个顶层子命令（`world`、`travel [--carriage]`、`timefmt <shichen|clock|auto>`），总计 23 个子命令；`src/map.js` 升级为动态包围盒渲染并新增 `world_map.svg` / 防剧透 `world_ascii_map`。
  - 新增城际旅行耗竭防软锁（`travel_exhausted`）、区域战败安全点 `rescue_room`、`memories` 的 `total_ke` 动态时间格式与 `loadSave()` 幂等自动迁移 `migrateSaveIfNeeded`。

## v0.5.1 (2026-11-28)
- **CLI 内核全量实现与验收**：
  - 完成零第三方依赖 Node.js 确定性内核（`src/`）、6 份静态只读世界模板（`src/data/`）与跨平台入口（`game_play/llmd.cmd`、`game_play/llmd`）。
  - 实现全部 20 个顶层子命令、统一单行 UTF-8 JSON 信封、23 种软错误码（统一退出码 0）及 20 种事件类型。
  - 落地 `total_ke` 离散虚拟时钟、子时一刻（96 刻）切日、非战斗自然回复（+5 精力/+3 内力）、宣纸水墨 `map.svg` 与 5 行带 `|` 纵向连线 `ascii_map`。
  - 落地侠客行武学养成、策略分段战斗与 Boss AI、TRPG 检定与一步智取桥接、受控沙盒写回与置顶长线记忆。
  - 补全 `game_play/` 多客户端自动加载入口（`AGENTS.md`/`CLAUDE.md`/`GEMINI.md`）、`game_master.md`、双语手册与拆分规范文档（`docs/GDD.md`、`docs/TECH_SPEC.md`、`docs/CONTENT.md`）。
- **设计规格修订（v0.5 → v0.5.1）**：
  - **潜能经济与回复闭环（P0）**：将武功升级潜能公式调整为 `max(1, floor(L * 10 / 悟性))`，小幅上调切磋（+35 潜能）、针线包/送药（+25 潜能）、打水（+20 潜能）与泼皮无赖（+50 潜能）的潜能奖励，并明确 10/12/15 级指单门武功等级；修复内力上限封顶后无法靠打坐回蓝的死角（上限或当前内力未满均可打坐，每完成 1 时辰补满当前内力），并新增非战斗每推进 1 时辰自然回复 +5 精力、+3 内力。
  - **战斗与信封缺口封堵（P0）**：战中对手处于 `busy` 时服用金创药免伤并将 `npc_busy` 减 1，杜绝单次硬直无限回血；JSON 信封顶层新增 `data` 载荷字段承载查询类指令结果，并明确无激活存档时 `hud` 与 `context` 为 `null`、`lang` 回退为 `default_language`。
  - **状态机与规则边界消歧（P1）**：明确 `jiali` 每招耗蓝、内力不足按余蓝生效及独眼刀客 25 蓝保底线；定义战中 `exert` 与 `perform` 节奏及泼皮无赖讨饶当即胜出退场；免费打盹增设 `food >= 10` 前置门槛并统一结算 2 时辰自然回复；明确微任务多 ID 并发、交付计次、跨日保留、`talk <npc> quest [quest_id]` 优先交付策略及张阿婆赠粮走普通 `talk` 解耦；收紧战术 `check` 目标校验与战中禁 `ambush`，统一 `impaired` 为"接下来的 2 段交手"、明确开战后 Debuff 交接停表，新增 `temple_intel_known` / `temple_intel_used` 整档一次性 DC -2 保留键；在 `world.json.time` 引入单调游标 `total_ke`，补充删激活档清空 `active_slot` 与舆图、显式拦截路径穿越字符及打坐 `hp_max` 顺涨当前气血口径。
  - **跨平台实操、舆图与排版修正（P2）**：补充 Windows PowerShell 7 推荐与 PowerShell 5.1 UTF-8 编码提示，明确 `--stdin` 须配合 PowerShell 单引号 here-string 或 Bash heredoc；将 `ascii_map` 升级为 5 行带 `|` 纵向连线拓扑图；修复转义/嵌套星号瑕疵并规范全篇 H1/H2/H3 标题大纲层级。

## v0.5 (Design Spec: v0.4.1 → v0.5)
- **运行环境与沙箱自包含**：将 `db/` 与 `config.json` 迁入 `game_play/.llmd/` 消除 Agent 越界写入拦截；Windows 入口统一 `.\llmd.cmd` 并采用 `%~dp0`/`dirname` 相对脚本定位；加入 `@chcp 65001 >nul` 与 `--stdin` 安全文本通道。
- **检定与智取重构**：明确 `check` 属性/技能修正公式与自然 20/1 规则；移除 `event-effect --debuff` 与 `recent_check`，由 `check --target --tactic` 一步校验（最低 DC 14）并直挂劣势（解耦硬核开关）；`impaired` 定为前 2 段；成败均写 `alerted`，离场或超 2 刻未开战 Debuff 失效；开放战中受限 `check`。
- **补齐数值规格与契约附录**：新增附录 A（气血/内力/精力上限、命中/伤害/姿态/逃跑、Boss AI、修炼速率、消耗与自然回复、蒙特卡洛验算建议）、附录 B（静态 JSON Schema 示例）与第 7.3 节统一错误码/事件枚举表。
- **修补状态机与规则漏洞**：扩展战中放行白名单（含 `guide/save list/save copy/lang/memory add`）；脱战对手回满；明确 NPC 交手权限矩阵；`exert recover` 须激发 `tuna_force`；补齐 9 房能力矩阵；消歧水壶饱食封顶 21；统一微任务 `talk` / `take water_bucket` 流程与子时一刻切日点；`train --shichen` 限 1~6；`save new` 支持省略 `slot_id` 自动生成与 80 点先天四维配点。
- **体验与题材增强**：歪脖子树与麻绳彻底解绑（仅留"挂剑归隐"）；商业分工合理化（武馆卖剑、客栈卖干粮、药铺专卖药）；好感 ≥10 落地三项实用收益；新增 `context.ascii_map`、`gm_hint`、`CLAUDE.md`/`GEMINI.md`、`memory --pin`、硬事件自动记录、`meta.json.schema_version`、`save reset/delete` 静默备份及 `debug_mode --seed`；放宽 `game_master.md` 体积至 5KB、补齐速查表参数、银两移出常规物品类目。

## v0.4.1 → v0.1 (Design Evolution)
- **v0.4 -> v0.4.1**：修复附录 A～D 代码块围栏嵌套串位、全篇 H1/H2 大纲层级、顶部元信息加粗、表格残留星号及错别字。
- **v0.3.2 -> v0.4**：压缩经验曲线并补齐潜能升级公式；扩充 6 房至 9 房（老柳巷、镇东古井、寒舍）与 NPC 张阿婆、3 个每日微任务；调高初始银两至 30 两并增麻绳/水壶；补全 `active_combat`、战外 `exert`、战中抢攻服药、死斗抬回寒舍、智取 Debuff、Boss 垃圾话、通关闭环与 20 子命令对齐。
- **v0.3 -> v0.3.2**：宪章更名为 `game_master.md`，新增 `AGENTS.md` 与附录 A～D，精修列表缩进与排版。
- **v0.2 -> v0.3**：新增双语本地化架构（Wuxiaworld Style B）、存档级独立 `lang`、`lang` 实时切语与 `README.en.md`。
- **v0.1 -> v0.2**：确立静态只读模板与模块化动态存档双层边界，新增多存档 `save` 五合一指令与动态地图防串档规则；确立 BYO-Agent + 极简确定性 CLI 内核概念原型。
