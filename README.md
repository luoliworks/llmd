# LLMD (Large Language Model Dungeon)

> 📖 **Full Manuals / 完整文档**: [English Manual (README.en.md)](./README.en.md) · [中文完整手册 (README.zh.md)](./README.zh.md)

**LLMD** is a single-player Wuxia text RPG powered by **your own AI Coding Agent** (OpenCode, Claude Code, Codex, Antigravity, Cursor, etc.) as the Game Master, backed by a deterministic local CLI kernel for authentic martial arts progression, dice checks, and multi-save persistence—zero LLM API keys required.

**LLMD** 是一款 **自带 AI Agent（BYO-Agent）** 的单机武侠文字 RPG。无需配置 LLM API Key——直接用你手头的 **OpenCode、Claude Code、Codex、Antigravity、Cursor** 等 AI Coding Agent 作为 Game Master（说书人），搭配本地确定性游戏内核，体验经典文字 MUD《北大侠客行》式的武学成长与高自由度江湖沙盒。

---

## ⚡ Play in 60 Seconds / 三步快速开玩

### Step 1: Prerequisites / 准备环境
- Install **Node.js** (LTS recommended, `>= 20.0.0`). / 安装 **Node.js**（推荐 LTS，需 `>= 20.0.0`）。
- On macOS / Linux, make the CLI script executable on first setup: / macOS / Linux 用户首次运行请赋予脚本执行权限：
  ```bash
  chmod +x game_play/llmd
  ```

### Step 2: Open ONLY `game_play/` / 只打开 `game_play/` 目录
Open **ONLY** the `LLMD/game_play/` subfolder as your workspace in your AI Coding Agent (⚠️ **never** open the root `LLMD/` folder—this keeps gameplay spoiler-free and 100% sandbox-safe).

在你的 AI Coding Agent 中，**只将工作区打开到 `LLMD/game_play/` 子目录**（⚠️ **切勿**打开整个 `LLMD/` 根目录，这样既能彻底防剧透，又能确保所有存档读写都在工作区内，不触发沙箱越界拦截）。

### Step 3: Start Playing / 发送开局口令
- **Auto-load clients** (OpenCode, Claude Code, Codex, Gemini, etc.): Simply send **`Start game`** or **`开始游戏`**.  
  **支持自动加载的客户端**：直接发送 **`Start game`** 或 **`开始游戏`**。
- **Fallback prompt** (if your client does not auto-load `game_master.md`):  
  **手动兜底口令**（若客户端未自动进入 GM 状态）：
  > Please read `game_master.md` first and start the game.  
  > 请先阅读 `game_master.md` 并开始游戏

> 💡 **Smooth Play Tip / 免弹窗沉浸推荐**: Add only this single command prefix to your Agent's **auto-approve allowlist** (never grant unrestricted shell access): / 在 Agent 设置中仅将以下单条命令前缀加入**自动批准白名单**（不要放行通用 Shell）：  
> - Windows: `.\llmd.cmd`  
> - macOS / Linux: `./llmd`

---

## 🥋 How to Play (Natural Language!) / 玩家自然语言上手指南

No need to memorize CLI commands—just talk to the GM naturally in English or Chinese!  
不需要背任何指令——直接用自然语言跟 GM 对话即可：

| What You Want to Do / 你想做什么 | Just Tell the GM (English / 中文) |
| :--- | :--- |
| **Create Character** (起名与配点) | *"Name me Shen Lang, default balanced attributes."*<br>「我叫沈浪，臂力22、悟性18、根骨24、身法16」（或直接「默认/随机」） |
| **Explore & Map** (走动与舆图) | *"Go west." / "Look around." / "Show me the map."*<br>「往西走看看」「看看四周」「打开江湖舆图」 |
| **Learn & Equip** (拜师与装备) | *"Ask Instructor Lin to teach me." / "Buy and equip an iron sword."*<br>「向林教头请教武功」「买把精铁长剑并装备」「激发基础吐纳诀，加力设为3」 |
| **Cultivate & Rest** (闭关与歇息) | *"Meditate for 2 shichen." / "Practice Azure Cloud Swordplay." / "Rest at the inn."*<br>「在寒舍打坐两个时辰」「练习青云剑法」「去客栈花三两睡一觉」 |
| **Errands & Affinity** (跑腿与交情) | *"Ask Granny Zhang if she needs help." / "Draw water at the well."*<br>「问问张阿婆/店小二/药铺掌柜有什么活儿」「去镇东古井打水」 |
| **Combat & Outsmarting** (战斗与智取) | *"Spar with Instructor Lin." / "Use Parting Clouds." / "Look for a way to ambush the bandit."*<br>「和林教头切磋」「去官道收拾泼皮无赖」「用绝招云开雾散」「观察破庙里的油灯和横梁，想办法偷袭独眼刀客」 |
| **Saves & Reset** (快照与重开) | *"Make a snapshot save before the fight." / "Reset my save at the crooked tree."*<br>「帮我备份一个叫战前存档的快照」「在古井歪脖子树下挂剑归隐重开」 |
| **Switch Language** (中英切换) | **`Switch to English`** / **`切回中文`** *(stored independently per save slot / 按存档独立保存)* |

---

## 🗺️ Town Overview / 初入小镇

Your journey begins in a compact 9-location Jianghu town / 故事从一座 9 处地点的小镇展开：
- **Humble Cottage (`寒舍`)**: Your starting refuge and defeat-rescue spot; safe for *Biguan* meditation and free naps. / 出生点与重伤获救归处，可安全闭关打坐、免费小憩。
- **Zhenyuan Martial Hall (`振远武馆`)**: Meet **Instructor Lin (`林教头`)** to learn 3 special martial arts for free, spar daily for guidance, and buy a **Refined Iron Sword**. / 找林教头免费拜师学 3 套特殊武功、每日切磋得指点、买精铁长剑。
- **Yuelai Inn (`悦来客栈`)**: Pay 3 *taels* for a full restore, buy **Travel Rations**, refill your flask, or take the well-water errand. / 花 3 两银子全状态回满、买干粮、灌水、接打水微任务。
- **Huichun Apothecary (`回春药铺`)**: Buy **Jinchuang Healing Powder** (20% off at affinity ≥10) or take herb-delivery errands. / 买金创药（好感 ≥10 享 8 折）、接送药微任务。
- **Old Willow Alley (`老柳巷`) & East Village Well (`镇东古井`)**: Visit **Granny Zhang (`张阿婆`)**; refill your flask for free at the well, or reset your journey at the **crooked tree (`歪脖子树`)**. / 街坊张阿婆所在；古井可免费灌水，井旁歪脖子树可“挂剑归隐”重开。
- **West Post Road (`城西官道`) & Ruined Temple (`城郊破庙`)**: Train against the **Street Ruffian (`泼皮无赖`)** on the road, then challenge—or outsmart—the **One-Eyed Saber Bandit (`独眼刀客`)** in the temple! / 官道有泼皮无赖练手刷银两；破庙盘踞着关底强敌独眼刀客，硬刚或智取皆可。

---

## 🛠️ Windows PowerShell 5.1 UTF-8 Tip / 中文乱码提示

If you see garbled Chinese characters in legacy Windows PowerShell 5.1, use **PowerShell 7 (`pwsh`)** or run these two lines first:  
若在 Windows 11 自带的旧版 PowerShell 5.1 中遇到中文输出或管道传参乱码，建议改用 **PowerShell 7 (`pwsh`)**，或在运行前先执行：
```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
```

---

## 📚 Further Reading / 进阶文档

- Full Manuals (Config, CLI Allowlist, Multi-Save Details) / 详细配置与完整说明：[English Manual (README.en.md)](./README.en.md) · [中文完整手册 (README.zh.md)](./README.zh.md)
- Release History / 版本记录：[CHANGELOG.md](./CHANGELOG.md)
- Design & Protocol Specs / 设计与协议规范：[GDD.md](./docs/GDD.md) · [TECH_SPEC.md](./docs/TECH_SPEC.md) · [CONTENT.md](./docs/CONTENT.md)
