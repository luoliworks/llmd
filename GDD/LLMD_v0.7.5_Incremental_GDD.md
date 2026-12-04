# **LLMD (Large Language Model Dungeon) v0.7.5 增量游戏设计文档 (GDD)**

**文档版本**：v0.7.5（同伴结伴、善恶向性与山河百灵卷系统工程定稿版）

**基线版本**：v0.6.3（已实现并验收通过）

**更新日期**：2026-12-04

**文档定位**：本文件为 v0.6.3 基线之上的完整增量设计规格，已完成多轮对抗性状态机、现有代码对齐与数值平衡复核，彻底收口子命令作用域、克隆/Boss 放逐防刷、战中捕获硬门槛与反击惩罚、软错误零副作用边界、协同触发节奏、指针不变量、JSON 载荷隔离与回归测试口径，可直接用于工程拆包与编码实现；凡未在本文件变更的底层机制，均严格沿用 v0.6.3 主文档与 `Formulas_and_Schema.md`。

# **1. 版本愿景与核心设计目标**

v0.7.5 旨在为 LLMD 引入**「红颜/侠客结伴（正道招募）」**与**「山河百灵卷（强行收容与画中界）」**双轨同行系统，解决 v0.6.3 阶段市井氛围 NPC 交互偏单薄、长途旅行偏孤单的痛点，并最大化发挥 BYO-Agent 擅长群像相声与多角色扮演的天然优势。

## **1.1 核心特性一览**

1. **善恶向性与十一档好感体系**：引入主角善恶向性 `alignment`（`[-100, +100]`），沿用 v0.6.3 既有的 `[-100, +100]` 十一档对称好感体系（`blood_feud` \~ `sworn`），按性格配置差异化初始好感（含罕见“一见如故”档），保留每日 `talk --affinity` 并新增每日 `gift` 赠礼。

2. **三人随行小队（1 主战 + 2 随行）**：将“战斗协作”与“群像聊天”解耦。全队最多 3 人同行，外界 `kill` 战斗时仅「主战位」1 人参战（三姿态轻量协同、无战力软帽），其余 2 人退旁观战、平时负责群像互动；4 类生活被动特质全队生效、同类不叠加。

3. **世界 NPC 全面盘活与红颜扩容**：为原有 22 名氛围 NPC 补齐真实有效武功；沿五城走廊新增 **12 位特色女性可结伴 NPC**（正道 4 / 中立 4 / 邪派 4），外界均支持 1v1 切磋试招。

4. **山河百灵卷 / 回响魔典（一卷两区）**：开局初始自带不可丢弃古物。分为**禁制区**（`1 ~ 6` 格随境界成长，关押强捉的囚徒，含三大阶段 Boss 与双语克隆杂兵）与**客居区**（无硬上限，供高好感熟人、超员招募对象与解禁私交角色长住的随身营地）。引入「顺从度 `obedience`」双轴控制、内力驱使出战、低顺从抗命反噬、纯幻境满血满蓝切磋驯服与私交解禁（不改阵营本性）。

5. **物理法则与上下文防爆架构**：通过常驻归属与出战指针分离、`active_scroll` / `scroll_spar` 场景锁、`context.scroll_scene` 独立投影与 `spotlight` 4 人（画卷 2 + 小队 2 互补）LRU 镜头切焦机制，确保客居区无论住进多少角色，单轮 JSON 体积与 LLM 注意力消耗始终恒定。

## **1.2 严守工程红线与回归测试口径**

* **既有 15 名固定功能 NPC 保护**：平安镇、长安、天元城原有的商店掌柜、传功导师、微任务派发者（共 15 名）在 `npcs.json` 中显式标记 `recruitable: false, capturable: false`，**均不可招募、不可捉入画卷**，初始好感维持 `0`（允许对其使用 `gift`，统一配置 `fav_items: []` 即每日 `+2`，既不冲击前期微任务节奏，也方便强捉良民误伤同房掌柜好感后补救）。

* **氛围 NPC 禁战兼容**：原有 22 名氛围 NPC 补齐 `effective_level` 与 `hp_max` 后，其模板 `allowed_modes` 仍保持 `[]`（外界对其执行 `fight` 仍返回 `NON_COMBAT_NPC`），满足 T13 回归断言；被捉入画卷后通过 `scroll spar` 放开切磋驯服。

* **新档重置策略（不做旧档迁移）与旧档管理绕行**：

  * v0.7.5 存档 Schema 升级为 `"0.7.5"`，**不兼容 v0.6.3 及更早版本旧档**，玩家须重新开档游玩。`loadSave()`、`save load`、`save copy` 与 `save reset` 检测到旧版 `schema_version` 时一律返回软错误 `SAVE_VERSION_INCOMPATIBLE` 提示开新档。

  * **轻量元数据读取与绕行链路**：新增轻量 `readSaveMeta(slotId)` 专读 `meta.json`。即使 `active.json` 指向旧版存档，`src/index.js` 的 `getActiveContextMeta()`、`--help`、`guide` 以及 `src/commands/save.js` 入口战斗检查、`save list`、`save new`、`save delete`、`save copy`（渲染当前激活档 HUD 时）遇到不兼容旧档一律降级为 `{ activeSlot, save: null, incompatible: true }` 而不抛错；`save list` 直接读取各槽位 `meta.json` 展示摘要并标记 `compatible: false`。仅在执行依赖激活存档的玩法命令及 `save load/copy/reset` 时返回 `SAVE_VERSION_INCOMPATIBLE`，确保旧档永远不会卡死 CLI。

  * **`save reset --confirm` 状态清零**：重置当前合法 `0.7.5` 存档时，同步将 `active_scroll` 置 `null`、`alignment` 置 `0`、`party` 清空并重新发放 `spirit_scroll`。

* **自动化测试回归与同步适配清单**：

  * **T12**：原旧档迁移用例调整为验证加载/复制/重置旧档返回 `SAVE_VERSION_INCOMPATIBLE`、`save list` 标记 `compatible: false` 且 `save delete` 可正常清理旧档。

  * **T9（`test/stage6.test.js`）**：因 `sandbox_daily_caps` 已将原 `max_affinity_change: 15` 拆分为非对称的 `max_affinity_gain: 8` 与 `max_affinity_loss: 15`，`test/stage6.test.js` 须同步改为验证非对称 `8 / 15` 上限。

  * **`test/affinity.test.js`**：同步回归验证 `talk --affinity`（每日 `±6` 上限）、11 档态度边界及禁止对 `world_room` 敌对怪使用 `talk --affinity` 的拦截。

  * **T1 / T3 / T13 / T22**：初始背包新增 `spirit_scroll`、`square`/`well` 等房间新增常驻女伴、22 名氛围 NPC 补齐真实武功面板；若既有测试对初始背包数量或房间 NPC 列表存在精确相等断言，须改为包含校验（`includes`）或同步新名单（T13 的 `NON_COMBAT_NPC` 断言保持不变）。

  * **T4（零改动守卫）**：既有 `npc.daily_gift_done` 专用于 NPC 好感福利（如张阿婆送干粮），与玩家 `gift` 使用的 `npc.daily_player_gift_done` 彻底分离，确保 T4 好感福利节奏零偏移。

  * **T6 / T7 / T19 / T23（零回归）**：残血捕捉窗口已统一对齐既有 `<30%` 暂停点，既有战斗段数与 `--seed` 序列 100% 保持零回归。

  * **`stage1` 静态数量断言基准**：静态 NPC 模板 **`54`** 名（15 功能 + 5 敌对/Boss + 22 氛围 + 12 女伴）、顶层子命令 **`26`** 个、全量物品 **`22`** 类（`world.items.length === 22`，含常规 **`13`** 类 + 任务 **`9`** 类，新增 `spirit_scroll`）、指南主题 **`5`** 类（`combat`、`companion`、`memory`、`sandbox`、`scroll`）、错误码净增 **`+13`**（`28 → 41`，其中 `AFFINITY_TOO_LOW` 已于 v0.6.3 存在并复用）、事件类型 **`+19`**（`27 → 46`）。

* **宪章体积红线放宽**：`game_play/game_master.md` 上限由 6KB 放宽至 **8KB（8192 字节）**，并授权将 v0.6.3 宪章中的部分冗长范例下沉至 `src/data/guides.json`（新增 `guide companion` 与 `guide scroll`），宪章正文仅保留新增指令速查、新 HUD 键与「无卡禁言」核心红线。

# **2. 善恶向性与好感度重构**

## **2.1 主角善恶向性（`player.alignment`）**

* **数值范围**：`[-100, +100]`，新建存档默认初始值为 `0`。

* **三档划分**：

  * **正道（`righteous`）**：`alignment >= +25`

  * **中立（`neutral`）**：`-24 <= alignment <= +24`

  * **邪派（`evil`）**：`alignment <= -25`

* **向性变动触发源**：

  * 击败或捕获敌对野怪：`+5`（同一模板野怪每日仅首次击败/捕获生效，记入 `world.scroll.daily_alignment_templates`，防止反复抓放刷向性）。

  * 击败或捕获阶段 Boss：`+15`。

  * 完成任意日常微任务：`+2`。

  * 强捉非敌对良民（氛围 NPC 或女伴，通过前置校验真正出手时）：`-15`。

  * 背刺已达基础招募门槛的信赖对象强行捉入画卷（通过前置校验真正出手时）：`-30`。

  * 在画卷内强行威压切磋非敌对良民（主角胜出时）：`-5`。

## **2.2 好感度区间、差异化初始值与增长途径**

* **总区间与档位**：沿用 v0.6.3 既有的 `[-100, +100]` 区间与 **11 档对称态度**（`blood_feud` \~ `sworn`），所有好感变动均统一钳位在此区间，兼容既有 `>= 10` 商业/情报福利。

* **初始好感分层（`npcs.json` 新增 `initial_affinity`）**：

  * 既有 15 名固定功能 NPC：强制 **`0`**。

  * **一见如故 / 宿命重逢（罕见）**：`+45 ~ +55`（如苏小婉 `+45`、殷红绫 `+45`、瑟琳娜 `+50` 官方彩蛋）。

  * **自来熟 / 热情型**：`+20 ~ +30`（如醉仙楼酒客、阿依古丽、洛小璃、老水手、集市琴师）。

  * **普通礼貌型**：`0 ~ +15`（如茶棚说书人、柳如烟、塞西莉亚、丝路向导）。

  * **防备 / 孤傲型**：`-15 ~ -5`（如冷月霜、薇薇安、丝黛拉、暗巷老乞丐、狮心门戟兵）。

  * **敌对野怪与阶段 Boss**：`-60 ~ -30`（泼皮无赖、沙盗斥候、独眼刀客、铁面判官、卡里姆）。

* **日常好感增长渠道（折中平衡方案）**：

  1. **对话微调（`talk <npc_id> --affinity <-3..+3>`）**：沿用 v0.6.3 的每日 `±6` 绝对值上限（`world.talk_affinity_daily`），**取消额外自动首聊 `+1`**；禁止对处于 `world_room` 的敌对怪/Boss（模板 `allowed_modes` 包含 `"kill"`）使用 `talk --affinity`（返回 `COMBAT_MODE_FORBIDDEN`），仅允许对非敌对 `world_room` NPC 以及 `party` / `scroll_prison` / `scroll_guest` 成员使用。

  2. **每日赠礼（`gift <npc_id> <item_id>`）**：

     * 向目标赠送常规消耗品/非绑定物品（赠送 `undroppable` 道具、任务物件、或仅有 `qty < 2` 的已装备武器时，一律返回 **`ITEM_UNDROPPABLE`**；**赠送武器仅消耗物品并结算好感/顺从度，不改变 NPC 的 `weapon_atk` 面板**）。

     * **禁止向处于 `world_room` 的敌对怪/Boss 赠礼**（`allowed_modes` 包含 `"kill"` 时返回 `COMBAT_MODE_FORBIDDEN`）；仅当其被捕获进入画卷后，方可在 `in_scroll` 模式下对其 `gift`。

     * 每日每 NPC 限 1 次好感增益（画卷内外共用 **`npc.daily_player_gift_done`**，与既有 NPC 福利字段 `daily_gift_done` 彻底独立）：基础 **`+2`** 好感；命中 NPC 偏好标签（`fav_items`）翻倍为 **`+4`** 好感。

     * **数据驱动喂药回血与防呆**：凡赠送物品满足 **`item.effects?.hp > 0`**（如金创药、玉露丸、星辉秘药），对**已受伤（`hp < hp_max`）**的 `party` / `scroll_guest` / `scroll_prison` 成员**始终生效回血**（回血量为 `min(npcState.hp_max, npcState.hp + item.effects.hp)`，不受每日 1 次限制）；当日首次赠送同时结算好感（囚徒另 `+8` 顺从度），**当日第 2 次及以后仅回血，不再增加 `affinity` 与 `obedience`**。若当日已赠礼且目标处于满血（`hp >= hp_max`）或属于 `world_room`，直接返回 `DAILY_GIFT_DONE` 防止白耗伤药。

  3. **沙盒精彩扮演（折中收紧）**：单 NPC 每日经 `event-effect --affinity` 获得的**正向好感上限调整为 `8`**（负向扣减仍保留 `15` 上限）。单日 `talk --affinity (+6) + gift (+4) + event-effect (+8)` 理论最高 **`+18`**。

  4. **阶段 Boss 破关声望**：击败或捕获某城阶段 Boss 后，原籍属于该城（按 `origin_region_id` 判定）的所有正道与中立可招 NPC 自动 **`+12`** 好感（不受每日上限限制；跳过 `membership === "gone"` 与当前关押在 `scroll_prison` 的囚徒，结果钳位在 `[-100, +100]`）。

## **2.3 分级招募门槛、向性约束与私交豁免**

* **显式权限字段**：`npcs.json` 为所有 54 名 NPC 显式配置布尔字段 `recruitable` 与 `capturable`：

  * 15 名固定功能 NPC：`recruitable: false, capturable: false`。

  * 5 名敌对野怪/阶段 Boss：`recruitable: false, capturable: true`（外界调用 `party recruit` 一律返回 `NPC_NON_RECRUITABLE`；仅捕获后经画卷解禁方可入队/客居；同时显式补齐 `trait: null` 与当地可购物的 `fav_items`，如 `ration`、`hubing`、`spiced_tea`）。

  * 22 名氛围 NPC + 12 名新增女伴：`recruitable: true, capturable: true`。

* **基础招募好感门槛**（按目标真实 `effective_level` 分三档，**不设主角等级硬门槛**）：

  * **低阶（`effective_level <= 15`）**：基础门槛 **`50`**

  * **中阶（`16 <= effective_level <= 35`）**：基础门槛 **`65`**

  * **高阶（`effective_level >= 36`）**：基础门槛 **`80`**

* **向性修正规则**（NPC 模板新增 `alignment_tag`: `"righteous" | "neutral" | "evil"`）：

  * **向性相合**（主角与 NPC 同为 `righteous` 或同为 `evil`）：门槛 **`-10`**。

  * **向性相悖**（正道 ↔ 邪派）：

    * 若 NPC `effective_level < 30`：门槛 **`+15`**。

    * 若 NPC `effective_level >= 30`：**直接拒绝自愿入队与轮换入队**（返回软错误 `ALIGNMENT_INCOMPATIBLE`）。

  * **中立兼容**：任一方为 `neutral` 时，无门槛加减，亦不拒招。

* **私交豁免（`personal_bond: true`）**：曾于画卷中达标解禁的角色，内核保留其原有 `alignment_tag`（本性难移），但置 `personal_bond: true`，此后入队与 `party swap` 轮换豁免正邪门槛加减及 `ALIGNMENT_INCOMPATIBLE` 拒招；若此后遭背刺重捉或触发震怒离队，则重置 `personal_bond: false`。

* **禁制区囚徒不可直接 `party recruit`**：对 `membership === "scroll_prison"` 的囚徒须先通过 `scroll release` 达标解禁，不可直接调用 `party recruit`。

# **3. 三人随行小队与战斗协同系统**

## **3.1 队伍结构、超员流转与入卷轮换**

* **编制上限**：外界随行小队（`membership === "party"`）最多 **3 名**伙伴；其中由 `world.party.combat_ally_id` 指定 **1 名预设主战者**（仅允许指向 `party` 或 `scroll_prison` 成员，或通过 `party set-combat none` 清空），其余随行成员为观战/聊天的随行位。

* **日常行为**：随行小队随主角 `go` / `travel` 同步移动，随时参与群像对话；城际 `travel` 的饱食/精力与 `--carriage` 银两**仅按主角 1 人结算**。

* **战时分工与切磋 1v1 约束**：

  * **仅外界 `kill` 模式允许主战伙伴参战**：进入外界 `kill` 战斗后，仅 `active_combat.ally_id` 指向的 1 人参战，其余随行伙伴退至场边观战，不参与伤害与受击结算。

  * **外界 `spar` 强制 1v1**：与导师、女伴或野怪切磋时，主战伙伴不参战（避免围殴导师并确保既有切磋测试零回归）。

* **超员流转与入卷轮换（山河百灵卷客居区联动）**：

  * **满员新招直入客居区**：当 3 人随行小队已满时，对第 4 名及以上的达标 NPC 执行 `party recruit`，内核**不报错拒绝**，而是将其 `membership` 直接置为 **`scroll_guest`（入卷客居）**，不占禁制区名额，并下发 `party_recruited`（含 `destination: "scroll_guest"`）事件。

  * **空位拉人与满员互换（`party swap <guest_id> [party_id]`）**：

    * 第二个参数 `party_id` 为可选：当小队人数 `< 3` 且省略 `party_id` 时，直接将 `guest_id` 从 `scroll_guest` 调入 `party`；当小队人数 `=== 3` 且省略 `party_id` 时，返回 `PARTY_FULL`；传入 `party_id` 时两者互换归属。

    * 轮换入队时，若 `guest_id` 未持有 `personal_bond: true`，须校验高阶正邪向性冲突（不合返回 `ALIGNMENT_INCOMPATIBLE`）。

  * **默认入卷暂歇 vs. 彻底送回/远遁（防重刷 Boss 与双杂兵）**：

    * 执行 `party dismiss <npc_id>` 时，**默认将对方从 `party` 退入 `scroll_guest` 留在画卷客居区**作为随身候补。

    * 显式附加 `--return` 时：普通氛围 NPC 与女伴改回 `world_room` 送回并复位 **`npcState.room_id = npcState.origin_room_id`**（保留好感度，并**同步恢复满血满蓝 `hp = hp_max, neili = neili_max`**）；**凡克隆体（`template_id !== id`）或模板 `allowed_modes` 包含 `"kill"` 的敌对/阶段 Boss，执行 `--return` 时与 `scroll release --to world` 对齐，直接置为 `membership = "gone"`（远遁江湖）**，严防放回原房无限刷 Boss 奖励或与原槽位杂兵重叠。

  * **主战指针统一不变量（级联清理）**：无论经由任何操作（`party dismiss`、`party swap`、`scroll release`、`companion_furious_leave` 等），**只要某角色的 `membership` 变更后不再属于 `party` 或 `scroll_prison`（即变为 `scroll_guest` / `world_room` / `gone`），内核一律自动将指向该角色的 `world.party.combat_ally_id` 置为 `null`**，彻底杜绝指向不可参战区域的脏指针。

## **3.2 主战位三姿态轻量协同（不设战力软帽）**

主战位伙伴（`party` 随行成员或 `scroll_prison` 召唤囚徒）均按其**真实 `effective_level`、`weapon_atk`、`default_jiali` 与独立 `hp` / `neili`** 参战。每段 `fight` **仅在完整分段动作 `--action attack` 或 `--action exert` 时**自动触发 **1 次协同动作**与囚徒段末扣蓝（`perform`、`flee`、`capture`、`summon` 均视为单招战术动作，不触发协同也不扣驱使内力），通过 `party stance {assist|guard|support}` 随时切换（**战中放行**）：

* **`assist`（协攻）**：**在每段 3\~5 招循环结束后触发**；若本段已因敌方死亡/求饶，或首次触发 `<30%` 捕捉窗口暂停（`capture_window_opened`）而提前结束，则**跳过本段 `assist` 补刀**（防伙伴手滑把残血怪补死）。未跳过时对敌方补出 1 招（按 `min(default_jiali, ally.neili)` 附带并扣减伙伴自身内力），命中按主战者有效等级与敌方有效闪避结算，伤害按基础伤害公式的 **`0.65x`** 折算；**若本段敌方实际发动过至少 1 次攻击（未全程 `npc_busy`），段末最多判定 1 次**，有 **`30%`** 概率波及主战伙伴（承受敌方单招 **`50%`** 折算伤害）。**若伙伴补刀将敌方打入 `<30%` 捕捉窗口、`<=10%` 讨饶线或 `0 HP`，必须走与主角出招完全相同的捕捉窗口 / 求饶 / 胜利结算管道**。

* **`guard`（护主）**：本段内主角承受的所有敌方伤害减免 **`Math.floor(dmg * 0.25)`**，减免部分由主战伙伴代为承担（若分摊导致主战伙伴段内中途跌破 `<= 20%` 退场，则本段剩余招式立即取消减伤）。**注：所有单招免费抢攻惩罚（战中服药、`summon` 换人、`capture` 失败、战中 `check` 失败、逃跑失败）一律直接结算于主角，不触发 `guard` 的 25% 伤害分摊。**

* **`support`（掠阵）**：不造成伤害，本段内令敌方命中率 **`-10%`**，且有 **`25%`** 概率在段末给敌方挂 `npc_busy`（封顶为 `max(npc_busy, 1)`，防止与主角 `perform` 无限连控）；站位靠后，**若本段敌方实际发动过至少 1 次攻击，段末最多判定 1 次**，仅 **`10%`** 概率被敌方反击波及（承受 **`50%`** 折算伤害）。

**开战校验、安全退场、临阵换人与恢复规则**：

* **开战自动入场校验**：进入外界 `kill` 战斗时，若预设 `combat_ally_id` 气血已 `<= 20%`，或对方为 `scroll_prison` 囚徒但主角当前 `neili < max(6, floor(npc_eff / 3))`，则开战直接跳过入场（`active_combat.ally_id = null`），绝不让残血伙伴落地瞬间退场或零蓝白嫖首段召唤。

* **安全退场**：主战伙伴战中气血钳位为 `max(1, hp)`，跌破 `<= 20%` 时触发 `companion_retreat` 事件并自动退至场边喘息（**绝不永久死亡**），记入 `active_combat.retreated_ally_ids`，本场战斗不可再次上场。

* **临阵换人（`fight --action summon --target <npc_id>`）**：

  * 仅限在已处于战斗中调用（`active_combat === null` 时返回 **`NOT_IN_COMBAT`**）；仅允许召唤健康（`hp > 20%`）且未退场的 **`party` 或 `scroll_prison` 成员**（`scroll_guest` 不可直接召唤出战，须战外先 `party swap` 换进小队）。

  * 若 `--target` 指定当前已在场的 `active_combat.ally_id`，返回 **`INVALID_ARGS`**（零副作用）；若目标为 `scroll_prison` 囚徒，执行与开战相同的内力前置校验（`player.stats.neili >= max(6, floor(npc_eff / 3))`，不足返回 **`INSUFFICIENT_RESOURCE`**）。

  * 执行 `summon` 后，本轮**仅完成换人 + 对手趁隙免费抢攻 1 招（若对手 `npc_busy > 0` 则免伤并减 1 `npc_busy`；抢攻命中后若主角 `hp <= 0` 走完整 `handlePlayerDefeatedRescued` 结算；不扣减 `impaired.segments_left`）后立即暂停本段**，将下一段出招与姿态权完整交还给玩家。

* **气血与内力恢复**：

  * 脱战后执行 `rest`（客栈 100% / 安全点 30%）时，**同步按同比例恢复 `party` 与 `scroll_guest` 成员的气血与内力**；`scroll_prison` 囚徒不随 `rest` 回血，但在**每日跨子时一刻自动回满内力**。

  * 主角死斗战败抬回 `rescue_room` 时：若当前参战为画卷囚徒，自动归卷（保留战损气血）；**全队所有 `party` 随行成员**随主角一同抬回 `rescue_room`，并统一按 `max(hp, floor(hp_max * 0.2))` 保底恢复气血。

## **3.3 四类生活被动特质（全队生效，同类不叠加）**

每位可招募 NPC 在 `npcs.json` 中配置 1 项 `trait`（5 名敌对/Boss 模板显式配置 `trait: null`），随行 3 人小队的特质**全部同时生效**（同类取最高值不叠加；身处画卷客居区与禁制区的成员均不触发外界特质）：

1. **`guide`（旅途向导）**：城际 `travel` 时徒步与马车的饱食度、精力消耗降低 **`25%`**（若同时使用 `--carriage`，先按马车减半向下取整，再乘 `0.75` 向下取整）；城门房间的 `context.travel_routes` 展示消耗同步反映该折扣。

2. **`spar_partner`（闭关伴修）**：在 `can_train` 房间执行 `train practice` 时，每时辰潜能转化效率 **`+15%`**（向下取整）。

3. **`check_assist`（检定助攻）**：模板附加 `assist_skills` 数组（如 `["dex", "int"]`）；执行 `check --skill <arg>` 时，**同时匹配传入的 `<arg>` 键名与该武功解析后的 `scaling_attr`**（并在 `check.js` `SLOT_ATTR` 中补齐 `magic: "int"`），命中即令骰值修正自动 **`+2`**。

4. **`field_care`（行军照料）**：外界 `kill` 战斗胜利（含战中 `capture` 捕获成功）脱战后，自动包扎为主角回复 **`20%` 最大气血**（向下取整，不超过上限），并经由 `companion_action` 事件输出回血 `delta`。

# **4. 山河百灵卷 / 回响魔典系统**

## **4.1 道具定位、双文化异名与误用引导**

* **物品 ID**：`spirit_scroll`（类型 `artifact`，`undroppable: true`，新建存档初始自带）。

* **双语双文化异名**（`items.json` 新增可选字段 `name_by_theme`，通过共用 `getItemName(itemTpl, lang, regionTheme)` 在 `bag`、`look`、`use`、`gift`、`scroll` 等处统一按当前城池 `region_theme` 动态渲染）：

  * `wuxia` / `crossroads` 区域：**山河百灵卷** / *Scroll of Myriad Spirits*

  * `western_fantasy` 区域：**回响魔典** / *Grimoire of Echoes*

* **防呆引导**：对玩家误调用 `use spirit_scroll` 返回友好软错误（`INVALID_ARGS`），`usage_hint` 提示请使用 `scroll open` 展卷入画。

## **4.2 一卷两区结构与容量公式**

1. **禁制区（`scroll_prison`）**：关押被强行捕获、受心神禁制压制的囚徒。容量严格统计 `membership === "scroll_prison"` 的人数，公式挂钩主角武学上限 `max_level`：

   $$\text{prison\_capacity} = 1 + \lfloor \text{max\_level} / 10 \rfloor$$

   对应五城境界：5\~9 级 **1 格** → 10\~19 级 **2 格** → 20\~29 级 **3 格** → 30\~39 级 **4 格** → 40\~49 级 **5 格** → 50\~60 级 **6 格**。
   *注：囚徒被召出参战期间，其 `membership` 仍为 `scroll_prison`，**绝不腾出禁制区格位**，杜绝容量溢出。*

2. **客居区（`scroll_guest`）**：供高好感自愿熟人、满员超招伙伴及解禁私交角色长住的随身营地，**无硬容量上限**，不占用禁制区名额。

## **4.3 捕获规则、双语杂兵克隆与江湖后果**

* **捕获对象范围**：所有 `capturable: true` 的角色（22 名氛围 NPC、12 名女伴、野怪与三大阶段 Boss）。

* **可刷新杂兵的「捕获瞬间实例化克隆」（解决练级怪断档）**：

  * `thug`（泼皮无赖）、`ca_desert_raider`（沙盗斥候）等可刷新野怪在 `npcs.json` 中标记 `repeatable: true` 并配置双语绰号池 `nickname_pool: [{ "zh": "...", "en": "..." }, ...]`。

  * 外界平时保持原 ID（100% 兼容既有测试）；**一旦被成功捕获**：

    1. 内核瞬间在 `world.npcs` 中新建独立 ID（递增为 `thug_1`、`thug_2`，写入 `template_id: "thug"` 与 `{ zh, en }` 双语 `custom_name`；超出池长时循环取名并附带编号后缀如 `瘦猴泼皮·二` / `Skinny Ruffian #2`）存入禁制区。

    2. **原槽位进入刷新冷却**：将原槽位 `world.npcs[baseId]` 置为 **`alive = false`** 并写入 `respawn_at_ke = total_ke + tpl.respawn_shichen * 8`；到期刷新时除恢复 `alive = true` 与满血满蓝外，同步重置 `affinity = template.initial_affinity`、`alerted = false`、`daily_capture_locked = false`、`daily_player_gift_done = false`、`tactical_debuff = null`。

    3. 若 `memories.json` 中已有 `"npc:thug"` 旧纪事，内核将其整体**迁移**至 `"npc:thug_1"` 再写入捕获里程碑，随后清空 `"npc:thug"`。

* **战中残血捕获、`<30%` 唯一硬门槛、失败反击与统一结算**：

  * 指令：`fight --action capture`（仅限战斗中且 `mode === "kill"`；若 `active_combat === null` 返回 **`NOT_IN_COMBAT`**）。

  * **前置校验优先拦截**：在任何掷骰、耗时或反击结算之前，依次校验目标可捕获、禁制区未满（否则返回 `SCROLL_PRISON_FULL`）、以及目标气血严格满足 **`hp / hp_max < 0.30`**（否则返回 `TARGET_NOT_WEAKENED`）。**`npc_busy > 0` 不可绕过 `<30%` 血量硬门槛**，仅提供捕获率加成与失败免伤收益。

  * **失败反击惩罚（杜绝零风险连点）**：掷骰失败下发 `capture_failed` 事件，**对手趁隙免费抢攻 1 招（若对手处于 `npc_busy > 0` 则免伤并减 1 `npc_busy`；抢攻命中后若主角 `hp <= 0` 走完整 `handlePlayerDefeatedRescued` 结算；不扣减 `impaired.segments_left`），随后暂停本段**。

  * **零回归捕捉窗口**：复用 v0.6.3 既有的敌方 `<30%` 暂停点——当 `mode === "kill"` 下可捕获敌人首次触发 `<30%` 暂停且 `active_combat.capture_window_shown === false` 时，置 `capture_window_shown = true` 并附带下发 `capture_window_opened` 事件（同场仅触发一次，不新增额外暂停点，既有 T6/T7/T19/T23 战斗段数 100% 零回归）。野怪血量跌至 `<= 10%` 时严格保持 v0.6.3 原行为（`npc_beg_mercy` 当即胜出）。

  * **统一结算与 Flag 真源**：为 `npcs.json` 中的 `bandit_boss` 补齐 `"defeat_flag": "boss_defeated"`，抽取统一的 `settleEnemyDefeatOrCapture()` 函数，确保死斗击杀与残血捕获共享同一套经验/潜能/银两奖励、`field_care` 回血、`demo_cleared`、`region_unlocked`、自动纪事与全城 `+12` 好感逻辑；全库所有 Boss 剧情与镇民庆贺判断**统一检查 `flags.<defeat_flag>`，严禁依赖 `!world.npcs[id].alive`**（因被捕获的 Boss 仍为 `alive: true`）。

* **战外强捉（仅限 `world_room` 内的非敌对氛围 NPC 与女伴）**：

  * 指令：`scroll capture <npc_id>`（通过前置校验后耗 1 刻；仅允许对 `membership === "world_room"` 目标发动——若要背刺已入队或客居角色，须先 `party dismiss --return` 送回外界再动手）。

  * **纯前置软错误拦截（零副作用，不推时间、不写 `daily_capture_locked`、无江湖后果）**：

    * 若目标 `allowed_modes` 包含 `"kill"`（野怪或阶段 Boss）：返回 `TARGET_NOT_WEAKENED`（`usage_hint` 提示须在死斗中削弱后用 `fight --action capture`）。

    * 若目标 `npc.daily_capture_locked === true`：返回 **`TARGET_ALREADY_ALERTED`**。

    * 若目标 `npc.effective_level > player.max_level + 12`：返回 **`TARGET_TOO_STRONG`**（叙事上视为主角察觉对方气机深不可测、未敢轻举妄动，严格遵守全库 `ok: false` 零副作用铁律）。

  * **真正出手后的独立防连点锁**：通过前置校验并掷骰失败后，推进 1 刻、给目标写入 **`daily_capture_locked: true`**（当日内禁止二次尝试捕获，跨子时一刻重置；**与战斗偷袭的 `alerted` 彻底解耦，互不污染**）并照常结算下方江湖后果与背刺。

* **软界线（允许背刺）**：通过前置校验后，对当前好感度已达其**基础招募门槛（`50 / 65 / 80`，不看向性加减与高阶拒招）**的 `world_room` 目标强行发动捕获时，无论掷骰成败均触发 `betrayal_triggered` 事件——目标好感度瞬间跌至 **`-80`**、`personal_bond` 重置为 `false`、主角善恶向性 **`-30`**。

* **捕获率公式**：

  * 战中捕获：

    $$\text{CaptureRate}_{\text{combat}} = \text{clamp}\Big(0.35 + \big(1 - \frac{\text{hp}}{\text{hp\_max}}\big)\times 0.45 + (\text{max\_level} - \text{npc\_eff})\times 0.03 + \text{busy\_bonus},\ 0.05,\ 0.90\Big)$$

    （目标处于 `npc_busy > 0` 时 `busy_bonus = +0.15`，否则为 `0`）。

  * 战外捕获：

    $$\text{CaptureRate}_{\text{out}} = \text{clamp}\Big(0.55 + (\text{max\_level} - \text{npc\_eff})\times 0.04,\ 0.05,\ 0.95\Big)$$

* **强捉良民的江湖后果（轻惩罚 · 人际震荡）**：

  * 捕获敌对野怪与阶段 Boss **无任何惩罚**。

  * 通过前置校验、对非敌对良民（氛围 NPC / 女伴）真正出手发动捕获时（无论掷骰成败），按以下顺序结算：

    1. 主角 `alignment` **`-15`**（构成背刺则改为 **`-30`**）。

    2. 同房间内所有目击 NPC（`membership === "world_room" && alive`，**含同房固定功能 NPC**）好感度 **`-15`**。

    3. 随行小队内所有 `righteous` 正道跟班好感度 **`-20`**，若满足「好感度跌破其基础招募门槛」或「未持有 `personal_bond` 且 `effective_level >= 30` 且主角已跌入 `evil`」任一条件，即触发 `companion_furious_leave` 事件，当场震怒离队返回并复位 `origin_room_id`（恢复满血满蓝）、重置 `personal_bond: false`、触发 `combat_ally_id` 级联清理并写入置顶记忆；小队内 `evil` 邪派跟班好感度 **`+3`**。

## **4.4 双轴控制（好感 + 顺从度）、驱使出战与卷中专属互动**

禁制区囚徒拥有独立属性 **顺从度 `obedience`（`0 ~ 100`）**：

* **初始顺从度**：$\text{obedience}_0 = \text{clamp}(30 + (\text{max\_level} - \text{npc\_eff})\times 2,\ 10,\ 70)$。

* **段前抗命判定、反噬与段末扣蓝顺序**（仅在完整分段动作 `attack` / `exert` 触发）：

  * 每段 `fight` 开始前先判定囚徒顺从度：

    * `obedience >= 60`：100% 听命出招。

    * `30 <= obedience <= 59`：每段 `20%` 概率触发 `prisoner_disobey`（划水不出招、**取消本段全部姿态效果含 `guard` 25% 减伤**，按 `voice` 嘲讽主角；段末**仍正常扣除驱使内力**）。

    * `obedience < 30`：每段 `30%` 概率触发抗命，其中 `10%` 升级为 `prisoner_backlash`（反噬：对主角造成 $\max(5, \lfloor \text{hp\_max} \times 0.08 \rfloor)$ 点气血损伤，强制 `hp = max(1, hp - dmg)` **绝不致死**，取消本段全部姿态效果，**当即收回画卷并记入 `retreated_ally_ids`**，本段段末**不再扣驱使内力**）。

  * **段末内力驱使**：未发生反噬收回时，每段 `attack` / `exert` 结束时在**段末统一扣除**主角内力 $\text{neili\_cost} = \max(6, \lfloor \text{npc\_eff} / 3 \rfloor)$（不抢占本段 `exert` 耗蓝）；若段末剩余内力不足，则清零当前内力并自动触发 `scroll_ally_recalled` 将囚徒收回画卷。

* **卷中三大专属互动（需处于 `in_scroll` 模式）**：

  1. **卷中纯幻境 1v1 切磋驯服（`scroll spar <npc_id>`）**：

     * 仅限对 `scroll_prison` 囚徒发动（**不受模板 `allowed_modes: []` 或 `["kill"]` 限制**；若当前已处于 `active_combat` 中则返回 **`IN_COMBAT`**）。首次调用 `scroll spar <npc_id>` 即刻创建 `combat_scene: "scroll_spar"` 并直接推演第 1 段（3\~5 招），后续分段由 `fight <npc_id>` 推进。

     * 强制 **1v1**（禁队友/召唤、禁 `capture`、禁 `kill`、**禁 `use` 伤药**、禁中途 `scroll close`，且关闭野怪 10% `npc_beg_mercy` 与 Boss 剧情结算）。

     * **双方满血满蓝快照还原**：开战前由 `active_combat` 完整快照四项数值（`pre_spar_player_hp`、`pre_spar_player_neili`、`pre_spar_npc_hp`、`pre_spar_npc_neili`），双方均以满血满蓝演武；战后无论胜负或撤退，**双方血蓝 100% 恢复至战前快照**（仅保留每段常规 2 饱食 / 4 精力消耗作为节流），绝不触发 `player_defeated_rescued` 且杜绝白嫖回血/回蓝。

     * **胜负与逃跑结算**：

       * **主角胜出**（对手 `<= 10%` 收手）：目标 **`obedience +15`**、**`affinity -2`**（非敌对良民额外扣主角 `alignment -5`）；**全画卷每日共享 1 次**经验/潜能结算（`world.scroll.daily_spar_reward_done`），公式为 `exp = clamp(npc_eff, 10, 60)`、`potential = clamp(floor(npc_eff * 1.3), 15, 80)`。

       * **主角战败**（主角 `<= 10%` 自动收手）或**中途 `flee` 逃跑成功**：不扣银两、不传送回城，目标 **`obedience -5`**。

  2. **卷中安抚赠礼（统一使用顶层 `gift <npc_id> <item_id>`）**：与外界共用 `daily_player_gift_done`——每日首次赠礼提升 **`affinity +2/+4`** 与 **`obedience +8`**；喂伤药（`item.effects?.hp > 0`）对受伤目标回血始终生效，但当日第 2 次及以后仅回血，不再增加 `affinity` 与 `obedience`。

  3. **私交解禁与显式放逐（`scroll release <npc_id> [--to guest|party|world]`）**：

     * **省略 `--to` 默认等同于 `--to guest`**。

     * **私交解禁路径（`--to guest` 含省略 / `--to party`）**：严格校验囚徒 `affinity` 须达到基础招募门槛（`50 / 65 / 80`，**豁免 `ALIGNMENT_INCOMPATIBLE`**）；未达门槛一律返回 **`PRISONER_NOT_REFORMED`** 拦截，绝不误删 Boss。达标后即刻释放 1 个禁制区格位、置 **`personal_bond: true`**（保留原 `alignment_tag`，不加主角正道向性）并自动写入 1 条置顶记忆：`--to party` 且 3 人小队有空位时直接进队；小队已满或 `--to guest` 时原地转为 **`scroll_guest`（客居区长住，含三大阶段 Boss，同步触发 `combat_ally_id` 级联清理）**。

     * **显式放生/放逐路径（`--to world`）**：不要求好感达标，专用于低好感腾出禁制区格位——释放格位并触发 `combat_ally_id` 与 `spotlight` 清理；普通 NPC 逃回并复位 `origin_room_id`（`world_room`，并**恢复满血满蓝**），克隆杂兵实例与阶段 Boss 则永久远遁江湖（`membership = "gone"`）。

# **5. 物理法则与上下文防爆架构（核心工程规格）**

## **5.1 常驻归属、全库在场过滤与战斗指针分离**

* **常驻归属（`npc.membership` 唯一互斥枚举）**：`world_room` | `party` | `scroll_prison` | `scroll_guest` | `gone`。

* **模板外键与原籍**：`world.npcs[id]` 持久化 `template_id`（克隆体指向母模板，普通 NPC 指向自身）、`custom_name`（克隆体 `{ zh, en }` 双语绰号）、`origin_room_id`、`origin_region_id`；内核所有静态属性读取统一走 `getNpcTemplate(world, id)`；`memory.js` 的 `resolveTargetEntityKey()` 同时识别 `save.world.npcs[id]`，放行动态克隆体记事。

* **全库统一房间在场过滤**：内核所有外界房间实体查询（`look`、`context.npcs`、强捉良民目击者等）**全部改为严格校验 `membership === "world_room" && alive`**（随行小队仅走 `context.party` 渲染，不混入房间 `context.npcs`）。

* **战斗与偷袭归属锁（含 `scroll_spar` 分流）**：

  * `fight` 校验目标前先判断 `active_combat?.combat_scene === "scroll_spar"`——若是，则放行 `active_combat.npc_id`（`membership === "scroll_prison"`）续战，**同时跳过 `world_room`、`allowed_modes.length === 0` 与 `allowed_modes.includes("spar")` 校验**，并禁用 `--action capture` 与 `--action summon`。

  * 其余外界 `fight`（含 `spar` 与 `kill`）及 `check --target --tactic` **一律强制要求目标 `membership === "world_room"`**，彻底杜绝原房间分身、误伤队友与重刷 Boss 漏洞。

* **战斗出战指针**：平时记录于 `world.party.combat_ally_id`，开战拷贝至 `active_combat.ally_id`；临阵换人仅改 `active_combat.ally_id`，**绝不篡改任何人的 `membership`**。

## **5.2 状态锁优先级、子命令级作用域与上下文隔离**

* **锁优先级**：**`active_combat` 优先级高于 `active_scroll`**。处于 `scroll_spar` 战斗期间，不可执行 `scroll close` / `scroll focus` / `gift` / `party swap` / `use`（含战斗伤药 `usable_in_combat`，由 `items.js` 拦截），仅按 `scroll_spar` 战斗白名单放行；`check.js` 须先于 `inCombat` 检查 `in_scroll` 锁以拦截战术 `check --target --tactic`。

* **`active_scroll` 场景锁**：在 `world.json` 新增 `active_scroll` 对象（非入画状态为 `null`）：执行 `scroll open [--focus <npc_id>]` 持久化 `active_scroll = { spotlight: [...], scene_hook: "..." }`；**空画卷时执行 `scroll open` 正常入画不报错**（`spotlight` 仅投影随行小队或 `[]`）。

* **子命令级严格作用域划分**：

  * **画卷外专属（`in_scroll` 下返回 `IN_SCROLL`）**：`go`、`travel`、`trade`、`take`、`rest`、`train`、`exert`、带 `--target --tactic` 的战术 `check`、`scroll open`、`scroll capture`、`party recruit`、`use water_flask --refill`。

  * **画卷内专属（外界返回 `NOT_IN_SCROLL`）**：`scroll close`、`scroll focus`、`scroll spar`、`scroll release`。

  * **内外通用**：`party list / dismiss / swap / set-combat / stance`、`talk`、`gift`、`event-effect`、不带 `--target --tactic` 的纯叙事 `check`、`look`、`status`、`bag`、`use`（常规）、`memory`、`guide`、`lang`、`timefmt`、`save`。

* **画卷内 `look`、`hud` 与 `context` 隔离**：

  * **外界模式**：`talk` / `gift` / `look <npc_id>` 合法目标为「当前房间 `world_room` NPC + 随行 `party` 成员」，严禁直接指向画卷内成员。

  * **画卷 `in_scroll` 模式**：

    * `talk` / `gift` / `look <npc_id>` 合法目标为 `party + scroll_prison + scroll_guest`；

    * **无参 `look` 返回画卷空间摘要**（`{ type: "scroll", name, desc, prison_used, prison_cap, guest_count, party_count }`），严禁泄漏外界房间描述与物品；

    * **`hud.room_name` 动态切换为画卷双文化异名**（如「山河百灵卷」/「回响魔典」）；

    * **`context.memories` 仅保留 `player` 记忆**（剔除外房 `room:` 记忆，避免与 `spotlight` 记忆重复）；

    * 强制将 **`context.exits`、`context.travel_routes`、`context.npcs`、`context.items`、`context.ambient_hints` 全部置为 `[]`**，杜绝外界房间路人与物品串台进画卷。

* **外界战斗白名单补充**：在 v0.6.3 既有战斗白名单基础上，新增放行 **`party stance`** 与 **`party list`**。

## **5.3 三级载荷投影与 `context.scroll_scene` 独立载荷**

为保持顶层 `data` 纯净（专供 `status` / `bag` / `look <id>` / `guide` / `party list` 等查询指令使用，杜绝与画卷名册撞车），画卷场景投影统一挂载至 **`context.scroll_scene`**（非入画时恒为 `null`）；同时为 `presenter.js` 的 `buildContext(save, worldData, { projection = "full" })` 增加 `projection` 开关：

```json
"scroll_scene": {
  "spotlight": [
    { "id": "bandit_boss", "name": "独眼刀客", "zone": "scroll_prison", "voice": "...", "affinity": 10, "obedience": 45, "memories": ["..."] }
  ],
  "other_roster": [
    { "id": "su_xiaowan", "name": "苏小婉", "zone": "party", "affinity": 60, "obedience": null }
  ],
  "scene_hook": "画卷青石坪上，苏小婉正警惕地盯着石柱旁的独眼刀客。"
}
```

1. **一级·当幕主角（完整卡：`name` + `voice` + 精简记忆）**：

   * 外界 `go` / `look` / `talk` / `fight`：当前房间 `world_room` 关键 NPC + 随行 3 人小队（群像时每人仅注入 **置顶记忆 + 最近 1 条普通记忆**；仅 `talk <npc_id>` 单聊时全量注入其个人记忆）。

   * 画卷 `in_scroll`：**`context.scroll_scene.spotlight` 完整角色卡硬顶 4 张**——内核优先从**随行小队**抽 `min(2, 小队人数)`、从画卷（禁制区 + 客居区）抽 `min(2, 画卷人数)`，某侧不足 2 人则由另一侧自动补位至多 4 人（加权优先抽取刚入画新人、低顺从囚徒、正邪对立组合并输出 `scene_hook`）。此时 `context.party` 折叠为极简 ID 列表，不再重复注入 `voice`。

2. **二级·背景名册（极简索引）**：未进入 `spotlight` 的其余画卷成员及第 3 名随行队员，仅在 `context.scroll_scene.other_roster` 输出 `{ id, name, zone, affinity, obedience }`，**彻底剥离 `voice` 与 `memories`**。

3. **三级·镜头外静默（0 字节，`projection: "minimal"`）**：外界赶路时画卷人员彻底隐身（仅 `hud` 附带计数）；执行 `bag`、`jiali`、`enable`、`train`、`use`、`rest` 等纯数值指令时，调用 `buildContext(..., { projection: "minimal" })`，**不注入**队友与画卷的 `voice` 与记忆。

## **5.4 镜头切焦（LRU 滑动替换）、脏指针清理与「无卡禁言」铁律**

* **画卷内点名与送礼切焦**：处于 `in_scroll` 模式执行 `talk <npc_id>`、`gift <npc_id> <item_id>` 或 `scroll focus <npc_id>` 时，若目标在 `other_roster`，内核将其置入 `spotlight[0]` 注入完整卡，并将最久未互动的 1 人退回 `other_roster`（触发 `spotlight_shifted`），卡数恒定 `<= 4`；若目标已在 `spotlight` 内，仅将其移至队首刷新活跃度（不下发 `spotlight_shifted`）。

* **统一脏指针清理（`sanitizeSpotlight(world)`）**：凡导致角色离开 `party + scroll_prison + scroll_guest` 合法集合的操作（`party dismiss --return`、`scroll release --to world`、`companion_furious_leave` 等），执行完毕后若 `active_scroll !== null`，立即从 `spotlight` 中剔除失效 ID 并按 `2+2` 权重自动补位至多 4 人。

* **系统自动置顶记忆防溢出策略**：`addMemoryEntry` 新增系统写入模式（如 `onPinFull: "demote_oldest"`）：当内核自动写入里程碑置顶记忆（击败 Boss、`companion_furious_leave`、`scroll release` 解禁等）且该实体已达 `max_pinned_memories_per_entity (2)` 时，**自动将最早的 1 条置顶记忆降级为普通记忆（`pinned: false`）并按常规上限淘汰**，绝不抛出 `PIN_LIMIT_EXCEEDED` 中断状态机；玩家手动 `memory add --pin` 仍严格抛出 `PIN_LIMIT_EXCEEDED`（T10 零回归）。

* **GM 宪章死规矩「无卡禁言」**：凡未在当前轮 JSON 拿到 `voice` 卡的角色，AI 严禁替其生成任何一句台词；里程碑事件（入队、被捉入卷、背刺翻脸、震怒离队、私交解禁）全部由内核自动写入 `memories.json`。

# **6. 世界内容扩容：12 位跨五城特色女伴与原有 NPC 补全**

## **6.1 原有 22 名氛围 NPC 武功补全原则**

为 v0.6.1 投放的 22 名市井氛围 NPC 补齐符合人设与城池梯度的 `effective_level`、`hp_max`、`neili_max`、`weapon_atk`、`default_jiali`、`alignment_tag`、`initial_affinity`、`recruitable: true`、`capturable: true`、`trait`（及 `assist_skills`）与 `fav_items`（普通市井如说书人/晒草学徒为 `4 ~ 10` 级；兵士/佣兵/斥候为 `18 ~ 34` 级；隐世高手如长安暗巷老乞丐设为 `32` 级制造探索惊喜）。因君王城与斯卡布罗暂未开设商店，全库所有 NPC 的 `fav_items` 均须从现有可购常规物品（如 `ration`、`hubing`、`jinchuang_yao`、`yulu_wan`、`spiced_tea`、`arcane_elixir` 等）中选取，严禁引用未定义物品 ID。

## **6.2 新增 12 位特色女性可结伴 NPC 清单（`src/data/npcs.json`）**

所有 12 名女伴外界统一配置 **`allowed_modes: ["spar"]`**（允许 1v1 切磋试招，无导师级每日经验奖励）、`recruitable: true`、`capturable: true`，补齐参战面板（`weapon_atk`、`neili_max`、`default_jiali`）：

| 城池 | 房间 | NPC ID | 中文名 / 英文名 | 人设与口吻 (`voice`) | 初始好感 / 向性 | 有效等级 / HP / 内力 / 攻 / 加力 | 被动特质 (`trait`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 平安镇 | `square` | `su_xiaowan` | 苏小婉 / Su Xiaowan | 初出茅庐的青衣小女侠；爽朗灵动、爱打抱不平，一见如故。 | `+45` / `righteous` | 12 / 140 / 60 / +6 / 4 | `spar_partner` |
| 平安镇 | `well` | `shen_qinghe` | 沈清禾 / Shen Qinghe | 游方采药小医女；温柔细心、轻声细语，见人受伤就碎碎念。 | `+25` / `righteous` | 8 / 110 / 40 / +4 / 2 | `field_care` |
| 长安 | `ca_inn` | `liu_ruyan` | 柳如烟 / Liu Ruyan | 琵琶名伶兼暗器高手；温婉妩媚、话里藏针，极通市井消息。 | `+15` / `neutral` | 26 / 260 / 120 / +10 / 8 | `check_assist` (`int/dex`) |
| 长安 | `ca_sword_hall` | `leng_yueshuang` | 冷月霜 / Leng Yueshuang | 孤傲独行女剑客；清冷话少、外冷内热，嘴嫌体正直。 | `-10` / `righteous` | 30 / 310 / 150 / +14 / 10 | `spar_partner` |
| 长安 | `ca_well` | `yin_hongling` | 殷红绫 / Yin Hongling | 赤衣魔门小妖女；娇俏腹黑、爱看热闹拱火，对主角一见钟情。 | `+45` / `evil` | 28 / 280 / 140 / +12 / 9 | `check_assist` (`dex/int`) |
| 天元城 | `ty_bazaar` | `ayiguli` | 阿依古丽 / Ayiguli | 西域明艳弯刀女镖师；豪爽泼辣、爱饮烈酒，熟知丝路风土。 | `+25` / `neutral` | 32 / 340 / 160 / +14 / 10 | `guide` |
| 天元城 | `ty_alchemy` | `luo_xiaoli` | 洛小璃 / Luo Xiaoli | 呆萌炼金天才少女；元气脱线、常炸炉，随手能搓奇效药瓶。 | `+30` / `neutral` | 26 / 240 / 150 / +10 / 8 | `field_care` |
| 君王城 | `kc_cathedral` | `cecilia` | 塞西莉亚 / Cecilia | 白银骑士团女圣骑；英姿飒爽、庄重正直，痛恨强捉良民。 | `+10` / `righteous` | 40 / 440 / 220 / +18 / 14 | `field_care` |
| 君王城 | `kc_arcane_ward` | `vivian` | 薇薇安 / Vivian | 秘法高塔傲娇女法师；毒舌挑剔却痴迷东方内力学说。 | `-5` / `neutral` | 42 / 390 / 260 / +18 / 15 | `spar_partner` |
| 君王城 | `kc_under_tavern` | `stella` | 丝黛拉 / Stella | 冷艳暗影女刺客；慵懒危险、把玩双匕，只认实力与筹码。 | `-15` / `evil` | 44 / 420 / 200 / +20 / 14 | `check_assist` (`dex/str`) |
| 斯卡布罗 | `scar_inn` | `evelyn` | 伊芙琳 / Evelyn | 迷雾海魅惑女船长；飒爽不羁、亦正亦邪，对魔典兴致勃勃。 | `-10` / `evil` | 48 / 480 / 240 / +22 / 16 | `guide` |
| 斯卡布罗 | `scar_lighthouse` | `serena` | 瑟琳娜 / Serena | 空灵迷雾魔女；神秘温柔、常念香草与星象箴言，宿命重逢（彩蛋）。 | `+50` / `neutral` | 52 / 500 / 300 / +24 / 18 | `spar_partner` |

# **7. CLI 指令集、耗时表、Schema 扩展与枚举契约**

## **7.1 新增与扩展顶层子命令（23 → 26 条）**

| 子命令 | 耗时 | 典型调用示例 | 核心职责 |
| :--- | :--- | :--- | :--- |
| **`gift`**（新增） | 1 刻 | `.\llmd.cmd gift {npc_id} {item_id}` | 画卷内外通用赠礼（禁送外界敌对怪；赠 `undroppable`/任务物品/孤本已装备武器报 `ITEM_UNDROPPABLE`；赠武器不改 NPC 面板；共用 `daily_player_gift_done`，基础 +2 / 偏好 +4；对囚徒首次额外 +8 顺从度；`item.effects?.hp > 0` 伤药对受伤伙伴/囚徒回血不限次数，当日第 2 次及以后仅回血不加好感顺从，满血或外界目标报 `DAILY_GIFT_DONE`；画卷内触发 LRU 切焦）。 |
| **`party`**（新增） | 0 刻 | `.\llmd.cmd party {list\|recruit\|dismiss\|swap\|set-combat\|stance} ...` | 管理 3 人随行小队：`recruit {npc_id}`（仅外界，满 3 人自动入卷 `scroll_guest`）；`dismiss {npc_id} [--return]`（`--return` 注册至 `BOOLEAN_FLAGS`；默认退入 `scroll_guest`，加 `--return` 普通 NPC 回并复位 `origin_room_id` 且回满血蓝、克隆/Boss 置 `gone`）；`swap {guest_id} [party_id]`（第二参数可选，空位直拉、满员省略报 `PARTY_FULL`）；`set-combat {npc_id\|none}` 设定或清空预设主战者（仅限 `party`/`scroll_prison`）；`stance {assist\|guard\|support}`（战中放行）。 |
| **`scroll`**（新增） | 0 刻（`capture`/`spar` 真正出手为 1 刻） | `.\llmd.cmd scroll {open\|close\|focus\|capture\|spar\|release} ...` | 山河百灵卷操作：展卷入画（`open --focus`，仅外界，空卷合法）、合卷（`close`，仅画卷内）、LRU 切焦（`focus`，仅画卷内）、战外强捉（`capture`，仅外界 `world_room` 非敌对目标，`TARGET_TOO_STRONG` 为 0 刻零副作用拦截，出手失败写 `daily_capture_locked`）、卷中 1v1 纯幻境满血切磋驯服（`spar`，仅画卷内且禁于战中，首调即打第 1 段）、私交解禁（`release` 省略 `--to` 默认 `guest`，不够门槛报 `PRISONER_NOT_REFORMED`）或显式放逐（`--to world`）。 |
| **`fight`**（扩展） | 1 刻 | `.\llmd.cmd fight {npc_id} --action {capture\|summon} [--target {npc_id}]` | 续战 `scroll_spar` 自动放行囚徒（跳过 `world_room` 与 `allowed_modes`）；新增战中残血捕获（`capture`，`<30%` 唯一硬门槛，失败触发抢攻 1 招或抵消 `npc_busy` 后暂停）与分段间隔临阵召唤/换人（`summon`，仅限 `party`/`scroll_prison`，校验非战中/非同人/囚徒内力，换人 + 抢攻 1 招或抵消 `npc_busy` 后立即暂停）。 |
| **`guide`**（扩展） | 0 刻 | `.\llmd.cmd guide {companion\|scroll}` | 新增同伴系统与山河百灵卷细则文档。 |

## **7.2 新档 Schema 扩展、跨日清单与 `hud` 键名（`schema_version: "0.7.5"`）**

* `player.json`：新增 `alignment: 0`，初始 `inventory` 新增 `spirit_scroll`（`undroppable: true`）。

* `world.json`：

  * 新增 `active_scroll: null`、`party: { combat_ally_id: null, stance: "assist" }`、`scroll: { daily_spar_reward_done: false, daily_alignment_templates: [], clone_seq: {} }`。

  * `active_combat` 扩展 `combat_scene: "world" | "scroll_spar"`、`ally_id`、`pre_spar_player_hp`、`pre_spar_player_neili`、`pre_spar_npc_hp`、`pre_spar_npc_neili`、`capture_window_shown: false`、`retreated_ally_ids: []`。

  * `world.npcs[id]` 新增 `template_id`、`custom_name`（`{ zh, en }` 或 `null`）、`origin_room_id`、`origin_region_id`、`membership`、`obedience`、`personal_bond: false`、`daily_player_gift_done: false`、`daily_capture_locked: false`（既有 `daily_gift_done` 保留专用于 NPC 福利）。

* **跨日（`total_ke` 跨 96 整数倍）新增重置清单**：`npc.daily_player_gift_done`、`npc.daily_capture_locked`、`world.scroll.daily_spar_reward_done`、`world.scroll.daily_alignment_templates`（保留既有 `daily_gift_done`、`daily_spar_done`、`alerted` 重置）；同时为所有 `scroll_prison` 囚徒自动回满 `neili`。

* `config.json`：`sandbox_daily_caps` 拆分 `max_affinity_gain: 8` 与 `max_affinity_loss: 15`（读取本地旧 `config.json` 时若缺省新键则自动回退默认值；`world.sandbox_daily_usage` 单 NPC 好感同步拆为 `{ gain, loss }`）。

* `hud` 新增字段键名约定：`alignment`（整数）、`alignment_label`（双语短标：正道/中立/邪派 / Righteous/Neutral/Evil）、`party_count`（`0~3`）、`scroll_prison`（`"x/cap"`）、`scroll_guest`（整数）；处于 `in_scroll` 时 `hud.room_name` 动态显示当前区域文化对应的画卷异名。

## **7.3 新增错误码与事件类型枚举**

* **新增错误码（净增 `+13` 个，总计 `28 → 41`，退出码一律为 0，全部遵守零副作用前置拦截；另复用 v0.6.3 既有 `AFFINITY_TOO_LOW` 于招募与轮换校验）**：

  * `SAVE_VERSION_INCOMPATIBLE`：尝试加载、复制或重置 v0.6.3 及更早版本旧档时返回，提示开新档。

  * `IN_SCROLL` / `NOT_IN_SCROLL`：处于画卷模式调用外界专属指令，或在外界调用画卷内专属指令。

  * `PARTY_FULL` / `SCROLL_PRISON_FULL`：小队已满 3 人且 `party swap` 未指定替换对象时返回 `PARTY_FULL`；禁制区已达当前境界容量上限返回 `SCROLL_PRISON_FULL`。

  * `ALIGNMENT_INCOMPATIBLE`：向性相悖拒招/拒换入队（好感不足基础招募门槛则复用既有 `AFFINITY_TOO_LOW`）。

  * `NPC_NON_RECRUITABLE` / `NPC_NON_CAPTURABLE`：试图招募不可招 NPC（含 15 功能 NPC 与外界敌对怪），或试图捕获 15 名固定功能 NPC。

  * `TARGET_NOT_WEAKENED` / `TARGET_TOO_STRONG`：战中目标血量 `>= 30%`（或战外对敌对怪直接调 `scroll capture`），或战外目标有效等级超出主角 `max_level + 12`（纯前置拦截，0 刻、零副作用）。

  * `DAILY_GIFT_DONE` / `PRISONER_NOT_REFORMED` / `ALLY_ALREADY_RETREATED`：当日已赠礼（或满血/外界目标二次喂药）、囚徒未达解禁门槛（`scroll release` 省略 `--to` 或指定 `guest`/`party` 时拦截）、或试图在同场战斗再次召出已退场/反噬退回的伙伴。

* **新增事件类型（共 `19` 个，总计 `27 → 46`，`events[].type`）**：

  * `gift_given`、`party_recruited`（含 `destination`）、`party_dismissed`、`party_swapped`、`companion_action`、`companion_retreat`、`companion_furious_leave`

  * `scroll_opened`、`scroll_closed`、`spotlight_shifted`、`capture_window_opened`、`capture_success`、`capture_failed`、`betrayal_triggered`

  * `prisoner_disobey`、`prisoner_backlash`、`scroll_ally_recalled`、`scroll_spar_complete`、`prisoner_released`

# **8. 核心验收用例清单（T24 \~ T30）**

在按 1.2 节回归口径确保 v0.6.3 既有验收用例（T1 \~ T23）全部通过的基础上，新增 7 条核心验收用例：

* **T24 · 新档初始化、旧档管理与折中好感上限闭环**：验证新档自带 `spirit_scroll`（含 `name_by_theme` 双文化异名与 `use spirit_scroll` 软错误引导）、`alignment: 0` 与 12 名新女伴（外界均支持 `spar` 且无导师经验）；验证旧档 `load`/`copy`/`reset` 返回 `SAVE_VERSION_INCOMPATIBLE`、`save list` 标 `compatible: false` 且 `save delete` 可正常清理旧档、`save reset` 清零合法新档的 `active_scroll`/`alignment`/`party`；验证 15 名功能 NPC `recruitable: false / capturable: false`、初始好感 `0`、允许 `gift`（`+2`）且保留张阿婆 `daily_gift_done` 福利不冲突；验证外界敌对怪禁 `gift` / `recruit` / `talk --affinity`；验证 `talk --affinity`（`±6`）、`gift`（`+2/+4`，赠武器不改 `weapon_atk`，禁物报 `ITEM_UNDROPPABLE`）与 `event-effect` 非对称上限 `8 / 15` 及跨日重置。

* **T25 · 善恶向性、分级招募、满员入卷与小队轮换**：验证向性相合 `-10`、正邪相悖高阶拒招（`ALIGNMENT_INCOMPATIBLE`）；验证 3 人编制上限与 4 类被动特质全队生效、同类不叠加（含 `check_assist` 技能关联属性匹配与 `magic: "int"`、`guide` 折扣同步反映于 `travel_routes`、`field_care` `kill`/捕获胜后回 `20%` 最大气血）；验证第 4 名招募对象自动进入 `scroll_guest`、`party dismiss` 默认入卷（并触发 `combat_ally_id` 级联清零）、`--return` 普通 NPC 复位 `origin_room_id` 回原房并回满血蓝而克隆/Boss 置 `gone`（防重刷）、`party set-combat none` 及 `party swap <guest_id> [party_id]` 空位直拉、换下时清理 `combat_ally_id` 与满员 `PARTY_FULL`。

* **T26 · 三姿态轻量协同、受击退场、临阵换人与全库在场锁**：验证外界 `spar` 强制 1v1、`fight` 与 `check --target` 锁死 `world_room`（杜绝分身与误伤队友）；验证 `kill` 仅 `attack/exert` 触发协同与囚徒扣蓝（`perform` 不触发）、开战残血/零蓝跳过入场及战中放行 `party stance`；验证 `assist`（含段末触发、遇求饶/首次 `<30%` 捕捉暂停自动跳过、扣伙伴内力与补刀触发捕捉窗口/胜利）/ `guard`（含 `floor(dmg * 0.25)` 分摊、中途退场取消余招减伤，且单招抢攻不触发分摊）/ `support`（`npc_busy` 封顶 1）及波及伤害每段最多判 1 次；验证气血 `<= 20%` 自动 `companion_retreat` 且本场不可重上、`summon` 校验非战中（`NOT_IN_COMBAT`）/非同人（`INVALID_ARGS`）/囚徒内力（`INSUFFICIENT_RESOURCE`）/仅限 `party`/`scroll_prison`（换人 + 抢攻/`busy` 抵消后立即暂停）、`rest` 同步恢复小队与客居区血蓝但不恢复囚徒血（囚徒跨日回满蓝）、死斗战败全队 `party` 成员 `20%` 气血保底。

* **T27 · 山河百灵卷双区容量、双语杂兵克隆与残血捕 Boss 闭环**：验证 `1 + floor(max_level / 10)` 容量成长与囚徒出战不腾格位；验证 `thug` 捕获克隆出 `thug_1`（带 `template_id`、双语 `custom_name`、支持 `memory add`、旧记忆迁移、原槽位置 `alive = false` 进入刷新冷却且刷新重置状态）且同模板每日仅首抓加向性；验证战外禁捕敌对怪、战中前置校验 `NOT_IN_COMBAT` / `SCROLL_PRISON_FULL` / `TARGET_NOT_WEAKENED`（`hp >= 30%` 即使 `npc_busy > 0` 亦拦截）、捕获失败触发抢攻 1 招或抵消 `npc_busy` 后暂停、首次 `<30%` 暂停附带 `capture_window_opened`（零双暂停）、`<= 10%` 保持求饶胜出与捕独眼刀客经 `settleEnemyDefeatOrCapture()` 触发 `demo_cleared`/解锁长安/镇民庆贺（破关 `+12` 好感跳过 `gone` 与 `scroll_prison`）。

* **T28 · 软界线背刺、防连点警觉、强捉轻惩罚与抗命/反噬顺序**：验证战外强捉仅限 `world_room`、`TARGET_TOO_STRONG` 为 0 刻零副作用纯前置拦截，真正出手失败才推 1 刻写 `daily_capture_locked` 防连点（二次报 `TARGET_ALREADY_ALERTED` 且不污染战斗 `alerted`）并结算后果；验证强捉良民扣向性、波及同房功能 NPC、正道跟班按精确条件触发震怒离队（复位 `origin_room_id` 回原房回满血蓝）与邪派跟班 `+3`；验证背刺按基础门槛判定、跌至 `-80` 并重置 `personal_bond`；验证段前先判抗命（`disobey` 取消姿态但仍扣蓝；`backlash` 非致死扣血、收回入 `retreated_ally_ids` 且不扣蓝）与段末扣蓝不足自动归卷。

* **T29 · 卷中纯幻境 1v1 切磋驯服、安抚喂药与解禁/放逐隔离**：验证 `scroll spar` 仅限囚徒、不受 `allowed_modes` 限制、战中调报 `IN_COMBAT`、首调打第 1 段且后续 `fight` 正常续战（绕过 `world_room` 与 `allowed_modes` 并禁 `capture`/`summon`）、双方满血满蓝演武且禁吃伤药、战后四项快照全还原、战败与 `flee` 均 `obedience -5` 及每日共享缩放奖励；验证内外 `gift` 共用 `daily_player_gift_done`（按 `item.effects?.hp > 0` 喂伤药，当日二次仅对受伤伙伴/囚徒回血，满血或外界目标报 `DAILY_GIFT_DONE`）；验证 `scroll release` 省略 `--to` 或传 `guest`/`party` 未达门槛返回 `PRISONER_NOT_REFORMED`，达标置 `personal_bond: true`（不改 `alignment_tag`，置顶记忆满 2 条自动降级最旧置顶而不报错）转 `scroll_guest`（同步清零 `combat_ally_id`），仅显式 `--to world` 允许低好感放生（普通 NPC 复位 `origin_room_id` 回原房回满血蓝）/永久放逐。

* **T30 · 场景锁、子命令作用域、`context.scroll_scene` 投影、LRU 切焦与 8KB 宪章验收**：验证 `active_combat` 优先级高于 `active_scroll`、空画卷 `scroll open` 合法、子命令级 `IN_SCROLL` / `NOT_IN_SCROLL` 拦截（验证画卷内放行 `event-effect` 与纯叙事 `check`，拦截战术 `check --target --tactic`）；验证画卷内无参 `look` 返回画卷摘要、`hud.room_name` 切为画卷异名、`look <npc_id>` 作用域隔离、`context.memories` 剔除外房 `room:` 记忆及外界 `context` 数组清零；验证小队 3 人 + 客居区 10+ 人时，`context.scroll_scene.spotlight` 严格 `<= 4` 张完整 `voice` 卡（2 小队 + 2 画卷）、其余压入 `context.scroll_scene.other_roster` 且不污染顶层 `data`；验证三级静默指令不注入 `voice`/记忆；验证 `talk`/`gift`/`scroll focus` 触发 LRU 切焦（`spotlight_shifted`）及离卷后 `sanitizeSpotlight` 自动清理补位；验证 `game_master.md` 体积 `<= 8192` 字节。

# **9. 工程实施建议：三批次拆包路线（供 Antigravity 执行）**

为降低对战斗状态机与全库实体查询的侵入风险，建议按以下 **3 个可独立验收的提交批次** 推进：

1. **Batch 1（数据底座 + 善恶/好感/赠礼）**：

   * 升级 `schema_version: "0.7.5"`、实现 `readSaveMeta()` 与 `SAVE_VERSION_INCOMPATIBLE` 拦截（覆盖 `load`/`copy`/`reset`）及 `--help`/`guide`/`save list|new|delete` 绕行；补齐 `npcs.json` 54 名 NPC 的 `recruitable` / `capturable` / `trait`（含敌对/Boss `trait: null`、`fav_items` 仅用现有可购物品及 `bandit_boss` 的 `defeat_flag: "boss_defeated"`）/ 真实武功面板 / 12 女伴 / 双语 `nickname_pool` 与 `items.json` `spirit_scroll`（含 `name_by_theme` 与 `getItemName()`）。

   * 实现 `getNpcTemplate(world, id)` 与全库 `membership === "world_room" && alive` 在场改造；落地 `alignment`、`talk --affinity` 禁外界敌对怪、`gift`（独立 `daily_player_gift_done`、`effects?.hp` 喂药、赠武器不改面板、`ITEM_UNDROPPABLE`）、`event-effect` 非对称好感上限 `8 / 15`、系统置顶降级策略与跨日重置清单。

   * **批次门禁**：跑通 T1\~T24（含 T9 `stage6.test.js` / T12 / `affinity.test.js` / `stage1` 适配）。

2. **Batch 2（三人小队 + 四特质 + 战斗协同）**：

   * 注册 `cli.js` `BOOLEAN_FLAGS` `"return"` 与 `check.js` `SLOT_ATTR` `magic: "int"`；实现 `party` 全套子命令（含 `swap [party_id]` 可选、`set-combat none`、满员入卷、`--return` 普通 NPC 复位 `origin_room_id` 回原房回满血蓝而克隆/Boss 置 `gone`、以及 `combat_ally_id` 统一不变量级联清理）与 4 类生活被动特质（含 `travel_routes` 折扣同步与 `check_assist` 技能关联匹配）。

   * 扩展外界 `kill` 战斗：开战残血/零蓝校验、仅 `attack/exert` 触发三姿态协同（`assist` 段末触发且遇求饶/首次 `<30%` 暂停跳过、波及每段最多 1 次、`guard` `floor(dmg * 0.25)` 分摊且单招抢攻不吃分摊、`support` `npc_busy` 封顶 1）、`companion_retreat`、`fight --action summon` 校验与换人抢攻暂停、`rest` 同步回血回蓝与战败全队 `party` 保底。

   * **批次门禁**：跑通 T25\~T26 且既有战斗回归（T6/T7/T19/T23）100% 通过。

3. **Batch 3（山河百灵卷 + 克隆捕获 + 场景锁 + 宪章）**：

   * 实现 `scroll` 全套子命令、子命令级 `IN_SCROLL` / `NOT_IN_SCROLL` 锁（放行 `event-effect` 与纯叙事 `check`，先于 `inCombat` 拦战术 `check`）、空画卷 `scroll open`、`scroll_spar` 与 `fight` 续战分流（跳过 `world_room` 与 `allowed_modes` 且禁 `capture`/`summon`、`items.js` 禁伤药）、`<30%` 唯一硬门槛与捕获失败抢攻、`TARGET_TOO_STRONG` 零副作用前置拦截、`daily_capture_locked` 独立锁、`settleEnemyDefeatOrCapture()` 统一结算、双语杂兵克隆/原槽位冷却/记忆迁移/`memory.js` 克隆体寻址、段前抗命反噬与段末扣蓝。

   * 实现 `context.scroll_scene` `2+2` 投影、`presenter.js` `projection: "minimal"` 三级静默、画卷内无参 `look` 与 `hud.room_name` 切换、`context.memories` 剔除外房记忆与外界 `context` 数组清零、`talk`/`gift`/`scroll focus` LRU 切焦与 `sanitizeSpotlight(world)`；更新 `guides.json`（`companion` / `scroll`）与 `game_master.md`（`<= 8192` 字节）。

   * **批次门禁**：跑通 T27\~T30 与全套自动化测试。
