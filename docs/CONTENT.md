# LLMD — 世界内容与静态数据清单 (CONTENT)

**版本**：v0.5.1（对应 `src/data/*.json` 只读静态模板）

## 1. 9 房拓扑与能力矩阵
```
                [悦来客栈] (inn)
                     |
[城郊破庙] --- [城西官道] --- [青石广场] --- [回春药铺] --- [镇东古井]
 (temple)       (road)        (square)      (pharmacy)       (well)
                                  |              |
                              [振远武馆] --- [老柳巷] --- [寒舍]
                                (dojo)       (alley)      (home)
```

| ID | 中英文名 | 坐标 | `can_rest` / 费用 | `can_train` | `can_refill` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `home` | 寒舍 / Humble Cottage | (2, 1) | 是 / 0两 | 是 | 否 |
| `alley` | 老柳巷 / Old Willow Alley | (1, 1) | 否 | 否 | 否 |
| `square` | 青石广场 / Bluestone Square | (0, 0) | 是 / 0两 | 否 | 否 |
| `inn` | 悦来客栈 / Yuelai Inn | (0, -1) | 是 / 3两 | 是 | 是 |
| `pharmacy` | 回春药铺 / Huichun Apothecary | (1, 0) | 否 | 否 | 否 |
| `well` | 镇东古井 / East Village Well | (2, 0) | 是 / 0两 | 否 | 是 |
| `dojo` | 振远武馆 / Zhenyuan Martial Hall | (0, 1) | 是 / 0两 | 是 | 否 |
| `road` | 城西官道 / West Post Road | (-1, 0) | 否 | 否 | 否 |
| `temple` | 城郊破庙 / Ruined Temple | (-2, 0) | 否 | 否 | 否 |

## 2. 6 门武功（上限 30 级）
- **基本功**：`basic_force`（基本内功 / Basic *Neigong*）、`basic_sword`（基本剑法 / Basic Swordplay）、`basic_dodge`（基本轻功 / Basic *Qinggong*）
- **特殊武功**：`tuna_force`（基础吐纳诀 / Basic *Tuna* Breathing Art，解锁 `exert recover`）、`qingyun_sword`（青云剑法 / Azure Cloud Swordplay，15 级解锁 `perform qingyun`）、`caoshangfei_dodge`（草上飞 / Skimming the Grass (*Caoshangfei*)）

## 3. 6 名 NPC
- `granny_zhang`（张阿婆 / Granny Zhang，`alley`，禁战，派发针线包任务，好感 ≥10 每日赠干粮）
- `xiaoer`（店小二 / Inn Waiter (*Xiao'er*)，`inn`，禁战，卖干粮，派发打水任务，好感 ≥10 透露破庙弱点）
- `shopkeeper`（药铺掌柜 / Apothecary Keeper，`pharmacy`，禁战，卖金创药，派发送药任务，好感 ≥10 享 8 折）
- `master_lin`（林教头 / Instructor Lin，`dojo`，仅 `spar`，有效 25 级/HP 260，卖精铁长剑，传 3 套特殊武功，每日首次切磋 +25 exp/+35 potential）
- `thug`（泼皮无赖 / Street Ruffian，`road`，`spar`/`kill`，有效 8 级/HP 90，`kill` 败得 +40 exp/+50 potential/+5 两，2 时辰刷新）
- `bandit_boss`（独眼刀客 / One-Eyed Saber Bandit，`temple`，仅 `kill`，有效 22 级/HP 240/内力 120，击败得 +100 exp/+80 potential/+50 两并通关）

## 4. 物品与日常微任务
- **常规物品**：`iron_sword`（10/卖5）、`jinchuang_yao`（5/折4/卖2）、`ration`（2/卖1）、`hemp_rope`（不可售）、`water_flask`（3 口、饱食封顶 21、不可售）
- **任务物件**：`sewing_kit`、`herb_parcel`、`water_bucket`
- **3 个日常微任务（子时一刻重置）**：`find_sewing_kit`（1 次/日）、`deliver_herbs`（3 次/日）、`fetch_water`（3 次/日；须在 `well` 执行 `take water_bucket` 区别于 `use water_flask --refill`，任务激活期间 `well` 的 `context.items`/`look` 会动态露出 `water_bucket` 提示，`--refill` 亦附带 `quest_reminder`）
