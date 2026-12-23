const categories = new Set(["water", "vegetation", "rainfall", "weather", "crop", "soil", "market"]);
let localRequestActive = false;

async function summarizePlan(plan, request = fetch) {
  const choices = (plan?.actions || [])
    .filter((action) => action.status === "proposed" && categories.has(action.category))
    .slice(0, 8);
  const fallback = { mode: "rules", actionId: choices[0]?.id || null };
  if (!choices.length || localRequestActive || process.env.FARM_PLAN_OLLAMA_ENABLED !== "true")
    return fallback;
  const options = choices.map((action) => action.category);
  const schema = {
    type: "object",
    properties: { index: { type: "integer", minimum: 0, maximum: choices.length - 1 } },
    required: ["index"],
    additionalProperties: false,
  };
  localRequestActive = true;
  try {
    // Only server-defined categories and indices enter the prompt. Display text is rendered from the saved plan.
    const response = await request("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(50000),
      body: JSON.stringify({
        model: "qwen3:8b",
        think: false,
        stream: false,
        keep_alive: "3m",
        format: schema,
        options: { temperature: 0, num_predict: 16, num_ctx: 1024 },
        messages: [
          {
            role: "user",
            content:
              "Return a JSON index for one of these field checks, in priority order: " +
              JSON.stringify(options),
          },
        ],
      }),
    });
    if (!response.ok) return fallback;
    const body = await response.json();
    const content = body?.message?.content;
    if (typeof content !== "string" || content.length > 128) return fallback;
    const selected = JSON.parse(content);
    if (
      !selected ||
      Object.keys(selected).length !== 1 ||
      !Number.isInteger(selected.index) ||
      !choices[selected.index] ||
      choices[selected.index].priority !== choices[0].priority
    )
      return fallback;
    return { mode: "local", actionId: choices[selected.index].id };
  } catch {
    return fallback;
  } finally {
    localRequestActive = false;
  }
}

module.exports = { summarizePlan };
