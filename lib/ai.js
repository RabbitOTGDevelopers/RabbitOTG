// The AI behind the task assistant. The only file that knows which AI service is used, so it can be swapped.
// Today: Cloudflare Workers AI through the AI binding ([ai] in wrangler.toml). It runs on Cloudflare's own network, so the
// region limits of other AI companies (Hong Kong is not supported by OpenAI, Anthropic or the Gemini API) do not apply.
// Free plan: 10,000 Neurons a day, shared by every call (see AI_DAILY_LIMIT in lib/app/assistant.js).
// AI_MODEL overrides the model; AI_API_BASE points tests at a local stand-in that answers POST {base}/run/{model}.
import { fail } from './app/core.js';

export const MODEL = '@cf/google/gemma-4-26b-a4b-it'; // multilingual, JSON schema output, about US$0.10 / 0.30 per million tokens

/* Sends one conversation and returns the object the model wrote, shaped by `schema` (JSON Schema, no null types).
   Throws ai_unavailable (no AI configured, or the service failed) or ai_failed (the answer was not usable JSON). */
export async function jsonChat(env, { system, messages, name, schema, maxTokens = 700 }) {
  const model = env.AI_MODEL || MODEL;
  const body = {
    messages: [{ role: 'system', content: system }, ...messages],
    response_format: { type: 'json_schema', json_schema: { name, schema, strict: true } },
    max_completion_tokens: maxTokens,
    temperature: 0.2,
    chat_template_kwargs: { enable_thinking: false } // reasoning would cost extra tokens and time for a short extraction
  };
  let r;
  try {
    if (env.AI_API_BASE) {
      const res = await fetch(`${env.AI_API_BASE.replace(/\/$/, '')}/run/${model}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('status ' + res.status);
      r = await res.json();
    } else if (env.AI) r = await env.AI.run(model, body);
    else return fail('ai_unavailable', 503);
  } catch (e) {
    console.error('ai', model, e && e.message);
    return fail(/JSON Mode couldn't be met/i.test(String(e && e.message)) ? 'ai_failed' : 'ai_unavailable', 503);
  }
  // OpenAI-style models answer in choices[0].message.content (a JSON string); older Workers AI models in `response`.
  const raw = r && r.choices && r.choices[0] && r.choices[0].message ? r.choices[0].message.content : r && r.response;
  let out = raw;
  if (typeof raw === 'string') {
    const t = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      out = JSON.parse(t);
    } catch (e) {
      out = null;
    }
  }
  if (!out || typeof out !== 'object' || Array.isArray(out)) {
    console.error('ai bad answer', String(raw).slice(0, 200));
    return fail('ai_failed', 502);
  }
  return { out, usage: (r && r.usage) || null };
}
