# **LLMD — 核心数值公式与静态 Schema 规格**

**文档版本**：v0.6.3  
**所属主文档**：[LLMD (Large Language Model Dungeon) Game Design Document.md](./LLMD%20(Large%20Language%20Model%20Dungeon)%20Game%20Design%20Document.md)

---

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
  * `BaseDmg = 4 + floor(攻方有效攻 * 0.8) + floor((攻方主属性 - 10) * 0.5) + 武器攻击 + floor(本招实际加力 * 0.8)`（`主属性` 由当前激发武功 `scaling_attr` 决定：剑法默认 `str`，法术 `spark_bolt` 使用 `int`；持法杖时按 `magic` 槽位有效等级与法杖 `atk` 结算）。  
  * `FinalDmg = max(3, floor((BaseDmg - floor(守方有效闪 * 0.35)) * 姿态倍率 * rand(0.9, 1.1)))`  
  * 绝招 `perform` 由当前激发武功/法术的 `perform` 配置驱动（`qingyun`：25 内力 / 1.8x；`seven_stars`：35 内力 / 2.0x；`cross_slash`：32 内力 / 1.95x；`arcane_flare`：30 内力 / 2.1x），并立即结束本段。  
* **三大战术姿态**：  
  * `aggro`（猛攻）：己方命中 \+5%，造成伤害 x1.15，承受伤害 x1.15。  
  * `defend`（稳守）：造成伤害 x0.80，承受伤害 x0.75，敌方命中 \-5%。  
  * `evade`（游走）：己方命中 \-5%，敌方命中 \-12%，`flee` 逃跑率 \+10%。  
* **逃跑成功率**：`FleeRate = clamp(0.50 + (我方有效轻功 - 敌方有效武功) * 0.03 + (我方身法 - 敌方身法) * 0.015 + 姿态或busy加值, 0.20, 0.90)`（敌方 `busy` 时 `+25%`；逃跑失败耗本段并挨对手 1 招）。  
* **NPC 面板映射与 Boss AI**：NPC 默认四维 20，攻/闪/内功均取面板"有效武功"。独眼刀客持鬼头刀（+10）、默认加力 10（每招耗 10 内力，**设 25 点保底蓝线**——剩余内力 ≤25 时暂停常规加力，确保有蓝施展技能）；HP 首次 \<50% 且内力 ≥25 自动释放重斩（1.5x 伤，耗 25 内力，限 1 次）；HP \<35% 且内力 ≥20 时 50% 概率触发运功回气（耗 20 内力回 35 气血，限 1 次）。

# **A.3 修炼速率、消耗与自然回复**

* **打坐（train meditate）**：每时辰耗 15 饱食、10 精力。只要当前 `neili < neili_max` 或 `neili_max < max_neili_cap` 即可打坐（双满时中断或拒绝）。上限未满时，未激发特殊内功每时辰涨 +4 `neili_max`，激发特殊内功后按 `meditate_gain`（`base + floor(根骨 / con_div)`）增长：`tuna_force` 为 `8 + floor(根骨 / 10)`（默认 +10），`zhongnan_force` 为 `12 + floor(根骨 / 8)`（默认 +14），`knight_aura` 为 `14 + floor(根骨 / 8)`（默认 +16）；每完成 1 时辰均将当前 `neili` 补满至 `neili_max`，并同步顺涨 `hp_max` 与当前 `hp`。每时辰 2% 概率走火入魔（立即中断、-15 HP、当前内力减半，保留已完成时辰上限）。  
* **练功（train practice）**：每时辰耗 15 饱食、12 精力，最多转化 `15 + floor(悟性 / 2)` 点潜能（默认 25 点/时辰），按 1 潜能 \= 1 熟练度推进；升至目标等级 L 需 `max(1, floor(L * 10 / 悟性))` 点潜能。  
* **日常消耗与归零惩罚**：`go` 耗 1 饱食/1 精力；每段 `fight` 耗 2 饱食/4 精力；`take water_bucket` 耗 15 饱食/10 精力；免费 `rest` 需 `food >= 10` 并耗 10 饱食。`food = 0` 禁止 `train` 且战斗伤害 \-20%、命中 \-10%；`jingli = 0` 禁止 `train`、体能 `check` 与打水任务。  
* **自然回复**：非战斗状态不自动回血；每推进 1 时辰（每满 8 刻）自然回复 **\+5 精力、+3 内力**（免费打盹推进 2 时辰同样正常计入 \+10 精力、+6 内力；战斗中不触发）。  
* **城际旅行（travel）消耗与防软锁力竭公式**：按路线消耗 `travel_shichen` 时辰、`food_cost` 饱食与 `jingli_cost` 精力；使用 `--carriage` 时耗时及饱食/精力消耗减半（`floor(cost / 2)`）并扣除 `carriage_silver`。若饱食或精力不足，扣至 `0` 后照常出发，总缺口 `d = food_deficit + jingli_deficit` 折算为 `floor(d / 2)` 点气血力竭损伤（`hp = max(1, hp - floor(d / 2))`，绝不致死）并触发 `travel_exhausted`。旅途推进时间正常触发跨日重置、NPC 刷新与 `+3 内力/时辰` 自然回复，**不触发自然精力回复**。
* **开发验算建议**：实现战斗模块时附带编写一个轻量蒙特卡洛模拟脚本（跑 1000 局），验证目标胜率（下列等级均指**单门武功等级，三套均练至此级，对应有效等级 15 / 18 / 22 级**）：10 级硬刚 Boss 胜率 \~10%\~15%，12 级智取 \+ 2\~3 金创药胜率 \~65%，15 级硬刚 \+ 绝招 \+ 2\~3 金创药胜率 \~55%\~65%。

# **附录 B：静态模板（src/data/\*.json）字段 Schema 示例**

```json
// regions.json 结构示例（regions + 单点双向 routes）
{
  "regions": [
    {
      "id": "pingan",
      "name": { "zh": "平安镇", "en": "Ping'an Town" },
      "theme": "wuxia",
      "room_prefix": "",
      "world_coord": { "x": 4, "y": 0 },
      "level_hint": "5-20",
      "rescue_room": "home"
    }
  ],
  "routes": [
    {
      "east_region": "pingan",
      "east_room": "road",
      "west_region": "changan",
      "west_room": "ca_east_gate",
      "travel_shichen": 4,
      "food_cost": 25,
      "jingli_cost": 20,
      "carriage_silver": 8,
      "unlock_flag_west": "boss_defeated",
      "unlock_flag_east": null
    }
  ]
}

// rooms.json 单项示例
{
  "id": "temple",
  "region_id": "pingan",
  "name": { "zh": "城郊破庙", "en": "Ruined Temple" },
  "coord": { "x": -1, "y": 1 },
  "exits": { "north": "west_street" },
  "can_rest": false,
  "rest_cost": null,
  "can_train": false,
  "can_refill": false,
  "env_hints": {
    "zh": ["倾倒的香案", "腐朽的横梁", "昏暗的油灯"],
    "en": ["overturned altar", "rotten roof beam", "dim oil lamp"]
  },
  "ambient_hints": {
    "zh": [],
    "en": []
  }
}

// npcs.json 核心 NPC 单项示例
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

// npcs.json 新城氛围 NPC 单项示例（role: "ambient"）
{
  "id": "ca_storyteller",
  "role": "ambient",
  "name": { "zh": "茶棚说书人", "en": "Teahouse Storyteller" },
  "room_id": "ca_square",
  "allowed_modes": [],
  "effective_level": 0,
  "hp_max": 50,
  "neili_max": 0,
  "weapon_atk": 0,
  "default_jiali": 0,
  "jiali_reserve_neili": 0,
  "merchant_items": [],
  "voice": {
    "zh": "摇扇拍木、抑扬顿挫，专讲关中江湖与终南旧闻（只说书闲聊，不卖货）。",
    "en": "Rhythmic and theatrical; fans himself while spinning tales of Guanzhong Jianghu and Zhongnan legends (chat only, no wares)."
  },
  "respawn_shichen": null
}
```
