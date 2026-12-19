import { resetEvents } from '../lib/store.mjs';

await resetEvents();
console.log('已清空 data/events.jsonl 与 data/state.json。');
