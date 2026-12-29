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
const day = 86400000;
/**
 * Sample lots keep a believable timetable however long the demo stays online: one closes in two days, one opens
 * next week, one ended last month. Nobody can bid in the demo, so no real deadline moves.
 */
const sampleTimetable = (auctions, now = new Date()) => {
  const at = (days, hourIST) =>
    new Date(Math.floor((+now + 19800000) / day) * day + days * day + hourIST * 3600000 - 19800000);
  const windows = { active: [-2, 2], upcoming: [6, 9], completed: [-24, -21] };
  return auctions.map((auction) => {
    const plain = auction.toObject ? auction.toObject() : auction,
      window = windows[plain.status];
    return window ? { ...plain, startTime: at(window[0], 9), endTime: at(window[1], 18) } : plain;
  });
};
/**
 * Sample orders were entered in one sitting, so every step carries the same minute. In demo sessions the steps are
 * spread two days apart, ending on the stored day. `listed` is the lot's own publication.
 */
const sampleSteps = (events = [], listed = null) => {
  if (!events.length) return { events, listed };
  const last = Math.max(...events.map((event) => +new Date(event.at)));
  const midnight = Math.floor((last + 19800000) / day) * day - 19800000;
  const at = (stepsBack) =>
    new Date(stepsBack ? midnight - stepsBack * 2 * day + (9 + (stepsBack % 3) * 2.5) * 3600000 : last);
  return {
    events: events.map((event, i) => ({ ...event, at: at(events.length - 1 - i) })),
    listed: listed && at(events.length),
  };
};
module.exports = { sampleSteps, sampleTimetable, demoIds, demoMay, sameSide };
