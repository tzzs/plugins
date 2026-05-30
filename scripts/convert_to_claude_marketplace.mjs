#!/usr/bin/env node
/**
 * convert_to_claude_marketplace.mjs
 *
 * 将 Bucket A 的 20 个 Codex 插件转换为 Claude Code Plugin Marketplace 格式。
 * 只新增文件，不修改任何现有 Codex 文件（.codex-plugin/、skills/、agents/ 等）。
 *
 * 用法：node scripts/convert_to_claude_marketplace.mjs
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// ─── 常量 ────────────────────────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const PLUGINS_DIR = join(REPO_ROOT, 'plugins');
const MARKETPLACE_FILE = join(REPO_ROOT, '.claude-plugin', 'marketplace.json');

/** Bucket A：无 .app.json、无 ChatGPT connector 依赖、可完整迁移到 Claude Code 的插件 */
const BUCKET_A = [
  'build-ios-apps',
  'build-macos-apps',
  'build-web-apps',
  'circleci',
  'cloudflare',
  'coderabbit',
  'codex-security',
  'expo',
  'game-studio',
  'hyperframes',
  'life-science-research',
  'plugin-eval',
  'remotion',
  'render',
  'sentry',
  'superpowers',
  'temporal',
  'test-android-apps',
  'twilio-developer-kit',
  'zotero',
];

// ─── 读取 ─────────────────────────────────────────────────────────────────────

/**
 * 读取并验证 plugins/<name>/.codex-plugin/plugin.json。
 * 任何结构性问题都抛出错误（调用方会捕获并非零退出）。
 *
 * @param {string} pluginName
 * @returns {object} 解析后的 Codex manifest
 */
function readCodexManifest(pluginName) {
  const pluginDir = join(PLUGINS_DIR, pluginName);
  const manifestPath = join(pluginDir, '.codex-plugin', 'plugin.json');
  const appJsonPath = join(pluginDir, '.app.json');

  // 目录必须存在
  if (!existsSync(pluginDir)) {
    throw new Error(`[${pluginName}] 插件目录不存在：${pluginDir}`);
  }

  // Bucket A 守卫：发现 .app.json 则立即终止
  if (existsSync(appJsonPath)) {
    throw new Error(
      `[${pluginName}] 意外发现 .app.json——该插件属于 Bucket C/B，不应在 Bucket A 列表中。` +
        `\n请从 BUCKET_A 数组中移除 "${pluginName}" 或检查分桶结果。`
    );
  }

  // manifest 必须存在且可解析
  if (!existsSync(manifestPath)) {
    throw new Error(`[${pluginName}] 缺少 Codex manifest：${manifestPath}`);
  }

  let codex;
  try {
    codex = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    throw new Error(`[${pluginName}] JSON 解析失败（${manifestPath}）：${err.message}`);
  }

  // 必填字段校验
  for (const field of ['name', 'version', 'description']) {
    if (!codex[field] || typeof codex[field] !== 'string') {
      throw new Error(`[${pluginName}] 缺少必填字段 "${field}"（${manifestPath}）`);
    }
  }

  // name 必须与目录名一致（防止重命名漂移）
  if (codex.name !== pluginName) {
    throw new Error(
      `[${pluginName}] manifest.name（"${codex.name}"）与目录名不一致，请检查是否发生重命名。`
    );
  }

  return codex;
}

// ─── 映射 ─────────────────────────────────────────────────────────────────────

/**
 * 将 Codex manifest 映射为 Claude Code per-plugin manifest。
 * 显式丢弃：interface、skills、apps、mcpServers、repository（Claude Code 走目录约定自动发现）。
 *
 * @param {object} codex
 * @returns {object}
 */
function buildClaudePluginManifest(codex) {
  // 按固定 key 顺序构建，保证 writeJsonStable 幂等
  const manifest = {
    name: codex.name,
    version: codex.version,
    description: codex.description, // 取 top-level description，不取 interface.shortDescription
  };

  if (codex.author && typeof codex.author === 'object') {
    manifest.author = codex.author;
  }
  if (codex.homepage && typeof codex.homepage === 'string') {
    manifest.homepage = codex.homepage;
  }
  if (codex.license && typeof codex.license === 'string') {
    manifest.license = codex.license;
  }
  if (Array.isArray(codex.keywords) && codex.keywords.length > 0) {
    manifest.keywords = [...codex.keywords]; // 全部保留，不裁剪
  }

  // 可选字段缺失时打印警告（不中止）
  const optionalFields = ['author', 'homepage', 'license', 'keywords'];
  for (const f of optionalFields) {
    if (!codex[f]) {
      process.stderr.write(`[WARN][${codex.name}] 可选字段 "${f}" 缺失，已跳过\n`);
    }
  }

  return manifest;
}

/**
 * 将 Codex manifest 映射为 marketplace.json 的 plugins[] 条目。
 *
 * @param {object} codex
 * @returns {object}
 */
function buildMarketplaceEntry(codex) {
  const entry = {
    name: codex.name,
    source: `./plugins/${codex.name}`,
    description: codex.description,
    version: codex.version,
  };

  // category 来自 interface.category，verbatim 透传
  const category = codex.interface?.category;
  if (category && typeof category === 'string') {
    entry.category = category;
  } else {
    process.stderr.write(`[WARN][${codex.name}] interface.category 缺失，已跳过\n`);
  }

  if (Array.isArray(codex.keywords) && codex.keywords.length > 0) {
    entry.keywords = [...codex.keywords];
  }
  if (codex.author && typeof codex.author === 'object') {
    entry.author = codex.author;
  }

  return entry;
}

/**
 * 组装完整的 marketplace.json 文档。
 *
 * @param {object[]} entries
 * @returns {object}
 */
function buildMarketplaceDoc(entries) {
  return {
    name: 'openai-plugins',
    owner: {
      name: 'OpenAI',
      url: 'https://github.com/openai/plugins',
    },
    plugins: entries,
  };
}

// ─── 写入 ─────────────────────────────────────────────────────────────────────

/**
 * 以确定性格式（2 空格缩进 + 尾换行）写入 JSON 文件。
 * 如果文件已存在且内容相同，打印 [unchanged] 并跳过写入（幂等保障）。
 *
 * @param {string} filePath
 * @param {object} obj
 */
function writeJsonStable(filePath, obj) {
  const content = JSON.stringify(obj, null, 2) + '\n';

  // 保证父目录存在
  mkdirSync(dirname(filePath), { recursive: true });

  // 幂等：内容相同时跳过
  if (existsSync(filePath)) {
    const existing = readFileSync(filePath, 'utf8');
    if (existing === content) {
      console.log(`  [unchanged] ${filePath.replace(REPO_ROOT + '/', '')}`);
      return;
    }
  }

  writeFileSync(filePath, content, 'utf8');
  console.log(`  [wrote]     ${filePath.replace(REPO_ROOT + '/', '')}`);
}

// ─── 入口 ─────────────────────────────────────────────────────────────────────

function main() {
  console.log(`\n转换开始：Bucket A 共 ${BUCKET_A.length} 个插件\n`);

  const marketplaceEntries = [];
  let writtenCount = 0;

  for (const pluginName of BUCKET_A) {
    // 读取并验证 Codex manifest（任何错误都会抛出，main 捕获后非零退出）
    const codex = readCodexManifest(pluginName);

    // 生成 Claude plugin manifest
    const pluginManifest = buildClaudePluginManifest(codex);
    const pluginManifestPath = join(PLUGINS_DIR, pluginName, '.claude-plugin', 'plugin.json');
    writeJsonStable(pluginManifestPath, pluginManifest);

    // 收集 marketplace 条目
    marketplaceEntries.push(buildMarketplaceEntry(codex));
    writtenCount++;
  }

  // 写入根 marketplace.json
  const marketplaceDoc = buildMarketplaceDoc(marketplaceEntries);
  writeJsonStable(MARKETPLACE_FILE, marketplaceDoc);

  console.log(
    `\n✅ 完成：写入 ${writtenCount} 个 plugin manifest，marketplace.json 包含 ${marketplaceEntries.length} 条条目\n`
  );
}

// 捕获所有未预期错误，非零退出
try {
  main();
} catch (err) {
  process.stderr.write(`\n❌ 错误：${err.message}\n`);
  process.exit(1);
}
