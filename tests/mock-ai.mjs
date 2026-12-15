// A tiny stand-in for Workers AI, for local tests of the task assistant. Set AI_API_BASE=http://127.0.0.1:8796 in .dev.vars.
// Run on its own: node tests/mock-ai.mjs   (tests/app.test.mjs starts it itself). It answers POST /run/<model> in the
// OpenAI-style shape Gemma 4 uses, choosing a canned answer by a keyword in the customer's last message:
//   FULL (every field, with a phone number and email to scrub), REFUSE, INVALID (bad values), SOON (start too soon),
//   BADJSON (not JSON), FAIL (HTTP 500); anything else gives a first, partial answer.
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const pad = n => String(n).padStart(2, '0');
const hkDate = days => {
  const d = new Date(Date.now() + 8 * 3600e3 + days * 864e5);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const hkTime = mins => {
  const d = new Date(Date.now() + 8 * 3600e3 + mins * 60e3);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
const empty = {
  refused: false,
  category: '',
  title: '',
  details: '',
  district: '',
  date: '',
  time: '',
  hours: 0,
  budget_hkd: 0,
  helpers: 1
};

export function answerFor(text) {
  if (text.includes('REFUSE')) return { ...empty, reply: 'Sorry, we cannot help with that.', refused: true };
  if (text.includes('INVALID'))
    return {
      ...empty,
      reply: 'Noted.',
      category: 'hacking',
      title: 'x',
      district: 'Mars',
      date: '2026-02-31',
      time: '25:00',
      hours: 99,
      budget_hkd: 10,
      helpers: 0
    };
  if (text.includes('SOON'))
    return { ...empty, reply: 'That is too soon.', category: 'cleaning', date: hkDate(0), time: hkTime(5) };
  if (text.includes('FULL'))
    return {
      reply: 'Cleaning in Sha Tin tomorrow at 10:00 for 3 hours, HK$300. Tap "Review and post".',
      refused: false,
      category: 'cleaning',
      title: 'Clean my flat',
      details: 'Two rooms. Call me on 9123 4567 or amy@example.com',
      district: 'Sha Tin',
      date: hkDate(1),
      time: '10:00',
      hours: 3,
      budget_hkd: 300,
      helpers: 2
    };
  return {
    ...empty,
    reply: 'Sounds good! Which district is it in, and when should the helper start?',
    category: 'events',
    title: 'Birthday party helper'
  };
}

export function startMockAi(port = 8796) {
  const seen = [];
  const server = http
    .createServer((req, res) => {
      let b = '';
      req.on('data', d => (b += d));
      req.on('end', () => {
        const send = (s, o) => {
          res.statusCode = s;
          res.setHeader('content-type', 'application/json');
          res.end(typeof o === 'string' ? o : JSON.stringify(o));
        };
        if (req.method !== 'POST' || !req.url.startsWith('/run/')) return send(404, {});
        const body = JSON.parse(b);
        seen.push({ model: decodeURIComponent(req.url.slice(5)), body });
        const last = body.messages.filter(m => m.role === 'user').pop().content;
        if (last.includes('FAIL')) return send(500, { errors: [{ message: 'overloaded' }] });
        const content = last.includes('BADJSON') ? 'Sorry, I am not sure.' : JSON.stringify(answerFor(last));
        send(200, {
          id: 'x',
          object: 'chat.completion',
          model: 'mock',
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1200, completion_tokens: 150, total_tokens: 1350 }
        });
      });
    })
    .listen(port);
  return { seen, close: () => server.close() };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  startMockAi();
  console.log('mock Workers AI on 8796');
}
