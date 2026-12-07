# **LLMD — 同伴结伴、善恶向性与山河百灵卷系统规格**

**文档版本**：v0.7.5  
**所属主文档**：[LLMD (Large Language Model Dungeon) Game Design Document.md](./LLMD%20(Large%20Language%20Model%20Dungeon)%20Game%20Design%20Document.md)  
**关联数值文档**：[Formulas_and_Schema.md](./Formulas_and_Schema.md)

> **定位说明**：本文档定义 LLMD v0.7.5 起引入的 **善恶向性、好感度分级、三人随行小队、山河百灵卷（回响魔典）双区捕获与驱使、以及上下文防爆物理法则**，与主 GDD 的核心玩法及 `Formulas_and_Schema.md` 的数值公式共同构成完整设计真源。

---

# **1. 善恶向性与好感度系统**

## **1.1 主角善恶向性（`player.alignment`）**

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

## **1.2 好感度区间、差异化初始值与增长途径**

* **总区间与档位**：沿用 `[-100, +100]` 区间与 **11 档对称态度**（`blood_feud` \~ `sworn`），所有好感变动均统一钳位在此区间，兼容 `>= 10` 商业/情报福利。

* **初始好感分层（`npcs.json` 字段 `initial_affinity`）**：

  * 既有 15 名固定功能 NPC：强制 **`0`**。
  * **一见如故 / 宿命重逢（罕见）**：`+45 ~ +55`（如苏小婉 `+45`、殷红绫 `+45`、瑟琳娜 `+50` 官方彩蛋）。
  * **自来熟 / 热情型**：`+20 ~ +30`（如醉仙楼酒客、阿依古丽、洛小璃、老水手、集市琴师）。
  * **普通礼貌型**：`0 ~ +15`（如茶棚说书人、柳如烟、塞西莉亚、丝路向导）。
  * **防备 / 孤傲型**：`-15 ~ -5`（如冷月霜、薇薇安、丝黛拉、暗巷老乞丐、狮心门戟兵）。
  * **敌对野怪与阶段 Boss**：`-60 ~ -30`（泼皮无赖、沙盗斥候、独眼刀客、铁面判官、卡里姆）。

* **日常好感增长渠道**：

  1. **对话微调（`talk <npc_id> --affinity <-3..+3>`）**：每日 `±6` 绝对值上限（`world.talk_affinity_daily`），**无额外自动首聊 `+1`**；禁止对处于 `world_room` 的敌对怪/Boss（模板 `allowed_modes` 包含 `"kill"`）使用 `talk --affinity`（返回 `COMBAT_MODE_FORBIDDEN`），仅允许对非敌对 `world_room` NPC 以及 `party` / `scroll_prison` / `scroll_guest` 成员使用。

  2. **每日赠礼（`gift <npc_id> <item_id>`）**：

     * 向目标赠送常规消耗品/非绑定物品（赠送 `undroppable` 道具、任务物件、或仅有 `qty < 2` 的已装备武器时，一律返回 **`ITEM_UNDROPPABLE`**；**赠送武器仅消耗物品并结算好感/顺从度，不改变 NPC 的 `weapon_atk` 面板**）。
     * **禁止向处于 `world_room` 的敌对怪/Boss 赠礼**（`allowed_modes` 包含 `"kill"` 时返回 `COMBAT_MODE_FORBIDDEN`）；仅当其被捕获进入画卷后，方可在 `in_scroll` 模式下对其 `gift`。
     * 每日每 NPC 限 1 次好感增益（画卷内外共用 **`npc.daily_player_gift_done`**，与既有 NPC 福利字段 `daily_gift_done` 彻底独立）：基础 **`+2`** 好感；命中 NPC 偏好标签（`fav_items`）翻倍为 **`+4`** 好感。
     * **数据驱动喂药回血与防呆**：凡赠送物品满足 **`item.effects?.hp > 0`**（如金创药、玉露丸、星辉秘药），对**已受伤（`hp < hp_max`）**的 `party` / `scroll_guest` / `scroll_prison` 成员**始终生效回血**（回血量为 `min(npcState.hp_max, npcState.hp + item.effects.hp)`，不受每日 1 次限制）；当日首次赠送同时结算好感（囚徒另 `+8` 顺从度），**当日第 2 次及以后仅回血，不再增加 `affinity` 与 `obedience`**。若当日已赠礼且目标处于满血（`hp >= hp_max`）或属于 `world_room`，直接返回 `DAILY_GIFT_DONE` 防止白耗伤药。

  3. **沙盒精彩扮演**：单 NPC 每日经 `event-effect --affinity` 获得的**正向好感上限为 `8`**（负向扣减上限为 **`15`**）。单日 `talk --affinity (+6) + gift (+4) + event-effect (+8)` 理论最高 **`+18`**。

  4. **阶段 Boss 破关声望**：击败或捕获某城阶段 Boss 后，原籍属于该城（按 `origin_region_id` 判定）的所有正道与中立可招 NPC 自动 **`+12`** 好感（不受每日上限限制；跳过 `membership === "gone"` 与当前关押在 `scroll_prison` 的囚徒，结果钳位在 `[-100, +100]`）。

## **1.3 分级招募门槛、向性约束与私交豁免**

* **显式权限字段**：`npcs.json` 为所有 59 名 NPC 显式配置 `"gender": "male" | "female"` 与布尔字段 `recruitable`、`capturable`：

  * 15 名固定功能 NPC：`recruitable: false, capturable: false`。
  * 5 名敌对野怪/阶段 Boss：`recruitable: false, capturable: true`（外界调用 `party recruit` 一律返回 `NPC_NON_RECRUITABLE`；仅捕获后经画卷解禁方可入队/客居；同时配置 `trait: null` 与当地可购物的 `fav_items`）。
  * 39 名开放世界可结伴 NPC：`recruitable: true, capturable: true`（见 §5 统一名录）。

* **基础招募好感门槛**（按目标真实 `effective_level` 分三档，**不设主角等级硬门槛**）：

  * **低阶（`effective_level <= 15`）**：基础门槛 **`50`**
  * **中阶（`16 <= effective_level <= 35`）**：基础门槛 **`65`**
  * **高阶（`effective_level >= 36`）**：基础门槛 **`80`**

* **向性修正规则**（NPC 模板字段 `alignment_tag`: `"righteous" | "neutral" | "evil"`）：

  * **向性相合**（主角与 NPC 同为 `righteous` 或同为 `evil`）：门槛 **`-10`**。
  * **向性相悖**（正道 ↔ 邪派）：
    * 若 NPC `effective_level < 30`：门槛 **`+15`**。
    * 若 NPC `effective_level >= 30`：**直接拒绝自愿入队与轮换入队**（返回软错误 `ALIGNMENT_INCOMPATIBLE`）。
  * **中立兼容**：任一方为 `neutral` 时，无门槛加减，亦不拒招。

* **私交豁免（`personal_bond: true`）**：曾于画卷中达标解禁的角色，内核保留其原有 `alignment_tag`（本性难移），但置 `personal_bond: true`，此后入队与 `party swap` 轮换豁免正邪门槛加减及 `ALIGNMENT_INCOMPATIBLE` 拒招；若此后遭背刺重捉或触发震怒离队，则重置 `personal_bond: false`。

* **禁制区囚徒不可直接 `party recruit`**：对 `membership === "scroll_prison"` 的囚徒须先通过 `scroll release` 达标解禁，不可直接调用 `party recruit`。

---

# **2. 三人随行小队与战斗协同系统**

## **2.1 队伍结构、超员流转与入卷轮换**

* **编制上限**：外界随行小队（`membership === "party"`）最多 **3 名**伙伴；其中由 `world.party.combat_ally_id` 指定 **1 名预设主战者**（仅允许指向 `party` 或 `scroll_prison` 成员，或通过 `party set-combat none` 清空），其余随行成员为观战/聊天的随行位。

* **日常行为**：随行小队随主角 `go` / `travel` 同步移动，随时参与群像对话；城际 `travel` 的饱食/精力与 `--carriage` 银两**仅按主角 1 人结算**。

* **战时分工与切磋 1v1 约束**：

  * **仅外界 `kill` 模式允许主战伙伴参战**：进入外界 `kill` 战斗后，仅 `active_combat.ally_id` 指向的 1 人参战，其余随行伙伴退至场边观战，不参与伤害与受击结算。
  * **外界 `spar` 强制 1v1**：与导师、女伴或野怪切磋时，主战伙伴不参战。

* **超员流转与入卷轮换（山河百灵卷客居区联动）**：

  * **满员新招直入客居区**：当 3 人随行小队已满时，对第 4 名及以上的达标 NPC 执行 `party recruit`，内核**不报错拒绝**，而是将其 `membership` 直接置为 **`scroll_guest`（入卷客居）**，不占禁制区名额，并下发 `party_recruited`（含 `destination: "scroll_guest"`）事件。

  * **空位拉人与满员互换（`party swap <guest_id> [party_id]`）**：
    * 第二个参数 `party_id` 为可选：当小队人数 `< 3` 且省略 `party_id` 时，直接将 `guest_id` 从 `scroll_guest` 调入 `party`；当小队人数 `=== 3` 且省略 `party_id` 时，返回 `PARTY_FULL`；传入 `party_id` 时两者互换归属。
    * 轮换入队时，若 `guest_id` 未持有 `personal_bond: true`，须校验高阶正邪向性冲突（不合返回 `ALIGNMENT_INCOMPATIBLE`）。

  * **默认入卷暂歇 vs. 彻底送回/远遁（防重刷 Boss 与双杂兵）**：
    * 执行 `party dismiss <npc_id>` 时，**默认将对方从 `party` 退入 `scroll_guest` 留在画卷客居区**作为随身候补。
    * 显式附加 `--return` 时：普通氛围 NPC 与女伴改回 `world_room` 送回并复位 **`npcState.room_id = npcState.origin_room_id`**（保留好感度，并**同步恢复满血满蓝 `hp = hp_max, neili = neili_max`**）；**凡克隆体（`template_id !== id`）或模板 `allowed_modes` 包含 `"kill"` 的敌对/阶段 Boss，执行 `--return` 时与 `scroll release --to world` 对齐，直接置为 `membership = "gone"`（远遁江湖）**，严防放回原房无限刷 Boss 奖励或与原槽位杂兵重叠。

  * **主战指针统一不变量（级联清理）**：无论经由任何操作（`party dismiss`、`party swap`、`scroll release`、`companion_furious_leave` 等），**只要某角色的 `membership` 变更后不再属于 `party` 或 `scroll_prison`（即变为 `scroll_guest` / `world_room` / `gone`），内核一律自动将指向该角色的 `world.party.combat_ally_id` 置为 `null`**，彻底杜绝指向不可参战区域的脏指针。

## **2.2 主战位三姿态轻量协同（不设战力软帽）**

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

## **2.3 四类生活被动特质（全队生效，同类不叠加）**

每位可招募 NPC 在 `npcs.json` 中配置 1 项 `trait`（5 名敌对/Boss 模板显式配置 `trait: null`），随行 3 人小队的特质**全部同时生效**（同类取最高值不叠加；身处画卷客居区与禁制区的成员均不触发外界特质）：

1. **`guide`（旅途向导）**：城际 `travel` 时徒步与马车的饱食度、精力消耗降低 **`25%`**（若同时使用 `--carriage`，先按马车减半向下取整，再乘 `0.75` 向下取整）；城门房间的 `context.travel_routes` 展示消耗同步反映该折扣。
2. **`spar_partner`（闭关伴修）**：在 `can_train` 房间执行 `train practice` 时，每时辰潜能转化效率 **`+15%`**（向下取整）。
3. **`check_assist`（检定助攻）**：模板附加 `assist_skills` 数组（如 `["dex", "int"]`）；执行 `check --skill <arg>` 时，**同时匹配传入的 `<arg>` 键名与该武功解析后的 `scaling_attr`**（并在 `SLOT_ATTR` 中支持 `magic: "int"`），命中即令骰值修正自动 **`+2`**。
4. **`field_care`（行军照料）**：外界 `kill` 战斗胜利（含战中 `capture` 捕获成功）脱战后，自动包扎为主角回复 **`20%` 最大气血**（向下取整，不超过上限），并经由 `companion_action` 事件输出回血 `delta`。

---

# **3. 山河百灵卷 / 回响魔典系统**

## **3.1 道具定位、双文化异名与误用引导**

* **物品 ID**：`spirit_scroll`（类型 `artifact`，`undroppable: true`，新建存档初始自带）。
* **双语双文化异名**（`items.json` 配置 `name_by_theme`，通过共用 `getItemName(itemTpl, lang, regionTheme)` 在 `bag`、`look`、`use`、`gift`、`scroll` 等处统一按当前城池 `region_theme` 动态渲染）：
  * `wuxia` / `crossroads` 区域：**山河百灵卷** / *Scroll of Myriad Spirits*
  * `western_fantasy` 区域：**回响魔典** / *Grimoire of Echoes*
* **防呆引导**：对玩家误调用 `use spirit_scroll` 返回友好软错误（`INVALID_ARGS`），`usage_hint` 提示请使用 `scroll open` 展卷入画。

## **3.2 一卷两区结构与容量公式**

1. **禁制区（`scroll_prison`）**：关押被强行捕获、受心神禁制压制的囚徒。容量严格统计 `membership === "scroll_prison"` 的人数，公式挂钩主角武学上限 `max_level`：

   $$\text{prison\_capacity} = 1 + \lfloor \text{max\_level} / 10 \rfloor$$

   对应五城境界：5\~9 级 **1 格** → 10\~19 级 **2 格** → 20\~29 级 **3 格** → 30\~39 级 **4 格** → 40\~49 级 **5 格** → 50\~60 级 **6 格**。
   *注：囚徒被召出参战期间，其 `membership` 仍为 `scroll_prison`，**绝不腾出禁制区格位**，杜绝容量溢出。*

2. **客居区（`scroll_guest`）**：供高好感自愿熟人、满员超招伙伴及解禁私交角色长住的随身营地，**无硬容量上限**，不占用禁制区名额。

## **3.3 捕获规则、双语杂兵克隆与江湖后果**

* **捕获对象范围**：所有 `capturable: true` 的角色（39 名开放世界可结伴 NPC、野怪与三大阶段 Boss）。

* **可刷新杂兵的「捕获瞬间实例化克隆」（解决练级怪断档）**：
  * `thug`（泼皮无赖）、`ca_desert_raider`（沙盗斥候）等可刷新野怪在 `npcs.json` 中标记 `repeatable: true` 并配置双语绰号池 `nickname_pool: [{ "zh": "...", "en": "..." }, ...]`。
  * 外界平时保持原 ID；**一旦被成功捕获**：
    1. 内核瞬间在 `world.npcs` 中新建独立 ID（递增为 `thug_1`、`thug_2`，写入 `template_id: "thug"` 与 `{ zh, en }` 双语 `custom_name`；超出池长时循环取名并附带编号后缀如 `瘦猴泼皮·二` / `Skinny Ruffian #2`）存入禁制区。
    2. **原槽位进入刷新冷却**：将原槽位 `world.npcs[baseId]` 置为 **`alive = false`** 并写入 `respawn_at_ke = total_ke + tpl.respawn_shichen * 8`；到期刷新时除恢复 `alive = true` 与满血满蓝外，同步重置 `affinity = template.initial_affinity`、`alerted = false`、`daily_capture_locked = false`、`daily_player_gift_done = false`、`tactical_debuff = null`。
    3. 若 `memories.json` 中已有 `"npc:thug"` 旧纪事，内核将其整体**迁移**至 `"npc:thug_1"` 再写入捕获里程碑，随后清空 `"npc:thug"`。

* **战中残血捕获、`<30%` 唯一硬门槛、失败反击与统一结算**：
  * 指令：`fight --action capture`（仅限战斗中且 `mode === "kill"`；若 `active_combat === null` 返回 **`NOT_IN_COMBAT`**）。
  * **前置校验优先拦截**：在任何掷骰、耗时或反击结算之前，依次校验目标可捕获、禁制区未满（否则返回 `SCROLL_PRISON_FULL`）、以及目标气血严格满足 **`hp / hp_max < 0.30`**（否则返回 `TARGET_NOT_WEAKENED`）。**`npc_busy > 0` 不可绕过 `<30%` 血量硬门槛**，仅提供捕获率加成与失败免伤收益。
  * **失败反击惩罚（杜绝零风险连点）**：掷骰失败下发 `capture_failed` 事件，**对手趁隙免费抢攻 1 招（若对手处于 `npc_busy > 0` 则免伤并减 1 `npc_busy`；抢攻命中后若主角 `hp <= 0` 走完整 `handlePlayerDefeatedRescued` 结算；不扣减 `impaired.segments_left`），随后暂停本段**。
  * **零回归捕捉窗口**：复用敌方 `<30%` 暂停点——当 `mode === "kill"` 下可捕获敌人首次触发 `<30%` 暂停且 `active_combat.capture_window_shown === false` 时，置 `capture_window_shown = true` 并附带下发 `capture_window_opened` 事件（同场仅触发一次，不新增额外暂停点）。野怪血量跌至 `<= 10%` 时保持原行为（`npc_beg_mercy` 当即胜出）。
  * **统一结算与 Flag 真源**：`bandit_boss` 配置 `"defeat_flag": "boss_defeated"`，死斗击杀与残血捕获共享统一的 `settleEnemyDefeatOrCapture()` 管道，确保经验/潜能/银两奖励、`field_care` 回血、`demo_cleared`、`region_unlocked`、自动纪事与全城 `+12` 好感逻辑完全一致；全库所有 Boss 剧情与镇民庆贺判断**统一检查 `flags.<defeat_flag>`，严禁依赖 `!world.npcs[id].alive`**（因被捕获的 Boss 仍为 `alive: true`）。

* **战外强捉（仅限 `world_room` 内的非敌对氛围 NPC 与女伴）**：
  * 指令：`scroll capture <npc_id>`（通过前置校验后耗 1 刻；仅允许对 `membership === "world_room"` 目标发动——若要背刺已入队或客居角色，须先 `party dismiss --return` 送回外界再动手）。
  * **纯前置软错误拦截（零副作用，不推时间、不写 `daily_capture_locked`、无江湖后果）**：
    * 若目标 `allowed_modes` 包含 `"kill"`（野怪或阶段 Boss）：返回 `TARGET_NOT_WEAKENED`（`usage_hint` 提示须在死斗中削弱后用 `fight --action capture`）。
    * 若目标 `npc.daily_capture_locked === true`：返回 **`TARGET_ALREADY_ALERTED`**。
    * 若目标 `npc.effective_level > player.max_level + 12`：返回 **`TARGET_TOO_STRONG`**（叙事上视为主角察觉对方气机深不可测、未敢轻举妄动）。
  * **真正出手后的独立防连点锁**：通过前置校验并掷骰失败后，推进 1 刻、给目标写入 **`daily_capture_locked: true`**（当日内禁止二次尝试捕获，跨子时一刻重置；**与战斗偷袭的 `alerted` 彻底解耦，互不污染**）并照常结算下方江湖后果与背刺。

* **软界线（允许背刺）**：通过前置校验后，对当前好感度已达其**基础招募门槛（`50 / 65 / 80`，不看向性加减与高阶拒招）**的 `world_room` 目标强行发动捕获时，无论掷骰成败均触发 `betrayal_triggered` 事件——目标好感度瞬间跌至 **`-80`**、`personal_bond` 重置为 `false`、主角善恶向性 **`-30`**。

* **强捉良民的江湖后果（轻惩罚 · 人际震荡）**：
  * 捕获敌对野怪与阶段 Boss **无任何惩罚**。
  * 通过前置校验、对非敌对良民（氛围 NPC / 女伴）真正出手发动捕获时（无论掷骰成败），按以下顺序结算：
    1. 主角 `alignment` **`-15`**（构成背刺则改为 **`-30`**）。
    2. 同房间内所有目击 NPC（`membership === "world_room" && alive`，**含同房固定功能 NPC**）好感度 **`-15`**。
    3. 随行小队内所有 `righteous` 正道跟班好感度 **`-20`**，若满足「好感度跌破其基础招募门槛」或「未持有 `personal_bond` 且 `effective_level >= 30` 且主角已跌入 `evil`」任一条件，即触发 `companion_furious_leave` 事件，当场震怒离队返回并复位 `origin_room_id`（恢复满血满蓝）、重置 `personal_bond: false`、触发 `combat_ally_id` 级联清理并写入置顶记忆；小队内 `evil` 邪派跟班好感度 **`+3`**。

*(捕获率、顺从度、反噬及驱使扣蓝公式详见 [Formulas_and_Schema.md](./Formulas_and_Schema.md) §A.4。)*

## **3.4 双轴控制（好感 + 顺从度）、驱使出战与卷中专属互动**

禁制区囚徒拥有独立属性 **顺从度 `obedience`（`0 ~ 100`）**：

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
       * **主角胜出**（对手 `<= 10%` 收手）：目标 **`obedience +15`**、**`affinity -2`**（非敌对良民额外扣主角 `alignment -5`）；**全画卷每日共享 1 次**经验/潜能结算（`world.scroll.daily_spar_reward_done`）。
       * **主角战败**（主角 `<= 10%` 自动收手）或**中途 `flee` 逃跑成功**：不扣银两、不传送回城，目标 **`obedience -5`**。

  2. **卷中安抚赠礼（统一使用顶层 `gift <npc_id> <item_id>`）**：与外界共用 `daily_player_gift_done`——每日首次赠礼提升 **`affinity +2/+4`** 与 **`obedience +8`**；喂伤药（`item.effects?.hp > 0`）对受伤目标回血始终生效，但当日第 2 次及以后仅回血，不再增加 `affinity` 与 `obedience`。

  3. **私交解禁与显式放逐（`scroll release <npc_id> [--to guest|party|world]`）**：
     * **省略 `--to` 默认等同于 `--to guest`**。
     * **私交解禁路径（`--to guest` 含省略 / `--to party`）**：严格校验囚徒 `affinity` 须达到基础招募门槛（`50 / 65 / 80`，**豁免 `ALIGNMENT_INCOMPATIBLE`**）；未达门槛一律返回 **`PRISONER_NOT_REFORMED`** 拦截，绝不误删 Boss。达标后即刻释放 1 个禁制区格位、置 **`personal_bond: true`**（保留原 `alignment_tag`，不加主角正道向性）并自动写入 1 条置顶记忆：`--to party` 且 3 人小队有空位时直接进队；小队已满或 `--to guest` 时原地转为 **`scroll_guest`（客居区长住，含三大阶段 Boss，同步触发 `combat_ally_id` 级联清理）**。
     * **显式放生/放逐路径（`--to world`）**：不要求好感达标，专用于低好感腾出禁制区格位——释放格位并触发 `combat_ally_id` 与 `spotlight` 清理；普通 NPC 逃回并复位 `origin_room_id`（`world_room`，并**恢复满血满蓝**），克隆杂兵实例与阶段 Boss 则永久远遁江湖（`membership = "gone"`）。

---

# **4. 物理法则与上下文防爆架构**

## **4.1 常驻归属、全库在场过滤与战斗指针分离**

* **常驻归属（`npc.membership` 唯一互斥枚举）**：`world_room` | `party` | `scroll_prison` | `scroll_guest` | `gone`。
* **模板外键与原籍**：`world.npcs[id]` 持久化 `template_id`（克隆体指向母模板，普通 NPC 指向自身）、`custom_name`（克隆体 `{ zh, en }` 双语绰号）、`origin_room_id`、`origin_region_id`；内核所有静态属性读取统一走 `getNpcTemplate(world, id)`；`memories.js` 的 `resolveTargetEntityKey()` 同时识别 `save.world.npcs[id]`，放行动态克隆体记事。
* **全库统一房间在场过滤**：内核所有外界房间实体查询（`look`、`context.npcs`、强捉良民目击者等）**全部严格校验 `membership === "world_room" && alive`**（随行小队仅走 `context.party` 渲染，不混入房间 `context.npcs`）。
* **战斗与偷袭归属锁（含 `scroll_spar` 分流）**：
  * `fight` 校验目标前先判断 `active_combat?.combat_scene === "scroll_spar"`——若是，则放行 `active_combat.npc_id`（`membership === "scroll_prison"`）续战，**同时跳过 `world_room`、`allowed_modes.length === 0` 与 `allowed_modes.includes("spar")` 校验**，并禁用 `--action capture` 与 `--action summon`。
  * 其余外界 `fight`（含 `spar` 与 `kill`）及 `check --target --tactic` **一律强制要求目标 `membership === "world_room"`**，彻底杜绝原房间分身、误伤队友与重刷 Boss 漏洞。
* **战斗出战指针**：平时记录于 `world.party.combat_ally_id`，开战拷贝至 `active_combat.ally_id`；临阵换人仅改 `active_combat.ally_id`，**绝不篡改任何人的 `membership`**。

## **4.2 状态锁优先级、子命令级作用域与上下文隔离**

* **锁优先级**：**`active_combat` 优先级高于 `active_scroll`**。处于 `scroll_spar` 战斗期间，不可执行 `scroll close` / `scroll focus` / `gift` / `party swap` / `use`（含战斗伤药 `usable_in_combat`，由 `items.js` 拦截），仅按 `scroll_spar` 战斗白名单放行；`check.js` 须先于 `inCombat` 检查 `in_scroll` 锁以拦截战术 `check --target --tactic`。
* **`active_scroll` 场景锁**：在 `world.json` 维护 `active_scroll` 对象（非入画状态为 `null`）：执行 `scroll open [--focus <npc_id>]` 持久化 `active_scroll = { spotlight: [...], scene_hook: "..." }`；**空画卷时执行 `scroll open` 正常入画不报错**（`spotlight` 仅投影随行小队或 `[]`）。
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
* **外界战斗白名单补充**：除既有战斗白名单指令外，同步放行 **`party stance`** 与 **`party list`**。

## **4.3 三级载荷投影与 `context.scroll_scene` 独立载荷**

为保持顶层 `data` 纯净（专供 `status` / `bag` / `look <id>` / `guide` / `party list` 等查询指令使用，杜绝与画卷名册撞车），画卷场景投影统一挂载至 **`context.scroll_scene`**（非入画时恒为 `null`）；同时 `presenter.js` 的 `buildContext(save, worldData, { projection = "full" })` 支持 `projection` 开关：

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

## **4.4 镜头切焦（LRU 滑动替换）、脏指针清理与「无卡禁言」铁律**

* **画卷内点名与送礼切焦**：处于 `in_scroll` 模式执行 `talk <npc_id>`、`gift <npc_id> <item_id>` 或 `scroll focus <npc_id>` 时，若目标在 `other_roster`，内核将其置入 `spotlight[0]` 注入完整卡，并将最久未互动的 1 人退回 `other_roster`（触发 `spotlight_shifted`），卡数恒定 `<= 4`；若目标已在 `spotlight` 内，仅将其移至队首刷新活跃度（不下发 `spotlight_shifted`）。
* **统一脏指针清理（`sanitizeSpotlight(world)`）**：凡导致角色离开 `party + scroll_prison + scroll_guest` 合法集合的操作（`party dismiss --return`、`scroll release --to world`、`companion_furious_leave` 等），执行完毕后若 `active_scroll !== null`，立即从 `spotlight` 中剔除失效 ID 并按 `2+2` 权重自动补位至多 4 人。
* **系统自动置顶记忆防溢出策略**：`addMemoryEntry` 支持系统写入模式 `onPinFull: "demote_oldest"`：当内核自动写入里程碑置顶记忆（击败/捕获 Boss、`companion_furious_leave`、`scroll release` 解禁等）且该实体已达 `max_pinned_memories_per_entity (2)` 时，**自动将最早的 1 条置顶记忆降级为普通记忆（`pinned: false`）并按常规上限淘汰**，绝不抛出 `PIN_LIMIT_EXCEEDED` 中断状态机；玩家手动 `memory add --pin` 仍严格抛出 `PIN_LIMIT_EXCEEDED`。
* **GM 宪章铁律「无卡禁言」**：凡未在当前轮 JSON 拿到 `voice` 卡的角色，AI 严禁替其生成任何一句台词；里程碑事件（入队、被捉入卷、背刺翻脸、震怒离队、私交解禁）全部由内核自动写入 `memories.json`。

---

# **5. 开放世界可结伴 NPC 统一名录（共 39 名 · 按五城排列）**

> 全库 39 名开放世界可结伴 NPC（不再按性别或旧版“氛围”标签拆表）均配置 `recruitable: true`、`capturable: true`、`"gender": "male" | "female"`、`alignment_tag`、`trait`（及 `assist_skills`）与 `fav_items`。其中 29 名武人、施法者与特色侠侣开放 `allowed_modes: ["spar"]`（允许大世界 1v1 切磋试招，无导师每日经验奖励），其余 10 名纯市井文职保留 `allowed_modes: []`。全库 NPC 模板的 `gender` 亦随 `context.npcs` / `party` / `look` / `talk` 透出；已有 `0.7.5` 存档在 `loadSave()` 时会自动补录新增模板 NPC。

## **5.1 平安镇（2 名）**

| 房间 | NPC ID | 中英文名 | 性别 | 切磋 | 有效等级 / HP / 内力 / 攻 / 加力 | 初始好感 / 向性 | 被动特质 (`trait`) | 人设与口吻 (`voice`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `square` | `su_xiaowan` | 苏小婉 / Su Xiaowan | 女 | `spar` | 12 / 140 / 60 / +6 / 4 | `+45` / `righteous` | `spar_partner` | 初出茅庐的青衣小女侠；爽朗灵动、爱打抱不平，一见如故。 |
| `well` | `shen_qinghe` | 沈清禾 / Shen Qinghe | 女 | `spar` | 8 / 110 / 40 / +4 / 2 | `+25` / `righteous` | `field_care` | 游方采药小医女；温柔细心、轻声细语，见人受伤就碎碎念。 |

## **5.2 长安城（8 名）**

| 房间 | NPC ID | 中英文名 | 性别 | 切磋 | 有效等级 / HP / 内力 / 攻 / 加力 | 初始好感 / 向性 | 被动特质 (`trait`) | 人设与口吻 (`voice`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ca_square` | `ca_storyteller` | 茶棚说书人 / Teahouse Storyteller | 男 | 无 | 6 / 70 / 0 / +0 / 0 | `0` / `neutral` | `check_assist` (`int`) | 摇扇拍木、抑扬顿挫，专讲关中江湖与终南旧闻（只说书闲聊，不卖货）。 |
| `ca_inn` | `ca_drunkard` | 醉仙楼酒客 / Boasting Drinker | 男 | `spar` | 12 / 130 / 20 / +4 / 2 | `0` / `neutral` | `field_care` | 满脸通红、大舌头吹牛，逢人便夸当年单挑山贼的威风。 |
| `ca_inn` | `liu_ruyan` | 柳如烟 / Liu Ruyan | 女 | `spar` | 26 / 260 / 120 / +10 / 8 | `+15` / `neutral` | `check_assist` (`int/dex`) | 琵琶名伶兼暗器高手；温婉妩媚、话里藏针，极通市井消息。 |
| `ca_sword_hall` | `leng_yueshuang` | 冷月霜 / Leng Yueshuang | 女 | `spar` | 30 / 310 / 150 / +14 / 10 | `-10` / `righteous` | `spar_partner` | 孤傲独行女剑客；清冷话少、外冷内热，嘴嫌体正直。 |
| `ca_west_market` | `ca_hu_merchant` | 胡商驼夫 / Caravan Drover | 男 | 无 | 10 / 100 / 0 / +2 / 0 | `0` / `neutral` | `guide` | 汉话带着胡音、爽朗豪迈，爱聊西行天元城的沙尘与奇货（只闲聊路况，不卖货）。 |
| `ca_west_gate` | `ca_west_sentry` | 西门老卒 / West Gate Veteran | 男 | `spar` | 20 / 200 / 60 / +8 / 4 | `0` / `righteous` | `guide` | 眯眼望向西边官道，提醒出城去天元城一定要备足干粮。 |
| `ca_well` | `yin_hongling` | 殷红绫 / Yin Hongling | 女 | `spar` | 28 / 280 / 140 / +12 / 9 | `+45` / `evil` | `check_assist` (`dex/int`) | 赤衣魔门小妖女；娇俏腹黑、爱看热闹拱火，对主角一见钟情。 |
| `ca_back_alley` | `ca_alley_beggar` | 暗巷老乞丐 / Alley Beggar | 男 | `spar` | 32 / 310 / 180 / +12 / 8 | `0` / `neutral` | `check_assist` (`int/dex`) | 缩在墙根晒太阳、眼神精明，偶尔吐露几句含糊的江湖暗语。 |

## **5.3 天元城（9 名）**

| 房间 | NPC ID | 中英文名 | 性别 | 切磋 | 有效等级 / HP / 内力 / 攻 / 加力 | 初始好感 / 向性 | 被动特质 (`trait`) | 人设与口吻 (`voice`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ty_east_street` | `huo_liancheng` | 霍连城 / Huo Liancheng | 男 | `spar` | 36 / 370 / 180 / +15 / 12 | `+10` / `righteous` | `guide` | 镇守丝路多年的大漠断刀游侠；豪爽重义、嗓音洪亮，最熟西域险道与风沙规矩。 |
| `ty_teahouse` | `ty_silk_broker` | 丝绸掮客 / Silk Broker | 男 | 无 | 8 / 80 / 0 / +0 / 0 | `0` / `neutral` | `check_assist` (`int`) | 精明客套、笑眯眯，边品茶边聊长安与君王城的货价差（只谈行情，不卖货）。 |
| `ty_bazaar` | `ty_caravan_guide` | 丝路驼队向导 / Caravan Guide | 男 | `spar` | 16 / 160 / 40 / +6 / 3 | `0` / `neutral` | `guide` | 嗓音沙哑、见多识广，爱聊大漠风沙与东西方稀奇物产。 |
| `ty_bazaar` | `ayiguli` | 阿依古丽 / Ayiguli | 女 | `spar` | 32 / 340 / 160 / +14 / 10 | `+25` / `neutral` | `guide` | 西域明艳弯刀女镖师；豪爽泼辣、爱饮烈酒，熟知丝路风土。 |
| `ty_exchange` | `ty_abacus_clerk` | 钱庄算盘手 / Exchange Clerk | 男 | 无 | 5 / 65 / 0 / +0 / 0 | `0` / `neutral` | `check_assist` (`int`) | 噼里啪啦拨着算盘，解释各地银两银币在此如何通用折算。 |
| `ty_tavern` | `ty_mercenary_boaster` | 吹牛佣兵 / Boastful Mercenary | 男 | `spar` | 22 / 220 / 70 / +10 / 5 | `0` / `neutral` | `spar_partner` | 拍着黑麦酒杯大笑，吹嘘自己在西边见过巨龙与火球术。 |
| `ty_alchemy` | `luo_xiaoli` | 洛小璃 / Luo Xiaoli | 女 | `spar` | 26 / 240 / 150 / +10 / 8 | `+30` / `neutral` | `field_care` | 呆萌炼金天才少女；元气脱线、常炸炉，随手能搓奇效药瓶。 |
| `ty_arcane_hall` | `ty_spark_novice` | 秘术见习生 / Arcane Novice | 女 | `spar` | 18 / 160 / 110 / +6 / 5 | `0` / `righteous` | `spar_partner` | 盯着漂浮烛火出神，兴奋地讨论东方的“内力”和“魔力”是否同源。 |
| `ty_west_gate` | `ty_west_scout` | 西域斥候 / Frontier Scout | 男 | `spar` | 26 / 250 / 90 / +11 / 7 | `0` / `neutral` | `guide` | 披着风沙斗篷、干练警觉，提醒西去君王城路途遥远需备车马。 |

## **5.4 君王城（10 名）**

| 房间 | NPC ID | 中英文名 | 性别 | 切磋 | 有效等级 / HP / 内力 / 攻 / 加力 | 初始好感 / 向性 | 被动特质 (`trait`) | 人设与口吻 (`voice`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `kc_east_gate` | `kc_gate_halberdier` | 狮心门戟兵 / Lionheart Halberdier | 男 | `spar` | 30 / 310 / 100 / +14 / 8 | `0` / `righteous` | `spar_partner` | 站姿笔挺、口吻威严，盘问一句来意后便提醒城内禁斗。 |
| `kc_knight_hall` | `garand` | 加兰德 / Garand | 男 | `spar` | 44 / 480 / 220 / +20 / 15 | `+5` / `righteous` | `field_care` | 白银骑士团退役剑圣；白须如戟、沉稳如山，重诺守礼，最看重危难时的担当。 |
| `kc_royal_square` | `kc_bard` | 广场吟游诗人 / Plaza Bard | 男 | 无 | 10 / 95 / 30 / +2 / 0 | `0` / `neutral` | `check_assist` (`int/dex`) | 拨弄鲁特琴、辞藻华丽，吟唱白银骑士荣耀与王都八卦。 |
| `kc_cathedral` | `kc_quiet_pilgrim` | 祈祷朝圣者 / Quiet Pilgrim | 女 | 无 | 8 / 85 / 40 / +0 / 0 | `+5` / `righteous` | `field_care` | 语调轻柔虔诚，感叹圣光大教堂的彩绘玻璃能抚平旅途疲惫。 |
| `kc_cathedral` | `cecilia` | 塞西莉亚 / Cecilia | 女 | `spar` | 40 / 440 / 220 / +18 / 14 | `+10` / `righteous` | `field_care` | 白银骑士团女圣骑；英姿飒爽、庄重正直，痛恨强捉良民。 |
| `kc_inn` | `kc_gossip_squire` | 休假骑士侍从 / Off-Duty Squire | 男 | `spar` | 24 / 240 / 80 / +10 / 6 | `0` / `righteous` | `spar_partner` | 边啃烤肉边眉飞色舞，热衷八卦骑士团比武与秘法高塔怪事。 |
| `kc_arcane_ward` | `vivian` | 薇薇安 / Vivian | 女 | `spar` | 42 / 390 / 260 / +18 / 15 | `-5` / `neutral` | `spar_partner` | 秘法高塔傲娇女法师；毒舌挑剔却痴迷东方内力学说。 |
| `kc_mage_tower` | `aldric` | 奥德里奇 / Aldric | 男 | `spar` | 46 / 410 / 310 / +20 / 17 | `-5` / `neutral` | `check_assist` (`int/dex`) | 秘法高塔首席星界术士；冷峻孤傲、言辞犀利，痴迷星界法则与异域功法源流。 |
| `kc_under_tavern` | `kc_hooded_drinker` | 兜帽酒客 / Hooded Drinker | 男 | `spar` | 28 / 260 / 100 / +12 / 8 | `-10` / `evil` | `check_assist` (`dex/str`) | 压低帽檐、声音沙哑，在阴影里低声聊着暗巷与黑市的风声。 |
| `kc_under_tavern` | `stella` | 丝黛拉 / Stella | 女 | `spar` | 44 / 420 / 200 / +20 / 14 | `-15` / `evil` | `check_assist` (`dex/str`) | 冷艳暗影女刺客；慵懒危险、把玩双匕，只认实力与筹码。 |

## **5.5 斯卡布罗（10 名）**

| 房间 | NPC ID | 中英文名 | 性别 | 切磋 | 有效等级 / HP / 内力 / 攻 / 加力 | 初始好感 / 向性 | 被动特质 (`trait`) | 人设与口吻 (`voice`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `scar_rune_shop` | `soren` | 索伦 / Soren | 男 | `spar` | 48 / 490 / 240 / +22 / 16 | `+15` / `neutral` | `check_assist` (`str/con`) | 隐居西海的符文铸剑大师；粗豪爱酒、臂力惊人，谈起神兵锻造便眉飞色舞，只敬硬汉。 |
| `scar_fair` | `scar_fair_bard` | 集市琴师 / Fairground Minstrel | 女 | 无 | 12 / 110 / 50 / +4 / 2 | `0` / `neutral` | `check_assist` (`int/dex`) | 语气温和带点谜语味，常哼唱关于香芹、鼠尾草、迷迭香与百里香的古谣。 |
| `scar_herb_shop` | `scar_herb_sorter` | 晒草学徒 / Herb-Sorting Apprentice | 女 | 无 | 6 / 75 / 20 / +0 / 0 | `+5` / `righteous` | `field_care` | 满身清香、细声细气，如数家珍地介绍店里晒干的四种招牌香草（只闲聊，不卖货）。 |
| `scar_inn` | `scar_old_sailor` | 老水手 / Old Sailor | 男 | `spar` | 22 / 230 / 60 / +9 / 5 | `0` / `neutral` | `guide` | 叼着烟斗、嗓门粗哑，逢人便吹嘘迷雾海的幽灵船与海怪。 |
| `scar_inn` | `evelyn` | 伊芙琳 / Evelyn | 女 | `spar` | 48 / 480 / 240 / +22 / 16 | `-10` / `evil` | `guide` | 迷雾海魅惑女船长；飒爽不羁、亦正亦邪，对魔典兴致勃勃。 |
| `scar_harbor` | `scar_fisherman` | 码头渔夫 / Harbor Fisherman | 男 | 无 | 10 / 110 / 0 / +3 / 0 | `0` / `neutral` | `field_care` | 朴实健谈，晒着渔网闲聊潮汐变化与海蚀遗迹传来的怪声。 |
| `scar_lighthouse` | `scar_lamp_keeper` | 添油灯塔仆役 / Lighthouse Keeper | 男 | 无 | 14 / 130 / 50 / +4 / 2 | `0` / `neutral` | `check_assist` (`int`) | 说话慢悠悠，守着旋转魔法灯火讲起海雾最浓时的奇景。 |
| `scar_lighthouse` | `serena` | 瑟琳娜 / Serena | 女 | `spar` | 52 / 500 / 300 / +24 / 18 | `+50` / `neutral` | `spar_partner` | 空灵迷雾魔女；神秘温柔、常念香草与星象箴言，宿命重逢（彩蛋）。 |
| `scar_cove` | `cassius` | 卡修斯 / Cassius | 男 | `spar` | 54 / 530 / 300 / +25 / 19 | `-15` / `evil` | `spar_partner` | 独步迷雾海的传奇流亡剑豪；寡言危险、剑气森寒，不问正邪，唯独敬重能接下他三剑的强者。 |
| `scar_ruins` | `scar_ruin_scholar` | 拓碑老学者 / Relic Scholar | 男 | `spar` | 20 / 170 / 120 / +6 / 4 | `0` / `neutral` | `check_assist` (`int`) | 戴着单边镜临摹残破星图，喃喃自语这处海蚀遗迹绝非寻常建筑。 |
