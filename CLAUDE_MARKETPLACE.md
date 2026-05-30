# Claude Code Plugin Marketplace 维护手册

本文档说明如何在这个 fork 仓库里使用和维护 Claude Code Plugin Marketplace 层。

---

## 1. 这是什么

本仓库 fork 自 [OpenAI 官方 plugins 仓库](https://github.com/openai/plugins)，原始内容是 Codex/ChatGPT 的插件集合。

在此基础上，我们叠加了一个 **Claude Code Plugin Marketplace 层**：
- 新增了 `.claude-plugin/marketplace.json`（插件索引）
- 为符合条件的插件新增了 `.claude-plugin/plugin.json`（Claude Code 清单）
- **原有 Codex 文件（`.codex-plugin/`、`skills/`、`agents/` 等）完全不动**

两套格式并存，互不干扰。

### 第一阶段：已上架的 20 个插件（Bucket A）

这些插件不依赖 ChatGPT 内部 connector，可直接在 Claude Code 中使用：

| 插件 | 分类 |
|---|---|
| `build-ios-apps` | Coding |
| `build-macos-apps` | Coding |
| `build-web-apps` | Coding |
| `circleci` | Coding |
| `cloudflare` | Coding |
| `coderabbit` | Coding |
| `codex-security` | Coding |
| `expo` | Coding |
| `game-studio` | Coding |
| `hyperframes` | Coding |
| `life-science-research` | Research |
| `plugin-eval` | Coding |
| `remotion` | Coding |
| `render` | Coding |
| `sentry` | Coding |
| `superpowers` | Coding |
| `temporal` | Coding |
| `test-android-apps` | Coding |
| `twilio-developer-kit` | Coding |
| `zotero` | Research |

---

## 2. 在 Claude Code 里安装使用

**第一步：添加本地 marketplace**

```bash
# 在 Claude Code 里执行
/plugin marketplace add /path/to/this/repo
```

**第二步：安装插件**

```bash
# 安装单个插件
/plugin install build-ios-apps@openai-plugins

# 列出 marketplace 中所有可用插件
/plugin search @openai-plugins
```

**第三步：使用**

插件安装后，其 `skills/`、`agents/`、`commands/` 会自动加载到当前项目的 Claude Code 环境中。

> **提示**：`build-ios-apps` 和 `cloudflare` 插件自带 MCP server 配置（`.mcp.json`），安装后 Claude Code 会自动发现并注册对应工具。

---

## 3. 重新生成 Claude 清单

Claude Code 清单（`.claude-plugin/plugin.json`）是从 Codex manifest（`.codex-plugin/plugin.json`）**派生**出来的。如果 Codex 原始文件有变化（版本升级、描述修改等），需要重新生成：

```bash
node scripts/convert_to_claude_marketplace.mjs
```

脚本是**幂等的**：内容不变的文件会显示 `[unchanged]`，不会重写；只有实际变化的文件才会被覆盖。

重新生成后用 `git diff` 查看变化：

```bash
git diff .claude-plugin/ plugins/**/.claude-plugin/
```

---

## 4. 与 OpenAI 上游保持同步

本仓库 fork 自 `https://github.com/openai/plugins`。当上游更新时，按以下步骤同步：

### 4.1 初次设置上游 remote（只需做一次）

```bash
git remote add upstream https://github.com/openai/plugins
git remote -v  # 确认 upstream 已添加
```

### 4.2 日常同步流程

```bash
# 1. 拉取上游最新代码
git fetch upstream

# 2. 合并到本地分支
git merge upstream/main
# 或者，如果你希望保持线性历史：
# git rebase upstream/main
```

**为什么几乎不会有冲突？**

Claude Code 层新增的文件（`.claude-plugin/` 目录）在 OpenAI 上游仓库里**根本不存在**，所以合并时这些文件不会有任何冲突。唯一可能产生冲突的情况是：上游修改了某个文件而你也修改了同一文件——但我们的策略是**只新增、不修改**，所以实际上是完全无冲突的。

### 4.3 合并后刷新 Claude 清单

上游可能升级了某个插件的版本号、改了描述等。合并后立刻重跑一次转换脚本，让 Claude 清单与最新的 Codex manifest 保持一致：

```bash
node scripts/convert_to_claude_marketplace.mjs
```

### 4.4 上游新增插件的处理

如果上游新增了插件，需要判断它属于哪个 Bucket：

```bash
# 检查新插件是否有 .app.json（如果有，属于 Bucket B/C，暂不迁移）
ls plugins/<new-plugin>/.app.json 2>/dev/null && echo "有 connector 依赖（Bucket B/C）" || echo "无依赖（Bucket A 候选）"
```

如果新插件**没有 `.app.json`**，说明它可以直接迁移：

1. 将插件名加入 `scripts/convert_to_claude_marketplace.mjs` 的 `BUCKET_A` 数组
2. 重新运行脚本

> 脚本会**主动报错**提示：如果 `BUCKET_A` 数组里有插件名但对应目录不存在，或者发现了 `.app.json`，脚本会立即终止并给出明确错误信息——不会静默忽略。

---

## 5. 扩展到 Bucket C（第二阶段，待做）

有 25 个插件（Bucket C）拥有有价值的 skills/agents 内容，但运行时依赖 ChatGPT connector。将它们迁移到 Claude Code 需要：

1. 找到对应服务的官方或社区 MCP server
2. 在插件目录下新增 `.mcp.json` 指向该 MCP server
3. 将插件名加入转换脚本的 `BUCKET_A`（或新建 `BUCKET_C` 分组），重跑脚本

已知有官方 MCP 的高价值候选：`figma`、`notion`、`linear`、`github`、`stripe`、`slack`、`netlify`、`vercel`、`supabase`、`sentry`（sentry 已在 Bucket A）

---

## 6. 插件分桶完整列表

### 🟢 Bucket A — 已迁移（20 个，无 connector 依赖）

```
build-ios-apps  build-macos-apps  build-web-apps  circleci
cloudflare      coderabbit        codex-security  expo
game-studio     hyperframes       life-science-research  plugin-eval
remotion        render            sentry          superpowers
temporal        test-android-apps twilio-developer-kit   zotero
```

### 🟡 Bucket C — 内容可迁，需配 MCP（25 个）

```
atlassian-rovo  box           canva       figma          github
gmail           google-calendar           google-drive   heygen
hubspot         hugging-face  linear      neon-postgres  netlify
notion          openai-developers         outlook-calendar
outlook-email   sharepoint    slack       stripe         supabase
teams           vercel        zoom
```

### 🔴 Bucket B — 纯 connector 壳，无内容可迁（77 个）

```
alpaca       amplitude      asana           attio          binance
biorender    brand24        brex            carta-crm      cb-insights
channel99    circleback     clickup         cloudinary     cogedim
common-room  conductor      coupler-io      coveo          cube
daloopa      demandbase     docket          domotz-preview dovetail
dow-jones-factiva           egnyte          finn           fireflies
fyxer        govtribe       granola         happenstance   help-scout
highlevel    hostinger      jam             keybid-puls    marcopolo
mem          monday-com     moody-s         morningstar    motherduck
mt-newswires myregistry-com network-solutions               omni-analytics
otter-ai     particl-market-research        pipedrive      pitchbook
policynote   pylon          quartr          quicknode      ranked-ai
razorpay     read-ai        readwise        responsive     scite
semrush      sendgrid       setu-bharat-connect-billpay    signnow
skywatch     statsig        streak          taxdown        teamwork-com
third-bridge tinman-ai      united-rentals  vantage        waldo
weatherpromise              windsor-ai      yepcode
```

Bucket B 的插件在仓库中保持原状（Codex 侧仍可用），但**不进入 Claude Code marketplace 索引**。
