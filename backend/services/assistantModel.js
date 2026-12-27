// The hosted language model. It receives a redacted question and returns a structured request, never an answer.
const { indianDate } = require("./localDates");
const TIMEOUT_MS = 15000;
const limit = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
const account = (id) => (/^[0-9a-f]{32}$/i.test(id || "") ? id : null);
const midnightUtc = () => new Date().setUTCHours(24, 0, 0, 0) - Date.now();
/**
 * Each provider speaks the OpenAI chat format, so a new one needs only an entry here.
 * `spent` tells from a refusal how long to stay away: the free allowance is used up, or access is denied.
 */
const providers = {
  cloudflare: {
    ready: () => account(process.env.CLOUDFLARE_ACCOUNT_ID) && process.env.CLOUDFLARE_API_TOKEN,
    url: () =>
      `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`,
    key: () => process.env.CLOUDFLARE_API_TOKEN,
    model: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
    options: { chat_template_kwargs: { enable_thinking: false } },
    // Code 3036: the day's free units are gone. They return at 00:00 UTC.
    spent: (status, body) =>
      status === 429 && /\b3036\b|daily free allocation/i.test(body) ? midnightUtc() : 0,
  },
  groq: {
    ready: () => process.env.GROQ_API_KEY,
    url: () => "https://api.groq.com/openai/v1/chat/completions",
    key: () => process.env.GROQ_API_KEY,
    model: "openai/gpt-oss-120b",
    options: { reasoning_effort: "low" },
    spent: (status, body) => (status === 429 && /per day|\b[RT]PD\b/i.test(body) ? 3600000 : 0),
  },
  // Development only.
  ollama: {
    ready: () => process.env.ASSISTANT_OLLAMA_ENABLED === "true",
    url: () => "http://127.0.0.1:11434/v1/chat/completions",
    key: () => null,
    model: "qwen3:8b",
    options: { reasoning_effort: "none" },
    spent: () => 0,
    local: true,
  },
};
/** The provider named in ASSISTANT_PROVIDER, or the first one with credentials. */
function service() {
  const named = process.env.ASSISTANT_PROVIDER,
    name = named || Object.keys(providers).find((id) => providers[id].ready());
  return Object.hasOwn(providers, name || "") && providers[name].ready() ? providers[name] : null;
}
const hidden = "[removed]";
/** Takes out what identifies a person or a place on the ground before a question leaves the server. */
function redact(text, names = []) {
  let clean = String(text || "")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, hidden)
    .replace(/\b(https?:\/\/|www\.)\S+/gi, hidden)
    // Coordinates are a pair of long decimals.
    .replace(/-?\d{1,3}\.\d{3,}\s*°?\s*[NSEW]?\s*[,;\s]\s*-?\d{1,3}\.\d{3,}\s*°?\s*[NSEW]?/gi, hidden)
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, hidden)
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/gi, hidden)
    .replace(/(?:\+?91[\s-]?)?(?<!\d)[6-9]\d{4}[\s-]?\d{5}(?!\d)/g, hidden)
    .replace(/(?<!\d)\d{4}[\s-]\d{4}[\s-]\d{4}(?!\d)/g, hidden)
    .replace(/(?<!\d)\d{9,}(?!\d)/g, hidden)
    .replace(/\b(survey|patta|chitta|s\.?\s?f\.?|s\.?)\s*(no|number|எண்)\.?\s*:?\s*[\dA-Z/-]+/gi, hidden)
    .replace(/(சர்வே|பட்டா)\s*எண்\s*:?\s*[\dA-Z/-]+/gi, hidden)
    .replace(/(my name is|i am called|என் பெயர்)\s+[\p{L}\p{M}.]+/giu, `$1 ${hidden}`);
  for (const name of names)
    if (String(name || "").trim().length > 2)
      clean = clean.replace(
        new RegExp(
          `(?<![\\p{L}\\p{M}])${String(name)
            .trim()
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{M}])`,
          "giu",
        ),
        "my field",
      );
  return clean.slice(0, 500);
}
/** Counts the question against the day's limits before any credit is spent. The count survives restarts. */
async function withinLimits(userId, now = new Date()) {
  const Usage = require("../models/AssistantUsage"),
    today = indianDate(now),
    expiresAt = new Date(+now + 3 * 86400000);
  for (const [id, max] of [
    [`${today}:${userId}`, limit("ASSISTANT_DAILY_PER_USER", 40)],
    [today, limit("ASSISTANT_DAILY_TOTAL", 170)],
  ]) {
    const row = await Usage.findOneAndUpdate(
      { _id: id },
      { $inc: { questions: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    if (row.questions > max) return false;
  }
  return true;
}
let resumeAt = 0;
const pause = (ms) => (resumeAt = Date.now() + ms);
/**
 * One structured reply, or the reason there is none: off, limit, credit, busy or unavailable.
 * A refused or failed call is never repeated here; the caller falls back to its fixed rules.
 */
async function askModel({ system, user, schema, userId }, { request = fetch, allowed = withinLimits } = {}) {
  const to = service();
  if (!to) return { limited: "off" };
  if (Date.now() < resumeAt) return { limited: "busy" };
  try {
    if (!to.local && !(await allowed(userId))) return { limited: "limit" };
    const response = await request(to.url(), {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(to.key() ? { Authorization: `Bearer ${to.key()}` } : {}),
      },
      signal: AbortSignal.timeout(to.local ? 60000 : TIMEOUT_MS),
      body: JSON.stringify({
        model: process.env.ASSISTANT_MODEL || to.model,
        temperature: 0,
        max_tokens: 900,
        stream: false,
        ...to.options,
        response_format: { type: "json_schema", json_schema: { name: "request", strict: true, schema } },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    if (!response.ok) {
      // The body can name the account, so only the status is logged.
      const reason = await response.text().catch(() => ""),
        wait = to.spent(response.status, reason) || ([401, 402, 403].includes(response.status) ? 3600000 : 0);
      if (wait) pause(wait);
      else if (response.status === 429) pause(5000);
      console.warn("Assistant model unavailable", response.status);
      return { limited: wait ? "credit" : response.status === 429 ? "busy" : "unavailable" };
    }
    const body = await response.json();
    return { value: JSON.parse(body.choices[0].message.content), usage: body.usage };
  } catch (error) {
    console.warn("Assistant model unavailable", error.name);
    return { limited: "unavailable" };
  }
}
module.exports = { askModel, redact, withinLimits, resume: () => (resumeAt = 0) };
