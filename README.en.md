# LLMD (Large Language Model Dungeon)

> Canonical source: [README.zh.md](./README.zh.md) (Chinese) · [Player Quick Start (README.md)](./README.md)

**LLMD** is a single-player Wuxia text RPG built on a **BYO-Agent (Bring Your Own AI Agent) + Minimal Deterministic CLI Kernel** architecture. It brings the disciplined martial arts progression and restrained Jianghu atmosphere of classic Chinese MUDs (PKUXKX) into a lightweight local setup, powered by LLMs for natural-language freedom, long-term memory, and seamless bilingual play.

- **Deterministic Kernel (`src/` + `game_play/.llmd/`)**: Acts as the immutable physical law and single source of truth—handling the 9-room town topology, martial arts and combat formulas, daily micro-quests, virtual time, segmented combat, dice checks, and multi-save persistence.
- **AI Agent (`game_play/`)**: Reuses your existing Coding Agent (Codex, Claude Code, Antigravity, WorkBuddy, Cursor, OpenCode, etc.) as the Game Master.

---

## Quick Start

### 1. Requirements
- Node.js (LTS recommended, `>=20.0.0`)
- Any AI Coding Agent client capable of running local CLI commands
- Cross-platform entrypoints: `.\llmd.cmd` on Windows (PowerShell & cmd.exe), `./llmd` on macOS/Linux (run `chmod +x game_play/llmd` if needed)
- **Windows UTF-8 Tip**: PowerShell 7 (`pwsh`) is recommended. If Chinese JSON output or piped `--stdin` appears garbled in legacy Windows PowerShell 5.1, run `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8` beforehand.

### 2. Launching the Game (Workspace Isolation & Sandbox-Friendly Layout)
**Open ONLY the `LLMD/game_play/` subfolder**—never the root `LLMD/` directory. All saves and config live inside `game_play/.llmd/`, staying 100% inside the workspace sandbox with zero out-of-workspace write prompts.

1. Open `LLMD/game_play/` as your workspace in your AI Coding Agent.
2. **Clients supporting `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`**: Send **Start game** (or **开始游戏**). The Agent loads the charter automatically and guides you into the Jianghu.
3. **Fallback prompt**: If your client does not auto-load entry files, start with:
   > Please read `AGENTS.md` first and start the game.

### 3. Smooth Play: Auto-Approve `llmd` in Your Agent Allowlist (Recommended)
To avoid approval popups on every turn, allowlist only the game CLI prefix in your Agent client:
- Windows: `.\llmd.cmd`
- macOS / Linux: `./llmd`
- Never grant unrestricted shell auto-approval.

---

## Switching Languages (Chinese / English)

- Chinese (`zh`) is the default; language preference is stored per save slot (`meta.json`).
- **Start in English**: Converse in English when creating a new save, or ask for an English slot.
- **Switch anytime mid-game**: Tell the GM **Switch to English** or **切回中文** to update the active save and redraw `map.svg` / `ascii_map`.

---

## Configuration (`game_play/.llmd/config.json`)

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `default_language` | `"zh"` / `"en"` | `"zh"` | Default language for newly created save slots. |
| `enable_improvise_check` | `boolean` | `true` | Enables TRPG checks and tactical outsmarting (`check`). |
| `enable_sandbox_effects` | `boolean` | `true` | Allows capped rewards/penalties (`event-effect`); disabling preserves tactical Boss outsmarting. |
| `sandbox_daily_caps.max_silver_gain` | `number` | `20` | Max silver (*taels*) awarded per virtual day via sandbox events. |
| `sandbox_daily_caps.max_silver_loss` | `number` | `20` | Max silver (*taels*) deducted per virtual day via sandbox events. |
| `sandbox_daily_caps.max_hp_change` | `number` | `30` | Max cumulative absolute HP change per virtual day via sandbox events. |
| `sandbox_daily_caps.max_neili_change` | `number` | `30` | Max cumulative absolute Neili change per virtual day via sandbox events. |
| `sandbox_daily_caps.max_affinity_change` | `number` | `15` | Max cumulative absolute affinity shift per NPC per virtual day. |
| `memory_limit_per_entity` | `number` | `6` | Max regular chronicle entries per entity (FIFO eviction). |
| `max_pinned_memories_per_entity` | `number` | `2` | Max pinned (`--pin`) entries per entity exempt from FIFO eviction. |
| `gm_hint_interval` | `number` | `8` | Injects a one-line `gm_hint` every N turns to prevent charter drift. |
| `debug_mode` | `boolean` | `false` | Appends dice rolls/formulas to JSON and enables `--seed <n>` reproducibility. |

### Recommended Presets
- **Open Sandbox Mode (Default)**: `enable_improvise_check: true` + `enable_sandbox_effects: true`.
- **Strict Rules Mode**: `enable_sandbox_effects: false` (keeping `enable_improvise_check: true` preserves Boss outsmarting).

---

## Multi-Save Management & Directory Overview

```
LLMD/
├── README.md / README.en.md          # Bilingual manuals (README.md is canonical)
├── CHANGELOG.md                      # Version history
├── docs/                             # Split GDD, Tech Spec, and Content docs
│   ├── GDD.md
│   ├── TECH_SPEC.md
│   └── CONTENT.md
├── src/                              # Kernel source code & read-only templates (src/data/)
└── game_play/                        # Play workspace (the only folder opened by the Agent)
    ├── AGENTS.md                     # Core GM charter (single source of truth)
    ├── CLAUDE.md / GEMINI.md         # @./AGENTS.md import bridges
    ├── llmd.cmd / llmd               # Cross-platform CLI entrypoints
    ├── image/                        # Dynamic map.svg
    └── .llmd/                        # Self-contained config, saves/, and automatic backups
```

- **Auto-Save**: Every state-changing action saves automatically.
- **Manual Snapshots (SL)**: Ask the GM to snapshot your save via `save copy` before major fights.
- **In-Place Reset & Auto-Backup**: Before executing `save reset` (at the crooked tree by the East Village Well) or `save delete`, the kernel silently backs up the slot to `game_play/.llmd/backups/`.
