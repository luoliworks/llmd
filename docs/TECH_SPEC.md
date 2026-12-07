# LLMD — 技术规格与通信协议 (TECH_SPEC)

**版本**：v0.7.5

## 1. 跨平台入口与工作区隔离
- **Windows**：`game_play/llmd.cmd`（`@chcp 65001 >nul` + `@node "%~dp0..\src\index.js" %*`），统一以 `.\llmd.cmd` 调用。
- **macOS / Linux**：`game_play/llmd`（LF 换行，`exec node "$(dirname "$0")/../src/index.js" "$@"`），统一以 `./llmd` 调用。
- **UTF-8 安全通道**：含自由文本命令支持 `--stdin`，Windows 配合 PowerShell 单引号 here-string，macOS/Linux 配合 Bash heredoc。
- **自包含目录与宪章预算**：所有运行时状态收敛于 `game_play/.llmd/`（`config.json`、`active.json`、`saves/`、`backups/`）；动态舆图输出于 `game_play/image/map.svg` 与 `game_play/image/world_map.svg`；`game_play/AGENTS.md`（由 `CLAUDE.md` / `GEMINI.md` 通过 `@./AGENTS.md` 导入桥接）控制在 `8KB / 8192 字节` 以内（覆盖 26 指令与 5 份指南）。

## 2. 存档模块化 Schema（`game_play/.llmd/`）
- `active.json`：`{"active_slot": "<slot_id>|null"}`。
- `saves/{slot}/meta.json`：`schema_version`（`"0.7.5"`）、`slot_id`、`player_name`、`lang`（`"zh"|"en"`）、`time_format`（`"auto"|"shichen"|"clock"`）、`region_id`、`room_id`、`virtual_time`、`exp`、`created_at`、`updated_at`。
- `saves/{slot}/player.json`：`name`、`room_id`、`attrs`、`stats`、`alignment`（`[-100, +100]`）、`exp`、`potential`、`silver`、`skills`、`enabled`（`force`/`sword`/`dodge`/`magic`）、`jiali`、`equipped_weapon`、`inventory`（含 `spirit_scroll`）、`explored_rooms`、`explored_regions`、`turn_count`。
- `saves/{slot}/world.json`：`time`（含单调游标 `total_ke`）、`npcs`（含 `membership`/`obedience`/`personal_bond`/`template_id`/`custom_name`/`origin_room_id`/`origin_region_id`/`daily_player_gift_done`/`daily_capture_locked`）、`party`（`combat_ally_id`, `stance`）、`scroll`（`daily_spar_reward_done`, `daily_alignment_templates`, `clone_seq`）、`active_scroll`、`active_combat`、`quests`、`flags`、`talk_affinity_daily`、`sandbox_daily_usage`。
- `saves/{slot}/memories.json`：按 `player`、`npc:<id>`、`room:<id>` 分组，条目 `{total_ke, time, text, pinned}`；系统自动置顶满额时采用 `onPinFull: "demote_oldest"` 降级最早置顶项而不抛 `PIN_LIMIT_EXCEEDED`。
- **槽位校验、原子写入与版本门禁**：合法 ID 为 `^[a-zA-Z0-9_-]{1,32}$`；含 `/`, `\`, `..` 立即拒绝 `INVALID_ARGS`；所有写盘采用临时文件 + 原子重命名。`loadSave()` 严格校验 `meta.schema_version === "0.7.5"`，旧版本存档返回 `SAVE_VERSION_INCOMPATIBLE`（`save list` 通过只读 `readSaveMeta()` 正常列出旧档）；`save reset` / `save delete` 前自动静默备份至 `backups/`。

## 3. 26 个顶层 CLI 子命令
- **存档与语言 (3)**：`save <list|new|load|copy|delete|reset>`、`lang <zh|en>`、`timefmt <shichen|clock|auto>`
- **感知与移动 (6)**：`look [id]`、`go <north|south|east|west>`、`world`、`travel <region_id> [--carriage]`、`status`、`bag`
- **养成与配置 (5)**：`train <meditate|practice>`、`enable <slot> <skill|none>`、`jiali <n>`、`rest`、`exert recover`
- **交互与战斗 (8)**：`use <item> [--refill]`、`take <item>`、`trade <list|buy|sell>`、`talk <npc> [quest [id]] [--affinity <-3..+3>]`、`gift <npc> <item>`、`party <list|recruit|dismiss|swap|set-combat|stance>`、`scroll <open|close|focus|capture|spar|release>`、`fight <npc> [--action attack|perform|exert|flee|capture|summon]`
- **沙盒与辅助 (4)**：`check`、`event-effect`、`memory add`、`guide <combat|companion|memory|sandbox|scroll>`
- **状态锁优先级与作用域**：`active_combat` > `active_scroll`；`in_scroll` 下禁止 `go`/`travel`/`trade`/`take`/`rest`/`train`/`exert`/战术 `check`/`scroll open`/`scroll capture`/`party recruit`（返回 `IN_SCROLL`），外界禁止 `scroll close/focus/spar/release`（返回 `NOT_IN_SCROLL`）；战斗白名单同步放行 `party stance` 与 `party list`。

## 4. 统一 JSON 信封（紧凑单行 UTF-8）
```json
{
  "ok": true,
  "active_slot": "xiaoyao",
  "lang": "zh",
  "hud": { "player_name": "...", "region_name": "...", "room_name": "...", "time": "...", "hp": "100/100", "neili": "30/30", "jingli": "80/80", "food": 80, "silver": 30, "alignment": 0, "alignment_label": "中立", "party_count": 0, "scroll_prison": "0/1", "scroll_guest": 0 },
  "data": null,
  "events": [],
  "context": { "region_id": "pingan", "region_theme": "wuxia", "room_id": "home", "exits": ["west"], "travel_routes": [], "npcs": [], "party": [], "items": [], "ambient_hints": [], "active_combat": null, "scroll_scene": null, "memories": [], "image_ref": "./image/map.svg", "ascii_map": "..." },
  "gm_hint": null,
  "error": null,
  "debug": null
}
```
无激活存档时 `hud` 与 `context` 为 `null`，`lang` 回退为 `config.default_language`。`world` 命令在 `data.regions` 中仅返回已发现及相邻迷雾区域，并在 `data.world_ascii_map` / `data.world_image_ref` 提供防剧透世界概览。`in_scroll` 模式下挂载 `context.scroll_scene`（`spotlight` <= 4、`other_roster`、`scene_hook`），`bag`/`jiali`/`enable`/`train`/`use`/`rest` 等纯数值指令采用 `projection: "minimal"` 省略在场 NPC、队友与画卷 `voice`/记忆。

- **打水/取泉类任务与上下文提示（`fetch_action`：`fetch_water` / `ca_draw_spring` / `ty_brew_tea`）**：
  - `talk <npc> quest` 接取时，`data.quest` 与 `quest_accepted` 事件均附带 `name`、`item_id`、`desc` 及 `action_hint: "take <item_id>"`。
  - `status` 返回的 `data.active_quests[]` 补充 `action_room`、`item_id`、`desc`。
  - 当对应 `fetch_action` 任务激活、玩家位于 `action_room` 且背包尚无该任务物件时，`context.items` 与 `look` 的 `data.items` 动态露出该物件并支持 `look <item_id>`；执行 `take <item_id>` 后不再露出。
  - 在水源房间携带未完成的 `fetch_action` 时若执行 `use water_flask --refill`，灌水照常成功，同时在 `data.quest_reminder` 中提醒仍需执行 `take <item_id>`。

## 5. 软错误码与事件枚举
- **41 种软错误码（退出码一律为 `0`）**：`NO_ACTIVE_SAVE`、`SAVE_NOT_FOUND`、`SAVE_ALREADY_EXISTS`、`INVALID_ARGS`、`INVALID_LANG`、`INVALID_ATTRS`、`IN_COMBAT`、`NOT_IN_COMBAT`、`NON_COMBAT_NPC`、`COMBAT_MODE_FORBIDDEN`、`NO_EXIT`、`ENTITY_NOT_FOUND`、`ACTION_FORBIDDEN_IN_ROOM`、`SKILL_REQUIREMENT_UNMET`、`INSUFFICIENT_RESOURCE`、`ITEM_UNDROPPABLE`、`TARGET_ALREADY_ALERTED`、`FEATURE_DISABLED`、`SANDBOX_CAP_EXCEEDED`、`RESERVED_FLAG_FORBIDDEN`、`QUEST_LIMIT_REACHED`、`QUEST_NOT_ACTIVE`、`PIN_LIMIT_EXCEEDED`、`AFFINITY_TOO_LOW`、`REGION_LOCKED`、`NO_TRAVEL_ROUTE`、`ALREADY_IN_REGION`、`INVALID_TIME_FORMAT`、`SAVE_VERSION_INCOMPATIBLE`、`IN_SCROLL`、`NOT_IN_SCROLL`、`PARTY_FULL`、`SCROLL_PRISON_FULL`、`ALIGNMENT_INCOMPATIBLE`、`NPC_NON_RECRUITABLE`、`NPC_NON_CAPTURABLE`、`TARGET_NOT_WEAKENED`、`TARGET_TOO_STRONG`、`DAILY_GIFT_DONE`、`PRISONER_NOT_REFORMED`、`ALLY_ALREADY_RETREATED`。
- **46 种事件类型**：`train_complete`、`train_interrupt`、`qi_deviation`、`combat_segment`、`combat_flee`、`combat_spar_end`、`combat_heal_counter`、`combat_boss_skill`、`ambush_triggered`、`ambush_spotted`、`npc_beg_mercy`、`player_defeated_rescued`、`demo_cleared`、`check_result`、`debuff_applied`、`debuff_expired`、`quest_accepted`、`quest_completed`、`affinity_perk`、`affinity_changed`、`save_reset_complete`、`region_traveled`、`region_discovered`、`region_unlocked`、`travel_exhausted`、`timefmt_changed`、`boss_defeated`、`gift_given`、`party_recruited`、`party_dismissed`、`party_swapped`、`companion_action`、`companion_retreat`、`companion_furious_leave`、`scroll_opened`、`scroll_closed`、`spotlight_shifted`、`capture_window_opened`、`capture_success`、`capture_failed`、`betrayal_triggered`、`prisoner_disobey`、`prisoner_backlash`、`scroll_ally_recalled`、`scroll_spar_complete`、`prisoner_released`。
