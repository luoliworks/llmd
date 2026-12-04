# LLMD — 世界内容与静态数据清单 (CONTENT)

**版本**：v0.6.3（对应 `src/data/*.json` 7 份只读静态模板）

## 1. 五大区域（57 房）与城际路线

| 区域 ID | 中英文名 | 主题 | 建议等级 | 房间数 / 网格 | 战败安全点 (`rescue_room`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `pingan` | 平安镇 / Ping'an Town | `wuxia` | 5–20 | 10 房（`5×3`） | `home`（寒舍） |
| `changan` | 长安 / Chang'an | `wuxia` | 18–30 | 12 房（`5×5`） | `ca_pharmacy`（济世堂） |
| `tianyuan` | 天元城 / Tianyuan City | `crossroads` | 25–35 | 12 房（`5×5`） | `ty_teahouse`（听雨茶楼） |
| `kings_city` | 君王城 / King's City | `western_fantasy` | 35–50 | 12 房（`5×5`骨架） | `kc_cathedral`（圣堂） |
| `scarborough` | 斯卡布罗 / Scarborough | `western_fantasy` | 45–60 | 11 房（`5×5`骨架） | `scar_inn`（旅店） |

### 城际双向路线（`regions.json`）
| 东侧枢纽 | 西侧枢纽 | 耗时 | 饱食 / 精力 | 马车银两 | 西行解锁条件 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `pingan` (`road`) | `changan` (`ca_east_gate`) | 4 时辰 | 25 / 20 | 8 两 | `boss_defeated` |
| `changan` (`ca_west_gate`) | `tianyuan` (`ty_east_gate`) | 6 时辰 | 35 / 30 | 15 两 | 无 |
| `tianyuan` (`ty_west_gate`) | `kings_city` (`kc_east_gate`) | 8 时辰 | 45 / 35 | 22 两 | 无 |
| `kings_city` (`kc_west_gate`) | `scarborough` (`scar_east_gate`) | 6 时辰 | 35 / 30 | 18 两 | 无 |

### 平安镇 10 房拓扑（新手章）
```
                             [悦来客栈] (inn)
                                  |
[城西官道] --- [西街巷口] --- [青石广场] --- [回春药铺] --- [镇东古井]
 (road)       (west_street)   (square)      (pharmacy)       (well)
                   |              |              |
              [城郊破庙]     [振远武馆] --- [老柳巷] --- [寒舍]
               (temple)       (dojo)        (alley)      (home)
```

## 2. 14 门武功与魔法（`skills.json`，上限 60 级）

| ID | 中英文名 | 体系 | 槽位 | 主属性 | 上限 | 特殊机制 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `basic_force` | 基本内功 / Basic *Neigong* | `wuxia` | `force` | `con` | 60 | 制约特殊内功/斗气上限 |
| `basic_sword` | 基本剑法 / Basic Swordplay | `wuxia` | `sword` | `str` | 60 | 制约特殊剑法上限 |
| `basic_dodge` | 基本轻功 / Basic *Qinggong* | `wuxia` | `dodge` | `dex` | 60 | 制约特殊轻功上限 |
| `basic_magic` | 基础冥想术 / Basic Arcana | `western` | `magic` | `int` | 60 | 法杖施法根基，制约特殊魔法 |
| `tuna_force` | 基础吐纳诀 / Basic *Tuna* | `wuxia` | `force` | `con` | 30 | 打坐 `+8+con/10`；`exert recover`(15蓝/+35HP) |
| `qingyun_sword` | 青云剑法 / Azure Cloud | `wuxia` | `sword` | `str` | 30 | 15 级解锁 `qingyun`(25蓝, 1.8x, 1 busy) |
| `caoshangfei_dodge` | 草上飞 / *Caoshangfei* | `wuxia` | `dodge` | `dex` | 30 | 闪避、逃跑、身法检定加值 |
| `zhongnan_force` | 终南玄功 / Zhongnan *Neigong* | `wuxia` | `force` | `con` | 60 | 打坐 `+12+con/8`；`exert recover`(20蓝/+60HP) |
| `zhongnan_sword` | 全真七星剑 / Seven-Star | `wuxia` | `sword` | `str` | 60 | 20 级解锁 `seven_stars`(35蓝, 2.0x, 1 busy) |
| `yanyun_dodge` | 雁行步 / Wild Goose Step | `wuxia` | `dodge` | `dex` | 60 | 中阶轻功身法 |
| `knight_aura` | 骑士斗气 / Knight's Aura | `western` | `force` | `con` | 60 | 打坐 `+14+con/8`；`exert recover`(22蓝/+70HP)；可混搭 |
| `spark_bolt` | 星火术 / Spark Bolt | `western` | `magic` | `int` | 60 | 需法杖，15 级解锁 `arcane_flare`(30蓝, 2.1x, 1 busy) |
| `crusader_blade` | 十字斩剑术 / Cross-Slash | `western` | `sword` | `str` | 60 | 18 级解锁 `cross_slash`(32蓝, 1.95x, 1 busy) |
| `windstep_dodge` | 疾风步 / Zephyr Step | `western` | `dodge` | `dex` | 60 | 西方中阶迅捷身法 |

## 3. 42 名 NPC（20 功能 NPC + 22 环境路人 `ambient`）
- **平安镇（6 功能）**：`granny_zhang`（张阿婆，`alley`，针线包任务/好感赠粮）、`xiaoer`（店小二，`inn`，卖干粮/打水/好感透露破庙弱点）、`shopkeeper`（药铺掌柜，`pharmacy`，卖金创药/送药/好感 8 折）、`master_lin`（林教头，`dojo`，`spar`/卖铁剑/传平安三绝）、`thug`（泼皮无赖，`road`，`spar`/`kill`）、`bandit_boss`（独眼刀客，`temple`，`kill`，击败解锁西行长安与 `demo_cleared`）。
- **长安（7 功能 + 5 `ambient`）**：`ca_master_qiu`（丘道长，`ca_sword_hall`，`spar`，传终南三绝）、`ca_escort_chief`（赵总镖头，`ca_escort`，`spar`/寻镖牌任务）、`ca_innkeeper`（醉仙楼掌柜，`ca_inn`，卖胡饼/汲泉任务）、`ca_apothecary`（济世堂大夫，`ca_pharmacy`，卖玉露丸/送药匣任务）、`ca_blacksmith`（长安铁匠，`ca_smithy`，卖百炼钢剑）、`ca_desert_raider`（沙盗斥候，`ca_west_gate`，`spar`/`kill`）、`ca_outlaw_boss`（铁面判官，`ca_back_alley`，`kill`，章节 Boss）。
- **天元城（7 功能 + 6 `ambient`）**：`ty_tea_host`（听雨掌柜，`ty_teahouse`，卖西域香茶/取水任务）、`ty_guild_elder`（沈青崖，`ty_guildhall`，`spar`/寻印信任务）、`ty_archmage_lin`（星火导师艾琳，`ty_arcane_hall`，`spar`，传 `basic_magic` 与 `spark_bolt`）、`ty_merc_captain`（佣兵教官罗兰，`ty_west_street`，`spar`，卖星火法杖与骑士大剑，传 `knight_aura`/`crusader_blade`/`windstep_dodge`）、`ty_alchemist`（炼金师巴尔，`ty_alchemy`，卖星辉秘药/送药瓶任务）、`ty_tavern_keeper`（黑麦老板娘，`ty_tavern`，禁战）、`ty_sand_warlord`（大漠魔剑客卡里姆，`ty_west_gate`，`kill`，章节 Boss）。
- **君王城（5 `ambient`） & 斯卡布罗（6 `ambient`）**：已落位城市骨架与环境路人，功能 NPC 留待 `v0.8+` 填充。

## 4. 21 件物品与 9 个日常微任务
- **武器（4）**：`iron_sword`（12 ATK / 10 两）、`oak_staff`（18 ATK，法杖 / 40 两）、`steel_sword`（22 ATK / 45 两）、`knight_greatsword`（28 ATK / 80 两）。
- **消耗品与常驻工具（8）**：`jinchuang_yao`（+60 HP，战中可用）、`yulu_wan`（+120 HP，战中可用）、`arcane_elixir`（+160 HP，战中可用）、`ration`（+40 food / +20 jingli）、`hubing`（+65 food / +35 jingli）、`spiced_tea`（+45 food / +55 jingli）、`hemp_rope`（不可售）、`water_flask`（3 口，饱食封顶 21，不可售）。
- **任务物件（9）**：`sewing_kit`、`herb_parcel`、`water_bucket`、`escort_token`、`ca_herb_box`、`spring_bucket`、`guild_seal`、`alchemy_vial`、`fountain_jar`。
- **9 个日常微任务（子时一刻重置）**：
  - 平安镇：`find_sewing_kit`（1 次/日）、`deliver_herbs`（3 次/日）、`fetch_water`（3 次/日，`well` `take water_bucket`）。
  - 长安：`ca_find_token`（2 次/日）、`ca_deliver_medicine`（3 次/日）、`ca_draw_spring`（3 次/日，`ca_well` `take spring_bucket`）。
  - 天元城：`ty_lost_seal`（2 次/日）、`ty_deliver_vial`（3 次/日）、`ty_brew_tea`（3 次/日，`ty_fountain` `take fountain_jar`）。
