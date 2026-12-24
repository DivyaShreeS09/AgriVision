async function intelligence(path, body) {
  const base = new URL(process.env.INTELLIGENCE_URL || "http://127.0.0.1:8000");
  const local = base.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
  const hosted = base.protocol === "https:" && base.origin === process.env.INTELLIGENCE_ALLOWED_ORIGIN;
  if (
    (!local && !hosted) ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\")
  ) {
    throw Object.assign(new Error("Scientific service URL is not explicitly authorized"), { status: 503 });
  }
  const destination = new URL(path, base);
  if (destination.origin !== base.origin)
    throw Object.assign(new Error("Invalid scientific service path"), { status: 503 });
  const response = await fetch(destination, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      "X-Intelligence-Key": process.env.INTELLIGENCE_API_KEY || "",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(
      process.env.RENDER === "true"
        ? 110000
        : path.endsWith("/process")
          ? 55000
          : path === "/climate-comparison"
            ? 50000
            : 28000,
    ),
  });
  const reader = response.body?.getReader();
  if (!reader) throw new TypeError("Scientific service unreachable");
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4_000_000) throw new Error("Scientific response exceeded size limit");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    // A host answers for a stopped service with its own page. Report that like any failed connection.
    throw new TypeError("Scientific service unreachable");
  }
  if (!response.ok) {
    let reason = typeof data?.reason === "string" ? data.reason : "Scientific service rejected the request";

    if (response.status === 422 && typeof data?.detail === "string") reason = data.detail.slice(0, 240);
    if (response.status === 422 && Array.isArray(data?.detail)) {
      const messages = data.detail.slice(0, 5).map((issue) => {
        const field = Array.isArray(issue?.loc)
          ? issue.loc.filter((part) => typeof part === "string" && part !== "body").join(".")
          : "";

        const message =
          typeof issue?.msg === "string"
            ? issue.msg.replace(/^Value error,\s*/, "").slice(0, 240)
            : "Invalid value";

        return field ? `${field}: ${message}` : message;
      });

      if (messages.length) reason = messages.join("; ");
    }

    return {
      status: "unavailable",
      upstream_status: response.status,
      reason,
      ...(typeof data?.reason_code === "string" ? { reason_code: data.reason_code } : {}),
    };
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Invalid scientific service response");
  return data;
}
module.exports = {
  intelligence: (path, body) => require("./providerPersistence").persistentRequest(path, body, intelligence),
};
