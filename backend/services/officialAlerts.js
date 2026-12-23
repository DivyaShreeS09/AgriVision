const { persistentRequest } = require("./providerPersistence");
const FEED = "https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails";
const districts = [
  "Ariyalur",
  "Chengalpattu",
  "Chennai",
  "Coimbatore",
  "Cuddalore",
  "Dharmapuri",
  "Dindigul",
  "Erode",
  "Kallakurichi",
  "Kancheepuram",
  "Kanyakumari",
  "Karur",
  "Krishnagiri",
  "Madurai",
  "Mayiladuthurai",
  "Nagapattinam",
  "Namakkal",
  "Nilgiris",
  "Perambalur",
  "Pudukkottai",
  "Ramanathapuram",
  "Ranipet",
  "Salem",
  "Sivaganga",
  "Tenkasi",
  "Thanjavur",
  "Theni",
  "Thoothukudi",
  "Tiruchirappalli",
  "Tirunelveli",
  "Tirupathur",
  "Tiruppur",
  "Tiruvallur",
  "Tiruvannamalai",
  "Tiruvarur",
  "Vellore",
  "Viluppuram",
  "Virudhunagar",
];
const spellings = {
  kanchipuram: "kancheepuram",
  kanniyakumari: "kanyakumari",
  tuticorin: "thoothukudi",
  thiruvallur: "tiruvallur",
  thiruvarur: "tiruvarur",
  thiruvannamalai: "tiruvannamalai",
  tirupattur: "tirupathur",
  tiruppattur: "tirupathur",
  tirupur: "tiruppur",
  trichy: "tiruchirappalli",
  villupuram: "viluppuram",
  sivagangai: "sivaganga",
};
const plain = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(" ")
    .map((word) => spellings[word] || word)
    .filter((word) => word !== "the")
    .join(" ");
const names = (text, district) => (" " + plain(text) + " ").includes(" " + plain(district) + " ");
// "Tue Dec 22 17:30:00 IST 2026"
function istTime(value) {
  const m = /^\w{3} (\w{3}) (\d{1,2}) (\d{2}:\d{2}:\d{2}) IST (\d{4})$/.exec(value || "");
  const at = m && Date.parse(`${m[2]} ${m[1]} ${m[4]} ${m[3]} GMT+0530`);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}
function parseFeed(rows) {
  if (!Array.isArray(rows) || rows.length > 5000) throw new Error("Unexpected alert feed");
  return rows.flatMap((row) => {
    const starts = istTime(row?.effective_start_time),
      expires = istTime(row?.effective_end_time),
      area = String(row?.area_description || "").slice(0, 1000),
      message = String(row?.warning_message || "").slice(0, 2000);
    if (!/^\d{6,24}$/.test(String(row?.identifier)) || !starts || !expires || !message) return [];
    const issuer = String(row.alert_source || "").slice(0, 120),
      named = districts.filter((d) => names(area, d) || names(message, d)),
      state = /tamil\s*nadu/i.test(issuer + " " + area + " " + message);
    // Bare district names also occur in other states (Salem, Karur); require a Tamil Nadu marker or several names.
    if (!state && !(/chennai/i.test(issuer) && named.length) && named.length < 2) return [];
    return [
      {
        id: String(row.identifier),
        event: String(row.disaster_type || "").slice(0, 80),
        severity: String(row.severity || "").slice(0, 20),
        likelihood: String(row.severity_level || "").slice(0, 20),
        starts_at: starts,
        expires_at: expires,
        area,
        message,
        language: String(row.actual_lang || "").slice(0, 8),
        issuer,
        districts: named,
        source_url: "https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=" + row.identifier,
      },
    ];
  });
}
async function fetchFeed() {
  const response = await fetch(FEED, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok)
    return {
      status: "unavailable",
      reason_code: "provider_http_error",
      reason: "The official alert service returned an error.",
    };
  const text = await response.text();
  if (text.length > 4_000_000)
    return {
      status: "unavailable",
      reason_code: "provider_schema",
      reason: "The official alert service returned an unexpected response.",
    };
  let rows, alerts;
  try {
    rows = JSON.parse(text);
    alerts = parseFeed(rows);
  } catch {
    return {
      status: "unavailable",
      reason_code: "provider_schema",
      reason: "The official alert service returned an unexpected response.",
    };
  }
  return {
    status: "available",
    source: "NDMA SACHET",
    source_url: "https://sachet.ndma.gov.in/",
    retrieved_at: new Date().toISOString(),
    national_alert_count: rows.length,
    alerts,
  };
}
async function officialAlerts(
  district,
  now = new Date(),
  request = () => persistentRequest("/official-alerts", undefined, fetchFeed),
) {
  let feed;
  try {
    feed = await request();
  } catch {
    feed = { status: "unavailable", reason: "The official alert service could not be reached." };
  }
  if (!Array.isArray(feed.alerts))
    return {
      status: "unavailable",
      reason: feed.reason || "The official alert service could not be reached.",
      alerts: [],
      source_url: "https://sachet.ndma.gov.in/",
    };
  // Expiry is checked on every read, so a cached copy never shows a lapsed warning.
  const alerts = feed.alerts
    .filter((a) => Date.parse(a.expires_at) > +now)
    .map((a) => ({
      ...a,
      relevance:
        district && names(a.districts.join(" , "), district)
          ? "your_district"
          : a.districts.length
            ? "other_district"
            : "state",
    }));
  const order = { your_district: 0, state: 1, other_district: 2 };
  return {
    ...feed,
    alerts: alerts.sort(
      (a, b) => order[a.relevance] - order[b.relevance] || a.expires_at.localeCompare(b.expires_at),
    ),
  };
}
async function notifyAffectedFarmers(now = new Date(), load = officialAlerts) {
  const Farm = require("../models/Farm"),
    Notification = require("../models/Notification");
  const { alerts, cache_stale } = await load(null, now);
  if (cache_stale) return 0;
  let created = 0;
  for (const alert of alerts.filter((a) => a.districts.length)) {
    const link = "/support?alert=" + alert.id;
    const farms = await Farm.find({ district: { $exists: true } })
      .select("farmerId district")
      .lean();
    const owners = new Set(
      farms.filter((f) => alert.districts.some((d) => names(f.district, d))).map((f) => String(f.farmerId)),
    );
    for (const recipient of owners) {
      if (await Notification.exists({ recipient, type: "OFFICIAL_ALERT", link })) continue;
      await Notification.create({
        recipient,
        type: "OFFICIAL_ALERT",
        title: "Official alert for your district",
        message: `${alert.issuer}: ${alert.message}`.slice(0, 1000),
        link,
        severity: "attention",
      });
      created++;
    }
  }
  return created;
}
function startAlertWorker() {
  let active;
  const tick = () => {
    if (!active)
      active = notifyAffectedFarmers()
        .catch(() => console.error("Official alert check failed"))
        .finally(() => {
          active = null;
        });
  };
  const timer = setInterval(tick, 15 * 60000);
  timer.unref();
  tick();
  return () => {
    clearInterval(timer);
    return active;
  };
}
module.exports = { officialAlerts, parseFeed, notifyAffectedFarmers, startAlertWorker, istTime };
