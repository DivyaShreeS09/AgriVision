// The public demonstration opens a sample account in a session that can look but never change a record.
/** Sample accounts, from DEMO_USER_IDS. The first one is what a visitor sees. */
const demoIds = () =>
  (process.env.DEMO_USER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[a-f\d]{24}$/i.test(id));
// These POST requests only fetch or calculate. Everything else that is not a read is refused.
const reads = [
  /^\/api\/assistant\/ask$/,
  /^\/api\/intelligence\/[a-f\d]{24}\/(weather|climate-comparison|rainfall-context|soil|forecast|yield|satellite\/search|radar\/search|twin\/summary)$/i,
  /^\/api\/planning\/farms\/[a-f\d]{24}\/suitability$/i,
];
const demoMay = (req) =>
  ["GET", "HEAD"].includes(req.method) ||
  (req.method === "POST" && reads.some((path) => path.test(req.originalUrl.split("?")[0])));
/** A filter on `farmerId` that keeps sample and genuine accounts out of each other's public lists. */
const sameSide = (req) => {
  const ids = demoIds();
  if (!ids.length) return {};
  return req.demo || ids.includes(req.user.id) ? { farmerId: { $in: ids } } : { farmerId: { $nin: ids } };
};
module.exports = { demoIds, demoMay, sameSide };
