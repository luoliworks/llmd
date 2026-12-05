# LLMD (Large Language Model Dungeon) — 游戏设计文档 (GDD)

**版本**：v0.7.5  
**定位**：基于 BYO-Agent（自带现成 AI Agent 作为交互运行时）与极简确定性 CLI 内核的东西方奇幻武侠融合单机文字 RPG（中文默认，支持无缝切换英文）。

## 1. 核心愿景与三元交互架构

```
( 游戏程序 [确定性 CLI 内核] <---> 现成 AI Agent [GM/渲染器] ) <---> 玩家
```

- **物理法则层（`src/` + `game_play/.llmd/`）**：唯一真理之源，负责双层地图拓扑、数值计算、双历法时间推演、随机检定、动态舆图渲染与状态持久化。**未写入存档的一切在物理法则上等于不存在。**
- **叙事交互层（AI Agent + `game_play/AGENTS.md`）**：按当前语言与区域风格演绎白描/奇幻文本、扮演 NPC 说话口吻、依据 `env_hints` / `ambient_hints` 即兴填充无数值收益的环境血肉。
- **严禁越界红线**：AI 不得私自掷骰、凭空赠送武功/装备、篡改战斗伤害或直接读写 `.llmd/` 目录。

## 2. 核心游戏机制

### 2.1 离散动作时钟、双历法与城际旅行
- **单调时间游标与双历法**：1 时辰 = 8 刻，1 昼夜 = 12 时辰 = 96 刻。`world.json.time.total_ke` 以元年三月初一子时一刻为 `0`，开局辰时二刻为 `33`。支持 `timefmt <shichen|clock|auto>` 在传统时辰（东方区域）与 24 小时制钟点（西方区域）间切换（`auto` 随当前区域主题自动匹配）。
- **切日规则**：每日子时一刻（`floor(total_ke / 96)` 跨日）重置每日微任务计数、各城导师每日首次切磋指点、好感每日赠礼（`daily_gift_done` / `daily_player_gift_done`）、`talk_affinity_daily`、NPC `alerted` / `daily_capture_locked` 标记、`world.scroll.daily_spar_reward_done` / `daily_alignment_templates`、`sandbox_daily_usage`，并回满 `scroll_prison` 囚徒内力。
- **动作耗时**：
  - `0 刻`：`save`、`lang`、`look`、`status`、`bag`、`enable`、`jiali`、`guide`、`memory`、`event-effect`、`world`、`timefmt`、`party`（`list/recruit/dismiss/swap/set-combat/stance`）、`scroll`（`open/close/focus/release`）
  - `1 刻`：`go`、`trade`、`talk`、`take`（常规）、`check`、`exert recover`、`use`、`fight`、`gift`、`scroll capture`、`scroll spar`
  - `2 刻`：`fetch_action` 类取水任务（如 `take water_bucket` / `spring_bucket` / `fountain_jar`，耗 15 饱食、10 精力）
  - `2 时辰（16 刻）`：`rest`（客栈/旅店等收费点全满；免费安全点需 `food >= 10`，耗 10 饱食回 30% 气血 + 2 时辰自然回复；**同步按同比例恢复 `party` 与 `scroll_guest` 气血/内力**，`scroll_prison` 囚徒不随 `rest` 回血）
  - **城际旅行（`travel <region_id> [--carriage]`）**：依路线消耗 4~8 时辰、饱食与精力（乘马车改扣 `carriage_silver` 银两并减免 50% 饱食/精力消耗）；若徒步补给不足仍可强行赶路，触发 `travel_exhausted` 防软锁（扣清余量并保留 `hp >= 1`）。
- **非战斗自然回复**：每推进 1 时辰（满 8 刻）回复 **+5 精力、+3 内力**（不自动回血；战斗中不触发）。

### 2.2 武学 / 魔法成长、混修与公式（附录 A）
- **先天四维**（总和 80，每项 10~30，默认 20）：`str`（臂力）、`int`（悟性）、`con`（根骨）、`dex`（身法）。
- **四大激发槽位**：`force`（内功/斗气）、`sword`（剑法）、`dodge`（轻功/身法）、`magic`（魔法）。支持东西方技能自由混搭（如骑士斗气 + 东方剑法 + 星火术）。
- **有效等级**：`floor(基本功 / 2) + 特殊技能`（未激发按 0 计）。
- **等级上限**：`max_level = min(60, floor(sqrt(exp / 2)) + 5)`（各技能同时受自身 `max_level` 字段限制）。
- **潜能消耗**：升至目标等级 `L` 需 `max(1, floor(L * 10 / 悟性))` 点潜能；`train practice` 每时辰最多转化 `15 + floor(悟性 / 2)` 点潜能，中断保留 `progress`。
- **内力与气血上限**：`max_neili_cap = max(30, 有效内功 * 10)`，`hp_max = 45 + 根骨 * 2 + floor(neili_max / 2)`，`jingli_max = 60 + 根骨`。
- **打坐（`train meditate`）**：上限或当前内力未满均可打坐；每完成 1 时辰补满当前内力，未激发特殊内功涨 +4 上限，激发特殊内功/斗气时按 `meditate_gain.base + floor(根骨 / con_div)` 成长，顺涨 `hp_max` 与当前 `hp`；每时辰 2% 概率走火入魔（-15 HP、内力减半并中断）。

### 2.3 策略分段战斗状态机（附录 A.2）
- 每段推演 3~5 招（遇濒死、内力耗尽、绝招等提前暂停）。
- **双轨攻击档案**：依主手兵器（`sword` / `staff`）与已激发槽位决定有效攻击与属性加成（`sword` 走 `str`，`staff` 配合 `magic` 走 `int`）；武器攻击力动态读取 `items.json` 中的 `atk`。
- **命中率**：`clamp(0.65 + (攻方有效攻 - 守方有效闪) * 0.03 + (攻方身法 - 守方身法) * 0.01 + 姿态修正 + (守方busy ? 0.25 : 0) + (饱食为0 ? -0.10 : 0), 0.15, 0.95)`。
- **单招伤害**：`BaseDmg = 4 + floor(攻方有效攻 * 0.8) + floor((主属性 - 10) * 0.5) + 武器攻击 + floor(本招实际加力 * 0.8)`；`FinalDmg = max(3, floor((BaseDmg - floor(守方有效闪 * 0.35)) * 姿态倍率 * rand(0.9, 1.1)))`。
- **三大姿态**：`aggro`（命中 +5%，造成/承受伤害 x1.15）、`defend`（造成 x0.80，承受 x0.75，敌命中 -5%）、`evade`（己命中 -5%，敌命中 -12%，逃跑 +10%）。
- **逃跑率**：`clamp(0.50 + (我方有效轻功 - 敌方有效武功) * 0.03 + (身法 - 20) * 0.015 + 姿态/busy加值, 0.20, 0.90)`。
- **战中节奏**：`perform` 按数据驱动绝招消耗内力、倍率伤害并挂 `npc_busy` 后立即结束本段；战中服 `usable_in_combat: true` 疗伤药按物品效果回血，若 `npc_busy > 0` 则免受抢攻并将 `npc_busy` 减 1，否则挨对手 1 招；死斗归零抬回当前区域 `rescue_room`（推 2 时辰、20% HP、0 内力、扣 30% 银两、不扣经验武功）。

### 2.4 双轨沙盒、长线记忆与双语 Style B
- `check`：`1d20 + mod` 对抗 `easy(10)/normal(14)/hard(18)`；`--target --tactic` 最低 DC 14（区域情报如 `temple_intel_known` 一次性 DC -2），成败均写 `alerted`。
- `event-effect`：受非对称 `sandbox_daily_caps`（单 NPC 好感正向 `+8` / 负向 `-15`）与 `sb_` Flag 前缀约束。
- `memory add`：每实体最多 6 条普通纪事（FIFO）与 2 条 `--pin` 置顶核心事实（系统自动置顶满额时按 `demote_oldest` 降级最早置顶项而不抛错），保存 `total_ke` 并随语言与历法动态格式化。
- 英文采用 Wuxiaworld 拼音混搭风（*Jianghu*、*Neili*、*Jingli*、*Neigong*、*Qinggong*、*Qi*、*Biguan*、*Jiali*、*taels*）。

### 2.5 同伴结伴、善恶向性与山河百灵卷（v0.7.5）
- **善恶向性与好感分级**：`player.alignment` `[-100, +100]`（`>= +25` `righteous`、`-24..+24` `neutral`、`<= -25` `evil`）；11 档对称好感 `[-100, +100]`；日常好感渠道：`talk --affinity`（±6/日，禁用于外界死斗怪）、`gift`（每日首赠 `+2`/偏好 `+4`，囚徒另 `+8` 顺从；`item.effects.hp > 0` 伤药对受伤队友/卷内成员不限次回血，第 2 次起不再加好感/顺从）、`event-effect --affinity`（+8/-15）、击败/捕获阶段 Boss 令原籍正道/中立可招 NPC `+12`。
- **分级招募与向性约束**：按目标 `effective_level` 分三档基础门槛：`<= 15` 需 `50`、`16~35` 需 `65`、`>= 36` 需 `80`。同向性 `-10`；正邪相悖时 `< 30` 级 `+15`，`>= 30` 级直接拒绝（`ALIGNMENT_INCOMPATIBLE`）。画卷中达标解禁获 `personal_bond: true`，此后豁免向性修正与拒招。
- **三人随行小队、三姿态与四类特质**：随行最多 3 人（满员新招直入 `scroll_guest`），`party swap` 空位拉人或互换，`party dismiss` 默认暂歇客居区（`--return` 送回 `origin_room_id` 并满血满蓝，克隆体与死斗怪/Boss 置 `gone`）；仅外界 `kill` 允许 1 名主战位参战（`party` 或 `scroll_prison`），三姿态为 `assist`（0.65x 补刀/30% 溅射）、`guard`（分摊 25% 常规伤）、`support`（敌命中 -10%/25% `npc_busy`/10% 溅射），血量 `<= 20%` 安全退场（`summon` 可临阵换人）；四类全队被动特质（同类不叠加）：`guide`（`travel` -25% 饱食/精力）、`spar_partner`（`train practice` +15%）、`check_assist`（匹配属性检定 +2）、`field_care`（`kill` 胜/捕获后主角回 20% HP）。
- **山河百灵卷 / 回响魔典双区系统**：`spirit_scroll`（`wuxia`/`crossroads` 称山河百灵卷，`western_fantasy` 称回响魔典）；禁制区容量 `1 + floor(max_level / 10)`（1~6 格），客居区无硬上限。战中 `fight --action capture` 须 `<30%` 血量且失败挨 1 招，可刷新野怪捕获瞬间实例化克隆（如 `thug_1`），击杀与捕获共享 `defeat_flag` 结算；战外 `scroll capture` 限 `world_room` 非敌对良民（`npc_eff > max_level + 12` 返回 `TARGET_TOO_STRONG` 零副作用；真正出手扣向性 `-15` / 背刺 `-30` + 好感跌 `-80`、同房目击 `-15`、正道跟班 `-20` 可能震怒离队）。囚徒顺从度 `obedience` 决定段前抗命/反噬与段末扣蓝 `max(6, floor(npc_eff / 3))`；卷内支持 `scroll spar`（满血满蓝快照还原、每日首胜给经验/潜能）、`gift` 与 `scroll release [--to guest|party|world]`。
- **上下文防爆、真 NPC 粗体与有卡活跃氛围**：`in_scroll` 隔离外界房间/物品，`context.scroll_scene.spotlight` 硬顶 4 卡（`2+2` 权重 + LRU 切焦），纯数值指令走 `projection: "minimal"`；GM 严守「无卡禁言」（未获 `voice` 卡者严禁代生成台词），同时鼓励挑 1~2 名持 `voice` 卡的在场 NPC/同伴主动搭话活跃气氛，且可交互实体 NPC 名字一律 Markdown 粗体标出、`ambient_hints` 背景路人不加粗。

## 3. 演进方向（v0.7.5+）
- **当前已完备系统**：平安镇（第 1 章）、长安（第 2 章）、天元城（第 3 章，东西交汇与基础魔法）及跨五城同伴结伴、善恶向性与山河百灵卷双区系统（57 房、54 名 NPC、26 条指令）。
- **后续规划**：君王城（王室圣殿/高塔奥术）与斯卡布罗港完整剧情与 Boss 留待 `v0.8+`。
