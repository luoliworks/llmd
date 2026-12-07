# LLMD Root Workspace Routing

This repository contains both the **LLMD game engine** (`src/`, `docs/`, `test/`) and the **play workspace** (`game_play/`). Because some clients (such as OpenCode) anchor the working directory at the `.git` root even when opening `game_play/`, follow this mode routing rule:

## Language Rule (语言规则)
- **Development Mode (开发模式)**: Always reply in the exact language of the user's message — natural Chinese for Chinese messages, English for English messages (keep only code identifiers, CLI commands, and file paths verbatim; never mix Chinese and English prose).
- **Play Mode (游玩模式)**: Strictly follow `game_play/AGENTS.md` and the save's top-level JSON `"lang"` field (or the user's language before a save is loaded); never leak raw English engine `detail`/`reason` strings into Chinese narration.

## 1. Play Mode (游玩模式)
When the user says **`开始游戏`**, **`开始新游戏`**, **`继续游戏`**, **`start game`**, **`start new game`**, **`continue game`**, or asks to play LLMD:

1. **Read & Obey the GM Charter**: Immediately read `game_play/AGENTS.md` and follow every rule in it strictly. If a long session undergoes context compaction (`/compact`), re-read `game_play/AGENTS.md` before continuing.
2. **Play Inside `game_play/`**:
   - Windows: run `.\game_play\llmd.cmd ...` (or `cd game_play` and run `.\llmd.cmd ...`).
   - macOS / Linux: run `./game_play/llmd ...` (or `cd game_play` and run `./llmd ...`).
3. **First Command**: Always start by running `.\game_play\llmd.cmd save list` (or `./game_play/llmd save list`).
4. **Anti-Spoiler & Anti-Tampering Red Line**: While in Play Mode, **NEVER** read, inspect, or modify `src/`, `docs/`, `GDD/`, `test/`, `game_play/.llmd/`, `llmd.cmd`, or `llmd`. Treat `ok: false` as a normal in-game rule rejection, never a bug to debug.

## 2. Development Mode (开发模式)
For all other requests (coding, debugging, testing, documentation), act normally as a software engineering assistant on this repository.

- **Documentation Source-of-Truth (`GDD/` vs `docs/`)**:
  - `GDD/` is the single authoritative design source (start from `GDD/README.md` and read the main GDD or `GDD/Formulas_and_Schema.md` on demand). Routine design or rule updates only edit `GDD/`.
  - `docs/` (`GDD.md`, `TECH_SPEC.md`, `CONTENT.md`) is a low-token quick-reference summary; do **not** update `docs/` on routine tweaks—sync it only on major version releases (e.g. `v0.6.4`) or when explicitly requested.
