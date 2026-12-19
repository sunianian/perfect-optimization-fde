#!/usr/bin/env node
/**
 * 用 GitHub REST Git Data API 把当前 fde-console 文件树同步到公开仓库。
 * 适合网络/代理环境下 git push 不稳定时使用。
 *
 * 需要环境变量 GITHUB_TOKEN（repo 权限），不要写进任何文件。
 * 可选：FDE_GITHUB_OWNER（默认 sunianian）、FDE_GITHUB_REPO（默认 perfect-optimization-fde）。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../lib/store.mjs';

const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) {
  console.error('GITHUB_TOKEN is required.');
  process.exit(2);
}
const OWNER = process.env.FDE_GITHUB_OWNER || 'sunianian';
const REPO = process.env.FDE_GITHUB_REPO || 'perfect-optimization-fde';
const BRANCH = process.env.FDE_GITHUB_BRANCH || 'main';
const MESSAGE = process.argv.slice(2).join(' ') || 'Publish FDE-07 execution console';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'data']);

async function api(url, options = {}) {
  let last;
  for (let attempt = 1; attempt <= 7; attempt += 1) {
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'perfect-optimization-fde-sync',
          ...(options.headers || {}),
        },
        signal: AbortSignal.timeout(45000),
      });
      const text = await res.text();
      if (res.status === 502 || res.status === 503 || res.status === 429) {
        last = new Error(`GitHub ${res.status}: ${text.slice(0, 120)}`);
      } else {
        if (!res.ok) throw Object.assign(new Error(`GitHub ${res.status}: ${text.slice(0, 500)}`), { status: res.status });
        return text ? JSON.parse(text) : {};
      }
    } catch (error) {
      if (error.status && error.status !== 502 && error.status !== 503 && error.status !== 429) throw error;
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
  }
  throw last;
}

async function listFiles(dir, prefix = '') {
  const result = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === '.env' || entry.name.startsWith('.env.')) continue;
    const absolute = path.join(dir, entry.name);
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      result.push(...(await listFiles(absolute, relative)));
    } else if (entry.isFile()) {
      result.push({ absolute, relative });
    }
  }
  return result;
}

const files = (await listFiles(ROOT)).sort((a, b) => a.relative.localeCompare(b.relative));
console.log(`Uploading ${files.length} files to ${OWNER}/${REPO}@${BRANCH}...`);

const blobs = [];
for (const file of files) {
  const b64 = (await fs.readFile(file.absolute)).toString('base64');
  const blob = await api(`${API}/git/blobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: b64, encoding: 'base64' }),
  });
  blobs.push({ path: file.relative, mode: '100644', type: 'blob', sha: blob.sha });
  if (blobs.length % 10 === 0) console.log(`blobs ${blobs.length}/${files.length}`);
}

const tree = await api(`${API}/git/trees`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ tree: blobs }),
});
console.log('tree', tree.sha);

let parent = null;
try {
  const ref = await api(`${API}/git/ref/heads/${BRANCH}`);
  parent = ref.object?.sha || null;
} catch (error) {
  if (error.status !== 404) throw error;
}
const commit = await api(`${API}/git/commits`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ message: MESSAGE, tree: tree.sha, parents: parent ? [parent] : [] }),
});
console.log('commit', commit.sha);

if (parent) {
  await api(`${API}/git/refs/heads/${BRANCH}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sha: commit.sha, force: false }),
  });
} else {
  await api(`${API}/git/refs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: commit.sha }),
  });
}
console.log(`https://github.com/${OWNER}/${REPO}/commit/${commit.sha}`);
