#!/usr/bin/env node
/**
 * 给 FDE / 直播脚本发送高层事件的最小 CLI。
 *
 *   node scripts/fde-ingest.mjs '{"type":"decision","kind":"trade","summary":"...","seconds":12}'
 *   node scripts/fde-ingest.mjs --file path\to\event.json
 *   echo '{"type":"status","label":"正在算","line":"..."}' | node scripts/fde-ingest.mjs -
 */
import fs from 'node:fs/promises';

const args = process.argv.slice(2);
let payload;
if (args[0] === '--file') {
  payload = JSON.parse(await fs.readFile(args[1], 'utf8'));
} else if (args[0] === '-') {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  payload = JSON.parse(input);
} else if (args[0]) {
  payload = JSON.parse(args[0]);
} else {
  console.error('Usage: node scripts/fde-ingest.mjs <json> | --file <path> | -');
  process.exit(2);
}

const base = (process.env.FDE_CONSOLE_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const headers = { 'content-type': 'application/json' };
if (process.env.FDE_INGEST_TOKEN) headers.authorization = `Bearer ${process.env.FDE_INGEST_TOKEN}`;

const res = await fetch(`${base}/api/ingest`, {
  method: 'POST',
  headers,
  body: JSON.stringify(payload),
});
const body = await res.text();
console.log(res.status, body);
if (!res.ok) process.exit(1);
