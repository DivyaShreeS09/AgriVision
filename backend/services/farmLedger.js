const { inside } = require("./geometry");
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, canonical(value[k])]),
        )
      : value;
const requestHash = (value) =>
  require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");

// Split each child edge at every parent-edge intersection. Testing all resulting
// intervals also handles concave fields; vertex-only checks do not.
function contained(parent, child) {
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  for (let i = 0; i < child.length - 1; i++) {
    const p = child[i],
      q = child[i + 1],
      r = [q[0] - p[0], q[1] - p[1]],
      cuts = [0, 1];
    if (!inside(parent, p)) return false;
    for (let j = 0; j < parent.length - 1; j++) {
      const a = parent[j],
        b = parent[j + 1],
        s = [b[0] - a[0], b[1] - a[1]],
        v = [a[0] - p[0], a[1] - p[1]],
        den = cross(r, s);
      if (Math.abs(den) > 1e-16) {
        const t = cross(v, s) / den,
          u = cross(v, r) / den;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      } else if (Math.abs(cross(v, r)) < 1e-16) {
        const length = r[0] ** 2 + r[1] ** 2;
        for (const point of [a, b]) {
          const t = ((point[0] - p[0]) * r[0] + (point[1] - p[1]) * r[1]) / length;
          if (t > 0 && t < 1) cuts.push(t);
        }
      }
    }
    cuts.sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const t = (cuts[j - 1] + cuts[j]) / 2;
      if (!inside(parent, [p[0] + t * r[0], p[1] + t * r[1]])) return false;
    }
  }
  return true;
}
function summary(season) {
  const events = (season.events || []).filter((e) => !e.voidedAt);
  const costs = events.filter((e) => e.kind === "expense");
  const sum = (rows, key) => rows.reduce((n, e) => n + (e[key] || 0), 0);
  const expensePaise = sum(costs, "amountPaise"),
    variablePaise = sum(
      costs.filter((e) => e.costClass === "variable"),
      "amountPaise",
    );
  const receiptPaise = sum(
    events.filter((e) => e.kind === "sale" || e.kind === "receipt"),
    "amountPaise",
  );
  const harvestKg = sum(
    events.filter((e) => e.kind === "harvest"),
    "quantity",
  );
  const soldKg = sum(
    events.filter((e) => e.kind === "sale"),
    "quantity",
  );
  const lossKg = sum(
    events.filter((e) => e.kind === "loss"),
    "quantity",
  );
  const complete = season.expensesComplete === true && season.receiptsComplete === true;
  const areaHa = season.areaHa;
  return {
    basis: "farmer_entered_records",
    currency: "INR",
    money_unit: "paise",
    expensePaise,
    variablePaise,
    receiptPaise,
    harvestKg,
    soldKg,
    lossKg,
    areaHa,
    areaAcres: areaHa * 2.471053814671653,
    recordedCostPerHaPaise: expensePaise / areaHa,
    recordedCostPerAcrePaise: expensePaise / (areaHa * 2.471053814671653),
    recordedCostPerKgPaise: harvestKg > 0 ? expensePaise / harvestKg : null,
    breakEvenPricePerKgPaise: season.expensesComplete && harvestKg > 0 ? expensePaise / harvestKg : null,
    grossMarginPaise: complete ? receiptPaise - variablePaise : null,
    netMarginPaise: complete ? receiptPaise - expensePaise : null,
    completeness: { expenses: season.expensesComplete === true, receipts: season.receiptsComplete === true },
    warnings: [
      ...(!complete
        ? ["Totals include recorded entries only; margins are withheld until completeness is confirmed."]
        : []),
      ...(soldKg <= harvestKg && soldKg + lossKg > harvestKg
        ? ["Sales and losses together exceed recorded harvest. Check missing or incorrect entries."]
        : []),
      ...(soldKg > harvestKg
        ? ["Sales quantity exceeds recorded harvest. Check missing or incorrect entries."]
        : []),
    ],
    eventCount: events.length,
    voidCount: (season.events || []).length - events.length,
  };
}
// CSVs can contain farmer text. Prevent spreadsheet formula execution.
function cell(value) {
  const text = String(value ?? "");
  return (
    '"' +
    (typeof value === "string" && /^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""') +
    '"'
  );
}
function csv(season, language) {
  const ta = language === "ta";
  const names = {
    planting: ["Planting", "விதைப்பு"],
    transplanting: ["Transplanting", "நடவு"],
    growth_stage: ["Observed growth stage", "பதிவு செய்த வளர்ச்சி நிலை"],
    irrigation: ["Irrigation", "நீர்ப்பாசனம்"],
    activity: ["Field activity", "வயல் பணி"],
    labour: ["Labour", "தொழிலாளர் பணி"],
    machinery: ["Machinery", "இயந்திரப் பணி"],
    input: ["Input use", "இடுபொருள் பயன்பாடு"],
    observation: ["Field observation", "வயல் கவனிப்பு"],
    harvest: ["Harvest", "அறுவடை"],
    storage: ["Placed in storage", "சேமிப்பில் வைத்தது"],
    loss: ["Post-harvest loss", "அறுவடைக்குப் பின் இழப்பு"],
    transport: ["Transport", "போக்குவரத்து"],
    scouting: ["Pest scouting", "பூச்சிக் கண்காணிப்பு"],
    sale: ["Harvest sale income", "விளைபொருள் விற்பனை வரவு"],
    receipt: ["Other farm income", "மற்ற பண்ணை வரவு"],
    expense: ["Expense", "செலவு"],
    fixed: ["Fixed cost", "நிலையான செலவு"],
    variable: ["Variable cost", "மாறும் செலவு"],
  };
  const translated = (code) => names[code]?.[ta ? 1 : 0] || code;
  const rows = [
    [ta ? "பருவம்" : "Season", season.name],
    [ta ? "தரவு வகை" : "Data basis", ta ? "விவசாயி உள்ளிட்ட பதிவுகள்" : "Farmer-entered records"],
    [ta ? "தொகை அலகு" : "Money unit", "INR paise"],
    [
      ta ? "தேதி" : "Date",
      ta ? "பதிவு வகை" : "Kind",
      ta ? "விவரம்" : "Note",
      ta ? "பிரிவு" : "Category",
      ta ? "செலவு வகை" : "Cost class",
      ta ? "தொகை (பைசா)" : "Amount (paise)",
      ta ? "அளவு" : "Quantity",
      ta ? "அலகு" : "Unit",
      ta ? "தரம்" : "Quality",
      ta ? "திருத்தப்பட்டதா" : "Voided",
      ta ? "திருத்தக் காரணம்" : "Void reason",
    ],
    ...[...(season.events || [])]
      .sort((a, b) => a.date.localeCompare(b.date) || +new Date(a.recordedAt) - +new Date(b.recordedAt))
      .map((e) => [
        e.date,
        translated(e.kind),
        e.note,
        e.category,
        translated(e.costClass),
        e.amountPaise,
        e.quantity,
        e.unit,
        e.quality,
        !!e.voidedAt,
        e.voidReason,
      ]),
    [],
    [ta ? "கணக்கு சுருக்கம்" : "Accounting summary"],
    [ta ? "செலவுகள் முழுமையானதா" : "Expenses complete", season.expensesComplete === true],
    [ta ? "வரவுகள் முழுமையானதா" : "Receipts complete", season.receiptsComplete === true],
    [
      ta ? "குறிப்பு" : "Note",
      ta
        ? "பதிவு செய்த மதிப்புகள் மட்டும். விற்காத அறுவடை, பதிவு செய்யாத உழைப்பு அல்லது சொத்துகளுக்கு மதிப்பு ஊகிக்கப்படாது."
        : "Recorded values only. No assumed valuation of unsold harvest, unrecorded labour or assets.",
    ],
    ...Object.entries(summary(season))
      .filter(([, v]) => typeof v === "number" || v === null)
      .map(([key, v]) => [
        ta
          ? {
              expensePaise: "செலவு (பைசா)",
              variablePaise: "மாறும் செலவு (பைசா)",
              receiptPaise: "வரவு (பைசா)",
              harvestKg: "அறுவடை (கிலோ)",
              soldKg: "விற்ற அளவு (கிலோ)",
              lossKg: "இழப்பு (கிலோ)",
              areaHa: "பரப்பு (ஹெக்டேர்)",
              areaAcres: "பரப்பு (ஏக்கர்)",
              recordedCostPerHaPaise: "பதிவுச் செலவு / ஹெக்டேர் (பைசா)",
              recordedCostPerAcrePaise: "பதிவுச் செலவு / ஏக்கர் (பைசா)",
              recordedCostPerKgPaise: "பதிவுச் செலவு / கிலோ (பைசா)",
              breakEvenPricePerKgPaise: "செலவை ஈடுகட்டும் விலை / கிலோ (பைசா)",
              grossMarginPaise: "மொத்த விளிம்பு வருமானம் (பைசா)",
              netMarginPaise: "நிகர விளிம்பு வருமானம் (பைசா)",
              eventCount: "பதிவுகளின் எண்ணிக்கை",
              voidCount: "திருத்தங்களின் எண்ணிக்கை",
            }[key] || key
          : key,
        v,
      ]),
  ];
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}
module.exports = { contained, summary, csv, requestHash };
