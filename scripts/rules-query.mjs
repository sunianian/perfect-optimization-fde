#!/usr/bin/env node
/**
 * FDE / 老板的本机规则查询 CLI。
 * 不需要 web 服务：直接读取本地规则库。
 *
 *   node scripts/rules-query.mjs "罚款 被捕 条件"
 */
import { searchRules } from '../lib/rules.mjs';

const query = process.argv.slice(2).join(' ').trim();
if (!query) {
  console.error('Usage: node scripts/rules-query.mjs "<关键词>"');
  process.exit(2);
}
const result = await searchRules(query);
console.log(`# ${query} · ${result.results.length}/${result.totalChunks} 段命中\n`);
if (!result.results.length) {
  console.log(result.note || '没有找到。换一个关键词。');
  process.exit(0);
}
for (const [index, row] of result.results.entries()) {
  console.log(`## ${index + 1}. ${row.sourceTitle} / ${row.section}`);
  console.log(row.text.slice(0, 1800).trim());
  console.log('\n---\n');
}
