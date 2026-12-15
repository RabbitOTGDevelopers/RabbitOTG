// Checks how the assistant reads the start date and time the AI writes. No server needed: node tests/assistant.unit.mjs
import { readStart } from '../lib/app/assistant.js';
let pass = 0,
  fail = 0;
const t = (name, ok, detail = '') => {
  ok ? pass++ : fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + detail));
};

const NOW = Date.parse('2026-11-08T04:00:00Z'); // Sunday 8 November 2026, 12:00 in Hong Kong
const TEN = '2026-11-09T02:00:00.000Z'; // Monday 9 November, 10:00 in Hong Kong
for (const [date, time, want] of [
  ['2026-11-09', '10:00', TEN],
  ['2026-11-9', '10am', TEN],
  ['2026-11-09', '10:00:00', TEN],
  ['2026-11-09', '10 AM', TEN],
  ['2026-11-09T10:00', '', TEN],
  ['2026-11-09 10:00', '', TEN],
  ['2026-11-09T10:00:00+08:00', '', TEN],
  ['2025-11-09', '10:00', TEN],
  ['2024-11-09', '10:00', TEN], // the model's year is often stale
  ['09/11/2026', '10:00', TEN],
  ['2026/11/09', '10:00', TEN],
  ['2026年11月9日', '上午10點', TEN],
  ['2026-11-09', '朝早10點', TEN],
  ['2026-11-09', '3pm', '2026-11-09T07:00:00.000Z'],
  ['2026-11-09', '下午3點', '2026-11-09T07:00:00.000Z'],
  ['2026-11-09', '15:30', '2026-11-09T07:30:00.000Z'],
  ['2026-11-09', '3:30 p.m.', '2026-11-09T07:30:00.000Z'],
  ['2026-11-09', '12am', '2026-11-08T16:00:00.000Z'],
  ['2026-11-14', '09:00', '2026-11-14T01:00:00.000Z']
]) {
  const r = readStart(date, time, NOW);
  t(`"${date}" + "${time}" -> ${want}`, r.iso === want, JSON.stringify(r));
}

for (const [date, time, want] of [
  ['2026-11-08', '12:10', 'too_soon'],
  ['2026-11-08', '09:00', 'too_soon'],
  ['2026-11-20', '10:00', 'too_far'],
  ['tomorrow', '10:00', 'time_unreadable'],
  ['2026-02-31', '10:00', 'time_unreadable'],
  ['2026-11-09', '25:00', 'time_unreadable'],
  ['2026-11-09', 'morning', 'time_unreadable']
]) {
  const r = readStart(date, time, NOW);
  t(`"${date}" + "${time}" -> ${want}`, r.problem === want && !r.iso, JSON.stringify(r));
}

for (const [date, time] of [
  ['2026-11-09', ''],
  ['', '10:00'],
  ['', '']
])
  t(
    `"${date}" + "${time}" -> still missing, not a problem`,
    JSON.stringify(readStart(date, time, NOW)) === '{}',
    JSON.stringify(readStart(date, time, NOW))
  );

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
