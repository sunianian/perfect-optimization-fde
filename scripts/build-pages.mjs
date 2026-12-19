#!/usr/bin/env node
/**
 * 把 Dashboard 的当前快照构建成 GitHub Pages 可用的纯静态目录 `docs/`。
 * 不会自动上传到 GitHub；上传由 scripts/publish-pages.mjs 负责。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT, getState } from '../lib/store.mjs';

const PUBLIC = path.join(ROOT, 'public');
const DOCS = path.join(ROOT, 'docs');

async function copyFile(from, to) {
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.copyFile(from, to);
}

await fs.rm(DOCS, { recursive: true, force: true });
await fs.mkdir(DOCS, { recursive: true });

for (const file of ['index.html', 'style.css', 'app.js', 'overlay.html', 'overlay.css', 'overlay.js']) {
  await copyFile(path.join(PUBLIC, file), path.join(DOCS, file));
}

const assets = await fs.readdir(path.join(PUBLIC, 'assets'));
for (const asset of assets) {
  await copyFile(path.join(PUBLIC, 'assets', asset), path.join(DOCS, 'assets', asset));
}

const screenshotsDir = path.join(ROOT, 'screenshots');
try {
  const screenshots = await fs.readdir(screenshotsDir);
  for (const shot of screenshots) {
    if (!shot.endsWith('.webp')) continue;
    await copyFile(path.join(screenshotsDir, shot), path.join(DOCS, 'screenshots', shot));
  }
} catch {
  // Screenshots are optional; the dashboard is what matters.
}

const state = await getState();
await fs.writeFile(path.join(DOCS, 'data.json'), JSON.stringify(state, null, 2), 'utf8');
await fs.writeFile(path.join(DOCS, '.nojekyll'), '', 'utf8');
await fs.writeFile(
  path.join(DOCS, 'README.txt'),
  [
    '完美优化 · FDE-07 控制台（GitHub Pages 静态快照）',
    '',
    `构建时间：${state.generatedAt}`,
    state.demo
      ? '当前快照标记为 DEMO：这些数字是演示数据，不是真实游戏战绩。'
      : '当前快照来自非演示数据；发布前请确认没有不适合公开的本地信息。',
    '本页由 fde-console 的 scripts/build-pages.mjs 生成。',
    '实时版本只能在本机 Node 服务运行时更新；GitHub Pages 读取的是这张快照。',
    '',
  ].join('\n'),
  'utf8',
);

console.log(`Pages site built: ${DOCS}`);
console.log(`Snapshot: ${state.generatedAt} · ${state.counts.rawEvents} events · demo=${state.demo}`);
