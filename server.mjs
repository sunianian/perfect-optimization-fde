#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  appendEvents,
  getConfig,
  getState,
  readEvents,
  ROOT,
} from './lib/store.mjs';
import { searchRules } from './lib/rules.mjs';

const PUBLIC_DIR = path.join(ROOT, 'public');
const HOST = process.env.FDE_HOST || '127.0.0.1';
const PORT = Number(process.env.FDE_PORT || 8787);
const INGEST_TOKEN = process.env.FDE_INGEST_TOKEN || '';
const MAX_BODY = 2 * 1024 * 1024;
const clients = new Set();
let lastState = null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function text(res, status, value) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(value);
}

function authorized(req) {
  if (!INGEST_TOKEN) return true;
  return req.headers.authorization === `Bearer ${INGEST_TOKEN}`;
}

async function bodyJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Body too large'), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) throw Object.assign(new Error('Empty body'), { status: 400 });
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

function broadcast(state) {
  const payload = `event: state\ndata: ${JSON.stringify(state)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

async function refreshAndBroadcast() {
  lastState = await getState();
  broadcast(lastState);
  return lastState;
}

async function sendState(res) {
  const state = await getState();
  json(res, 200, state);
}

async function handleStream(req, res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write(`retry: 3000\n\n`);
  clients.add(res);
  // Always read fresh state here. Demo seeding / manual edits can change the
  // event ledger without going through POST /api/ingest.
  const initial = await getState();
  lastState = initial;
  res.write(`event: state\ndata: ${JSON.stringify(initial)}\n\n`);
  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      clients.delete(res);
    }
  }, 15000);
  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(res);
  });
}

async function serveStatic(req, res, pathname) {
  let relative = decodeURIComponent(pathname);
  if (relative === '/') relative = '/index.html';
  const filePath = path.resolve(PUBLIC_DIR, `.${relative}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    return text(res, 403, 'Forbidden');
  }
  try {
    const data = await fs.readFile(filePath);
    res.writeHead(200, {
      'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'cache-control': filePath.endsWith('index.html') ? 'no-cache' : 'public, max-age=60',
      'content-length': data.length,
    });
    res.end(data);
  } catch (error) {
    if (error.code === 'ENOENT') return text(res, 404, 'Not found');
    throw error;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/api/health') {
      return json(res, 200, {
        ok: true,
        service: 'perfect-optimization-fde',
        version: '0.1.0',
        now: new Date().toISOString(),
        mode: lastState?.demo ? 'demo' : 'live',
        events: lastState?.counts?.rawEvents ?? 0,
      });
    }
    if (req.method === 'GET' && pathname === '/api/state') {
      return await sendState(res);
    }
    if (req.method === 'GET' && pathname === '/api/config') {
      return json(res, 200, await getConfig());
    }
    if (req.method === 'GET' && pathname === '/api/events') {
      const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit') || 80)));
      const events = await readEvents();
      return json(res, 200, {
        count: events.length,
        events: events.slice(-limit),
      });
    }
    if (req.method === 'GET' && pathname === '/api/rules/search') {
      return json(res, 200, await searchRules(url.searchParams.get('q') || ''));
    }
    if (req.method === 'GET' && pathname === '/api/stream') {
      return await handleStream(req, res);
    }
    if (req.method === 'POST' && pathname === '/api/ingest') {
      if (!authorized(req)) return json(res, 401, { ok: false, error: 'Unauthorized' });
      const payload = await bodyJson(req);
      const events = Array.isArray(payload) ? payload : payload.events ?? payload;
      if (!events || (Array.isArray(events) && events.length === 0)) {
        return json(res, 400, { ok: false, error: 'No events supplied' });
      }
      const cleaned = await appendEvents(events);
      const state = await refreshAndBroadcast();
      return json(res, 201, {
        ok: true,
        accepted: cleaned.length,
        updatedAt: state.generatedAt,
      });
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      return await serveStatic(req, res, pathname);
    }
    json(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error('[fde-console]', error);
    if (!res.headersSent) json(res, status, { ok: false, error: error.message || 'Server error' });
    else res.end();
  }
});

server.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});

await new Promise((resolve) => server.listen(PORT, HOST, resolve));
lastState = await getState();
console.log(`FDE-07 console: http://${HOST}:${PORT}/`);
console.log(`OBS overlay: http://${HOST}:${PORT}/overlay.html?preview=1`);
console.log(`State: ${lastState.demo ? 'DEMO DATA' : 'live / empty'} · ${lastState.counts.rawEvents} raw events`);

process.on('SIGINT', () => {
  for (const res of clients) {
    try {
      res.end();
    } catch {}
  }
  server.close(() => process.exit(0));
});
