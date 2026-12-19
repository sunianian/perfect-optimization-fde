import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './store.mjs';

const SOURCES = [
  {
    id: 'digest',
    title: '运营速查（本项目整理）',
    path: path.join(ROOT, 'knowledge', 'rules-digest.md'),
    public: true,
  },
  {
    id: 'official-guide',
    title: '官方模组指南（本地完整副本）',
    path: path.join(ROOT, '..', 'sources', 'official', 'ModdingGuide.zh-CN.md'),
    public: false,
  },
  {
    id: 'official-readme',
    title: '官方入门（本地副本）',
    path: path.join(ROOT, '..', 'sources', 'official', 'README.zh-CN.md'),
    public: false,
  },
  {
    id: 'gameplay',
    title: 'MCP 实玩指南（本地副本）',
    path: path.join(ROOT, '..', 'sources', 'probably-stolen-mcp', 'package', 'docs', 'gameplay.md'),
    public: false,
  },
  {
    id: 'tools',
    title: 'MCP 工具说明（本地副本）',
    path: path.join(ROOT, '..', 'sources', 'probably-stolen-mcp', 'github', 'docs__tools.md'),
    public: false,
  },
];

let cache = null;

function chunkMarkdown(markdown) {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const chunks = [];
  let heading = '';
  let buf = [];
  let bufLen = 0;

  const flush = () => {
    const text = buf.join('\n').trim();
    if (text) chunks.push({ section: heading || '正文', text });
    buf = [];
    bufLen = 0;
  };

  for (const line of lines) {
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flush();
      heading = h[2].trim();
    }
    buf.push(line);
    bufLen += line.length + 1;
    if (bufLen >= 1500) flush();
  }
  flush();
  return chunks;
}

async function loadCorpus() {
  if (cache) return cache;
  const sourceStats = [];
  const chunks = [];
  for (const source of SOURCES) {
    let raw;
    try {
      raw = await fs.readFile(source.path, 'utf8');
    } catch {
      continue;
    }
    const parts = chunkMarkdown(raw);
    for (let i = 0; i < parts.length; i += 1) {
      chunks.push({
        source: source.id,
        sourceTitle: source.title,
        section: parts[i].section,
        text: parts[i].text,
        index: i,
        public: source.public,
      });
    }
    sourceStats.push({ id: source.id, title: source.title, chunks: parts.length, public: source.public });
  }
  cache = { chunks, sourceStats, loadedAt: new Date().toISOString() };
  return cache;
}

function tokenize(query) {
  return [...new Set(
    query
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2),
  )];
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  for (;;) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) break;
    count += 1;
    from = idx + needle.length;
    if (count >= 12) break;
  }
  return count;
}

export async function searchRules(query = '') {
  const corpus = await loadCorpus();
  const cleaned = String(query || '').trim().toLowerCase();
  const tokens = tokenize(cleaned);
  if (!tokens.length) {
    return {
      query: cleaned,
      totalChunks: corpus.chunks.length,
      sources: corpus.sourceStats,
      results: [],
      note: '输入问题关键词，例如“事件 价格”“房租”“完成交易 校验”“存档”。',
    };
  }
  const results = [];
  for (const chunk of corpus.chunks) {
    const title = chunk.section.toLowerCase();
    const body = chunk.text.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      const freq = countOccurrences(body, token);
      const inTitle = title.includes(token) ? 4 : 0;
      if (freq || inTitle) score += freq + inTitle;
    }
    if (!score) continue;
    // Prefer the curated digest when it covers the same query. It is written for
    // this console and is much easier for an operator/FDE to act on than raw docs.
    if (chunk.source === 'digest') score = score * 2 + 10;
    results.push({ ...chunk, score });
  }
  results.sort((a, b) => b.score - a.score);
  return {
    query: cleaned,
    totalChunks: corpus.chunks.length,
    sources: corpus.sourceStats,
    results: results.slice(0, 6).map((r) => ({
      source: r.source,
      sourceTitle: r.sourceTitle,
      section: r.section,
      score: r.score,
      text: r.text.slice(0, 2400),
    })),
  };
}
