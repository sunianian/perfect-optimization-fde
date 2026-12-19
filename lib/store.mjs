import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveState, normalizeBaselines } from './metrics.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data');
export const EVENTS_PATH = path.join(DATA_DIR, 'events.jsonl');
export const STATE_PATH = path.join(DATA_DIR, 'state.json');
export const CONFIG_PATH = path.join(ROOT, 'config.json');

const ALLOWED_TYPES = new Set([
  'session.start',
  'session.end',
  'status',
  'observation',
  'decision',
  'trade',
  'event.observed',
  'event.used',
  'day.close',
  'shop.report',
  'reputation.snapshot',
  'customer.encounter',
  'inventory.snapshot',
  'proposal',
  'alert',
  'note',
]);

let writeChain = Promise.resolve();

export async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

export async function getConfig() {
  try {
    const raw = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
    return {
      baselines: normalizeBaselines(raw.humanBaselinesSeconds || {}),
      baselineNote: raw.timeBaselineNote || '',
      staleAfterSeconds: Number(raw.staleAfterSeconds) || 180,
    };
  } catch {
    return {
      baselines: normalizeBaselines({}),
      baselineNote: '',
      staleAfterSeconds: 180,
    };
  }
}

function cleanEvent(raw, nowIso) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Event must be an object');
  }
  const type = String(raw.type || '').trim();
  if (!ALLOWED_TYPES.has(type)) throw new Error(`Unknown event type: ${type}`);
  const out = { ...raw, type };
  // Accept timestamps from tools; generate one for manual chat messages.
  if (!out.ts) out.ts = nowIso;
  const t = Date.parse(out.ts);
  if (!Number.isFinite(t)) throw new Error(`Invalid event timestamp: ${out.ts}`);
  out.ts = new Date(t).toISOString();
  if (!out.id) out.id = `${type}-${t}-${Math.random().toString(16).slice(2, 8)}`;
  out._receivedAt = nowIso;
  return out;
}

export async function readEvents() {
  try {
    const text = await fs.readFile(EVENTS_PATH, 'utf8');
    const events = [];
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        events.push(JSON.parse(line));
      } catch {
        // A corrupt line should not bring down live display; keep later lines usable.
      }
    }
    return events;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function appendEvents(rawEvents) {
  const items = Array.isArray(rawEvents) ? rawEvents : [rawEvents];
  if (!items.length) throw new Error('No events supplied');
  if (items.length > 500) throw new Error('Too many events in one request (max 500)');
  const nowIso = new Date().toISOString();
  const cleaned = items.map((item) => cleanEvent(item, nowIso));

  // Serialize appends to keep JSONL lines intact when two requests arrive together.
  const work = writeChain.then(async () => {
    await ensureDataDir();
    await fs.appendFile(
      EVENTS_PATH,
      cleaned.map((event) => JSON.stringify(event)).join('\n') + '\n',
      'utf8',
    );
  });
  writeChain = work.catch(() => {});
  await work;
  return cleaned;
}

export async function getState() {
  const [events, config] = await Promise.all([readEvents(), getConfig()]);
  const state = deriveState(events, {
    now: new Date(),
    baselines: config.baselines,
    baselineNote: config.baselineNote,
    staleAfterSeconds: config.staleAfterSeconds,
  });
  return state;
}

export async function saveStateSnapshot() {
  const state = await getState();
  await ensureDataDir();
  await fs.writeFile(STATE_PATH, JSON.stringify(state, null, 2), 'utf8');
  return state;
}

export async function resetEvents() {
  await ensureDataDir();
  await fs.writeFile(EVENTS_PATH, '', 'utf8');
  await fs.rm(STATE_PATH, { force: true });
}

export async function rawEventCount() {
  return (await readEvents()).length;
}
