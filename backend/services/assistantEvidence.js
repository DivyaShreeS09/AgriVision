// Runs the lookups a plan asks for. Every statement is worded here from a record, never by the model.
const { indianDate } = require("./localDates"),
  { normalizeCrop } = require("./cropWater"),
  { summary } = require("./farmLedger"),
  { evaluate } = require("./assistantPlan"),
  {
    tools,
    rankedPrices,
    fact,
    rupees,
    eventFact,
    eventNames,
    seasonsOf,
    intelligence,
    fixed,
    guideCrop,
  } = require("./assistantRecords"),
  { tamilName, saleName, officialDistrict } = require("./marketNames"),
  { tamilDistrict } = require("./questionDetails"),
  { coordinatesOf, suitability } = require("./planning");
const DAY = 86400000,
  ACRES = 2.471053814671653;
const lead = (en, ta, source, time, url) => ({ ...fact(en, ta, source, time, url), direct: true });
const leading = (rows, n = rows.length) => rows.map((f, i) => (i < n ? { ...f, direct: true } : f));
const days = (from, to) => {
  const list = [];
  for (let at = Date.parse(from); at <= Date.parse(to) && list.length < 31; at += DAY)
    list.push(new Date(at).toISOString().slice(0, 10));
  return list;
};
/* ---- Weather ---- */
const RAINY = 2.5; // mm in a day: the India Meteorological Department's limit for a rainy day.
async function weather({ farm, row }) {
  const raw = await intelligence("/weather", coordinatesOf(farm)),
    w = require("./farmAssessment").weatherAssessment(raw);
  if (w.status !== "available") throw new Error("unavailable");
  const hours = raw.data?.hourly || {},
    hourly = (date, key) =>
      (hours.time || []).flatMap((t, i) =>
        t.startsWith(date) && Number.isFinite(hours[key]?.[i]) ? [hours[key][i]] : [],
      ),
    all = w.forecast.time.map((date, i) => {
      const wind = hourly(date, "wind_speed_10m"),
        humid = hourly(date, "relative_humidity_2m");
      return {
        date,
        rain: fixed(w.forecast.precipitation_sum[i]),
        low: w.forecast.temperature_2m_min?.[i] ?? null,
        high: w.forecast.temperature_2m_max?.[i] ?? null,
        partial: i === 0 && w.first_day_from ? w.first_day_from.slice(11) : null,
        sparse: wind.length < 20 && !(i === 0 && w.first_day_from),
        wind: wind.length ? Math.round(Math.max(...wind)) : null,
        humidity: humid.length ? [Math.round(Math.min(...humid)), Math.round(Math.max(...humid))] : null,
      };
    }),
    today = indianDate(),
    say = (en, ta) => lead(en, ta, w.source, w.retrieved_at, w.source_url),
    note = [" This is an area forecast, not a field measurement.", " இது பகுதிக்கான கணிப்பு; வயல் அளவீடு அல்ல."],
    rows = [];
  const line = (d, tail = note) => {
    const wet = d.rain >= RAINY,
      extra = [];
    if (d.low != null) extra.push([`${d.low} to ${d.high} °C`, `வெப்பநிலை ${d.low} முதல் ${d.high} °C`]);
    if (row.measure === "wind" && d.wind != null)
      extra.push(
        d.sparse
          ? [
              `strongest wind about ${d.wind} km/h at the six-hourly forecast times`,
              `ஆறு மணி நேர இடைவெளிக் கணிப்புகளில் அதிகபட்சக் காற்று மணிக்குச் சுமார் ${d.wind} கி.மீ.`,
            ]
          : [`strongest wind about ${d.wind} km/h`, `அதிகபட்சக் காற்று மணிக்குச் சுமார் ${d.wind} கி.மீ.`],
      );
    if (row.measure === "humidity" && d.humidity)
      extra.push([
        `humidity ${d.humidity[0]} to ${d.humidity[1]}%`,
        `காற்றின் ஈரப்பதம் ${d.humidity[0]} முதல் ${d.humidity[1]}%`,
      ]);
    const at = d.partial
      ? [`Rest of today (${d.date}, from ${d.partial})`, `இன்று மீதமுள்ள நேரம் (${d.date}, ${d.partial} முதல்)`]
      : d.date === today
        ? [`Today (${d.date})`, `இன்று (${d.date})`]
        : [d.date, d.date];
    return say(
      `${at[0]}: ${wet ? `rain is forecast, about ${d.rain} mm` : `little or no rain is forecast (${d.rain} mm)`}; ${extra.map((x) => x[0]).join("; ")}.${tail[0]}`,
      `${at[1]}: ${wet ? `மழை கணிக்கப்பட்டுள்ளது, சுமார் ${d.rain} மி.மீ.` : `மழை இல்லை அல்லது மிகக் குறைவு (${d.rain} மி.மீ.)`}; ${extra.map((x) => x[1]).join("; ")}.${tail[1]}`,
    );
  };
  if (row.district && officialDistrict(farm.district) !== row.district)
    rows.push(
      say(
        `This forecast is for your field, not for ${row.district}.`,
        `இந்தக் கணிப்பு உங்கள் வயலுக்கானது; ${tamilDistrict(row.district)} பகுதிக்கு அல்ல.`,
      ),
    );
  const from = row.from || all[0].date,
    to = row.to || row.from || all.at(-1).date;
  if (from < today)
    rows.push(
      say(
        `Rain or weather that has already fallen on your field before today is not measured here. This forecast starts on ${all[0].date}.`,
        `இன்றைக்கு முன் உங்கள் வயலில் பெய்த மழையோ வானிலையோ இங்கு அளவிடப்படவில்லை. இந்தக் கணிப்பு ${all[0].date} முதல் தொடங்குகிறது.`,
      ),
    );
  if (to > all.at(-1).date)
    rows.push(
      say(
        `There is no forecast here beyond ${all.at(-1).date}, so nothing can be said about ${from > all.at(-1).date ? from : "later days"}.`,
        `${all.at(-1).date} க்குப் பிறகான கணிப்பு இங்கு இல்லை; ${from > all.at(-1).date ? `${from} பற்றி` : "அதற்குப் பிந்தைய நாட்களைப் பற்றி"} எதுவும் கூற முடியாது.`,
      ),
    );
  const asked = all.filter((d) => d.date >= from && d.date <= to);
  if (!asked.length) return rows;
  const best = (key, sign) => asked.reduce((a, b) => (sign * b[key] > sign * a[key] ? b : a)),
    begins = asked[0].partial ? `${asked[0].date} ${asked[0].partial}` : asked[0].date,
    span = [`${begins} to ${asked.at(-1).date}`, `${begins} முதல் ${asked.at(-1).date} வரை`],
    known = asked.every((d) => d.low != null);
  if (row.measure === "wettest_day") {
    const d = best("rain", 1);
    rows.push(
      d.rain >= RAINY
        ? say(
            `The most rain is forecast on ${d.date}, about ${d.rain} mm.${note[0]}`,
            `அதிக மழை கணிக்கப்பட்ட நாள் ${d.date}; சுமார் ${d.rain} மி.மீ.${note[1]}`,
          )
        : say(
            `No rainy day is forecast from ${span[0]}. The most is ${d.rain} mm on ${d.date}.${note[0]}`,
            `${span[1]} மழை நாள் எதுவும் கணிக்கப்படவில்லை. அதிகபட்சம் ${d.date} அன்று ${d.rain} மி.மீ.${note[1]}`,
          ),
    );
  }
  if (["dry_days", "driest_day"].includes(row.measure)) {
    const dry = asked.filter((d) => d.rain < RAINY);
    rows.push(
      dry.length
        ? say(
            `Days with little or no rain forecast: ${dry.map((d) => d.date).join(", ")}.${note[0]}`,
            `மழை இல்லாத அல்லது மிகக் குறைவான நாட்கள்: ${dry.map((d) => d.date).join(", ")}.${note[1]}`,
          )
        : say(
            `Rain is forecast every day from ${span[0]}.${note[0]}`,
            `${span[1]} ஒவ்வொரு நாளும் மழை கணிக்கப்பட்டுள்ளது.${note[1]}`,
          ),
    );
  }
  if (row.measure === "coldest_night" && known) {
    const d = best("low", -1);
    rows.push(
      say(
        `The lowest temperature forecast from ${span[0]} is ${d.low} °C, on ${d.date}.${note[0]}`,
        `${span[1]} கணிக்கப்பட்ட மிகக் குறைந்த வெப்பநிலை ${d.low} °C, ${d.date} அன்று.${note[1]}`,
      ),
    );
  }
  if (row.measure === "hottest_day" && known) {
    const d = best("high", 1);
    rows.push(
      say(
        `The highest temperature forecast from ${span[0]} is ${d.high} °C, on ${d.date}.${note[0]}`,
        `${span[1]} கணிக்கப்பட்ட அதிகபட்ச வெப்பநிலை ${d.high} °C, ${d.date} அன்று.${note[1]}`,
      ),
    );
  }
  if (["rain", "summary"].includes(row.measure) && asked.length > 1) {
    const wet = asked.filter((d) => d.rain >= RAINY),
      total = fixed(asked.reduce((n, d) => n + d.rain, 0));
    rows.push(
      say(
        `From ${span[0]}, ${total} mm of rain is forecast in total${wet.length ? `, with rain on ${wet.map((d) => `${d.date} (${d.rain} mm)`).join(", ")}` : ` and no rainy day. The most is ${best("rain", 1).rain} mm on ${best("rain", 1).date}`}.${note[0]}`,
        `${span[1]} மொத்தம் ${total} மி.மீ. மழை கணிக்கப்பட்டுள்ளது${wet.length ? `; மழை நாட்கள்: ${wet.map((d) => `${d.date} (${d.rain} மி.மீ.)`).join(", ")}` : `; மழை நாள் எதுவும் இல்லை. அதிகபட்சம் ${best("rain", 1).date} அன்று ${best("rain", 1).rain} மி.மீ.`}${wet.length ? "." : ""}${note[1]}`,
      ),
    );
  }
  const current = row.from === today && w.current;
  if (current && ["wind", "humidity", "temperature"].includes(row.measure))
    rows.push(
      say(
        `Modelled for ${current.time.replace("T", " ")}: ${current.temperature_2m} °C, humidity ${current.relative_humidity_2m}%, wind ${current.wind_speed_10m} km/h.`,
        `${current.time.replace("T", " ")} மாதிரி மதிப்பு: ${current.temperature_2m} °C, ஈரப்பதம் ${current.relative_humidity_2m}%, காற்று மணிக்கு ${current.wind_speed_10m} கி.மீ.`,
      ),
    );
  // When a summary already leads, the daily lines are its evidence and stay folded away.
  const summarised = asked.length > 1 && !["wind", "humidity", "temperature"].includes(row.measure);
  return [
    ...rows,
    ...asked.map((d) => ({ ...line(d, asked.length > 1 ? ["", ""] : note), direct: !summarised })),
    ...(row.measure === "wind"
      ? [
          fact(
            "Follow the spray label for wind limits, and check the wind in the field first.",
            "தெளிப்பதற்கான காற்று வரம்புக்கு மருந்தின் லேபிளைப் பின்பற்றவும்; முதலில் வயலில் காற்றைப் பார்க்கவும்.",
            w.source,
          ),
        ]
      : []),
  ];
}
/* ---- Seasons, diary and accounts ---- */
const seasonWords = [
  [/kuruvai|kuruva|குறுவை/i, /kuruvai|kuruva|குறுவை/i],
  [/samba|சம்பா/i, /samba|சம்பா/i],
  [/navara?i|நவரை/i, /navara?i|நவரை/i],
  [/thaladi|தாளடி/i, /thaladi|தாளடி/i],
  [/sorna|சொர்ண/i, /sorna|சொர்ண/i],
];
const live = (season) => (season.events || []).filter((e) => !e.voidedAt);
/** The seasons a question means. `has` finds the newest one with that kind of entry when none is named. */
async function chosenSeasons({ farm, season, row }, has = null) {
  const all = season && !row.season ? [season] : await seasonsOf(farm, 12),
    asked = (row.season || "").toLowerCase();
  if (!all.length) return [];
  if (asked === "all") return all;
  if (asked === "previous") return all.slice(1, 2);
  if (asked && asked !== "current") {
    const known = seasonWords.find(([word]) => word.test(asked)),
      match = all.filter((s) => (known ? known[1].test(s.name) : s.name.toLowerCase().includes(asked)));
    return match.slice(0, 1);
  }
  if (has && !asked) {
    const holds = all.find((s) => live(s).some(has));
    if (holds) return [holds];
  }
  return [all[0]];
}
// Farmers name products and costs in either language, so the common ones are matched in both.
const itemWords = {
  dress: /top.?dress|urea|மேலுரம்|யூரியா/i,
  urea: /urea|யூரியா/i,
  dap: /\bdap\b|டிஏபி|டி\.ஏ\.பி/i,
  potash: /potash|\bmop\b|\bkcl\b|potassium|பொட்டாஷ்|சாம்பல் ?சத்து/i,
  fertili: /fertili[sz]|urea|\bdap\b|potash|manure|compost|உரம்|உரத்|யூரியா|பொட்டாஷ்/i,
  manure: /manure|compost|\bfym\b|எரு|தொழு/i,
  seed: /seed|விதை/i,
  lab: /labou?r|wage|worker|கூலி|ஆட்கள்|ஆள்/i,
  wage: /labou?r|wage|worker|கூலி|ஆட்கள்|ஆள்/i,
  worker: /labou?r|wage|worker|கூலி|ஆட்கள்|ஆள்/i,
  machin: /machin|tractor|harvester|இயந்திர|டிராக்டர்/i,
  tractor: /machin|tractor|இயந்திர|டிராக்டர்/i,
  pestic: /pestic|insectic|fungic|herbic|spray|மருந்து|பூச்சிக்கொல்லி/i,
  transport: /transport|lorry|freight|போக்குவரத்து|லாரி/i,
  lease: /lease|rent|குத்தகை/i,
  diesel: /diesel|fuel|டீசல்/i,
  water: /water|irrigat|நீர்|தண்ணீர்|பாசன/i,
};
const itemPattern = (item) => {
  const known = Object.keys(itemWords).find((key) => item.toLowerCase().includes(key));
  return known ? itemWords[known] : new RegExp(item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
};
const entryText = (e) => `${e.category || ""} ${e.note || ""}`;
const within = (row) => (e) => (!row.from || e.date >= row.from) && (!row.to || e.date <= row.to);
const newest = (a, b) => b.date.localeCompare(a.date);
async function diary(ctx) {
  const { row } = ctx,
    activity = row.activity === "expense" ? null : row.activity,
    kinds = activity === "planting" ? ["planting", "transplanting"] : activity ? [activity] : null,
    item = row.item && itemPattern(row.item),
    // Money paid for a product is an expense. It answers "when did I apply it?" only if no use is recorded.
    wanted = (e) =>
      (!kinds || kinds.includes(e.kind)) && (!item || item.test(entryText(e))) && within(row)(e),
    loose = (e) => item && item.test(entryText(e)) && within(row)(e);
  const seasons = await chosenSeasons(ctx, wanted);
  if (!seasons.length) return [];
  let rows = seasons
    .flatMap(live)
    .filter((e) => wanted(e) && (row.activity === "expense" || e.kind !== "expense"));
  if (!rows.length) rows = seasons.flatMap(live).filter(row.activity === "expense" ? wanted : loose);
  rows.sort(newest);
  const names = seasons.map((s) => s.name).join(", "),
    label = [
      [row.item, activity && eventNames[activity][0]].filter(Boolean).join(" ") || "field work",
      [row.item && tamilName(row.item), activity && eventNames[activity][1]].filter(Boolean).join(" ") ||
        "களப் பணி",
    ],
    period =
      row.from && row.from !== row.to
        ? [` from ${row.from} to ${row.to}`, ` (${row.from} முதல் ${row.to} வரை)`]
        : row.from
          ? [` on ${row.from}`, ` (${row.from})`]
          : ["", ""];
  if (!rows.length) {
    const near = seasons
      .flatMap(live)
      .filter((e) => (kinds ? kinds.includes(e.kind) : e.kind === "input"))
      .sort(newest);
    return [
      lead(
        `No ${label[0]} is recorded in ${names}${period[0]}.`,
        `${names} பருவத்தில்${period[1]} ${label[1]} பதிவு இல்லை.`,
        "Your farm diary",
        seasons[0].startDate,
      ),
      ...near.slice(0, 3).map(eventFact),
    ];
  }
  const entries = rows.slice(0, 12).map(eventFact);
  if (row.measure === "last") return leading(entries, 1);
  if (row.measure === "first") return leading([eventFact(rows.at(-1)), ...entries.slice(0, -1)], 1);
  if (["count", "total"].includes(row.measure)) {
    const units = new Set(rows.filter((e) => e.quantity).map((e) => e.unit)),
      amount =
        units.size === 1
          ? fixed(
              rows.reduce((n, e) => n + (e.quantity || 0), 0),
              2,
            )
          : null,
      total = amount
        ? [`, ${amount} ${[...units][0]} in all`, `; மொத்தம் ${amount} ${[...units][0]}`]
        : ["", ""];
    return [
      lead(
        `${names}: ${rows.length} ${label[0]} entr${rows.length === 1 ? "y" : "ies"}${period[0]}${total[0]}. Dates: ${rows.map((e) => e.date).join(", ")}.`,
        `${names}: ${label[1]} ${rows.length} பதிவுகள்${period[1]}${total[1]}. தேதிகள்: ${rows.map((e) => e.date).join(", ")}.`,
        "Your farm diary",
        rows[0].date,
      ),
      ...entries,
    ];
  }
  return leading(entries, 6);
}
const profitFact = (s, a) =>
  a.netMarginPaise === null
    ? lead(
        `${s.name}: recorded costs are ${rupees(a.expensePaise)} and recorded income is ${rupees(a.receiptPaise)}. Profit or loss is not stated, because these costs and income are not both marked complete.`,
        `${s.name}: பதிவான செலவு ${rupees(a.expensePaise)}; பதிவான வரவு ${rupees(a.receiptPaise)}. செலவும் வரவும் முழுமையானவை எனக் குறிக்கப்படாததால் லாபமா நட்டமா என்று கூற முடியாது.`,
        "Your farm accounts",
        s.startDate,
      )
    : lead(
        `${s.name}: recorded ${a.netMarginPaise < 0 ? "loss" : "profit"} ${rupees(Math.abs(a.netMarginPaise))} (income ${rupees(a.receiptPaise)}, costs ${rupees(a.expensePaise)}).`,
        `${s.name}: பதிவுகளின்படி ${a.netMarginPaise < 0 ? "நட்டம்" : "லாபம்"} ${rupees(Math.abs(a.netMarginPaise))} (வரவு ${rupees(a.receiptPaise)}, செலவு ${rupees(a.expensePaise)}).`,
        "Your farm accounts",
        s.startDate,
      );
async function accounts(ctx) {
  const { row } = ctx,
    money = (e) => e.amountPaise > 0 && within(row)(e),
    incoming = ["income", "sale_price"].includes(row.measure),
    has = incoming ? (e) => ["sale", "receipt"].includes(e.kind) && within(row)(e) : row.from ? money : null,
    seasons = await chosenSeasons(ctx, has);
  return seasons.slice(0, 4).flatMap((s) => {
    const a = summary(s),
      costs = live(s)
        .filter((e) => e.kind === "expense" && money(e))
        .sort((x, y) => y.amountPaise - x.amountPaise),
      sales = live(s)
        .filter((e) => ["sale", "receipt"].includes(e.kind) && money(e))
        .sort(newest),
      say = (en, ta, time = s.startDate) =>
        lead(`${s.name}: ${en}`, `${s.name}: ${ta}`, "Your farm accounts", time),
      groups = Object.entries(
        costs.reduce(
          (all, e) => ({
            ...all,
            [e.category || "other"]: (all[e.category || "other"] || 0) + e.amountPaise,
          }),
          {},
        ),
      ).sort((x, y) => y[1] - x[1]),
      evidence = [...costs, ...sales].slice(0, 8).map(eventFact);
    if (row.measure === "sale_price") {
      const kg = sales.reduce((n, e) => n + (e.quantity || 0), 0),
        got = sales.filter((e) => e.quantity).reduce((n, e) => n + e.amountPaise, 0);
      return kg
        ? [
            say(
              `${kg} kg sold for ${rupees(got)}, which is ${rupees(Math.round(got / kg))} per kg.`,
              `${kg} கிலோ ${rupees(got)} க்கு விற்கப்பட்டது; கிலோவுக்கு ${rupees(Math.round(got / kg))}.`,
              sales[0].date,
            ),
            ...sales.map(eventFact),
          ]
        : [say("no sale is recorded.", "விற்பனைப் பதிவு இல்லை.")];
    }
    if (row.measure === "income")
      return [
        say(
          sales.length
            ? `recorded income ${rupees(sales.reduce((n, e) => n + e.amountPaise, 0))}.`
            : "no income is recorded.",
          sales.length
            ? `பதிவான வரவு ${rupees(sales.reduce((n, e) => n + e.amountPaise, 0))}.`
            : "வரவுப் பதிவு இல்லை.",
        ),
        ...sales.map(eventFact),
      ];
    if (row.measure === "profit") return [profitFact(s, a), ...evidence];
    if (row.item) {
      const match = itemPattern(row.item),
        mine = costs.filter((e) => match.test(entryText(e))),
        // Urea is often entered only as "fertiliser", so the wider cost is shown beside the gap.
        wider =
          !mine.length && match !== itemWords.fertili && itemWords.fertili.test(row.item)
            ? costs.filter((e) => itemWords.fertili.test(entryText(e)))
            : [],
        paid = rupees(wider.reduce((n, e) => n + e.amountPaise, 0));
      return [
        mine.length
          ? say(
              `${rupees(mine.reduce((n, e) => n + e.amountPaise, 0))} recorded for ${row.item}, in ${mine.length} entr${mine.length === 1 ? "y" : "ies"}.`,
              `${mine[0].category || tamilName(row.item)} செலவாகப் பதிவானது ${rupees(mine.reduce((n, e) => n + e.amountPaise, 0))} (${mine.length} பதிவு).`,
              mine[0].date,
            )
          : say(`no cost is recorded for ${row.item}.`, `${tamilName(row.item)} செலவு எதுவும் பதிவாகவில்லை.`),
        ...(wider.length
          ? [
              say(
                `${paid} is recorded for fertiliser, which may include ${row.item}.`,
                `உரச் செலவாக ${paid} பதிவாகியுள்ளது; இதில் ${tamilName(row.item)} சேர்ந்திருக்கலாம்.`,
                wider[0].date,
              ),
            ]
          : []),
        ...(mine.length ? mine : costs).slice(0, 6).map(eventFact),
      ];
    }
    if (!costs.length) return [say("no costs are recorded.", "செலவுப் பதிவு இல்லை."), ...evidence];
    const total = costs.reduce((n, e) => n + e.amountPaise, 0),
      perKg = a.harvestKg ? rupees(Math.round(total / a.harvestKg)) : null,
      split = groups.map(([name, amount]) => `${name} ${rupees(amount)}`).join(", ");
    return [
      ...(row.measure === "largest"
        ? [
            say(
              `the largest recorded cost is ${groups[0][0]}, ${rupees(groups[0][1])}.`,
              `அதிகமாகப் பதிவான செலவு ${groups[0][0]}, ${rupees(groups[0][1])}.`,
            ),
          ]
        : []),
      say(
        `recorded costs ${rupees(total)} (${split}). Recorded income ${rupees(a.receiptPaise)}.${perKg ? ` That is ${perKg} of recorded cost for each kg harvested.` : ""}`,
        `பதிவான செலவு ${rupees(total)} (${split}). பதிவான வரவு ${rupees(a.receiptPaise)}.${perKg ? ` அறுவடையான ஒவ்வொரு கிலோவுக்கும் பதிவான செலவு ${perKg}.` : ""}`,
      ),
      ...evidence,
    ];
  });
}
async function seasonRecords(ctx) {
  const { row, farm } = ctx,
    past = (await tools.seasons({ farm })).filter((f) => f.source !== "Your farm diary");
  if (row.measure === "district_yield")
    return leading(past).concat(
      await tools.seasons({ farm }).then((r) => r.filter((f) => f.source === "Your farm diary")),
    );
  const picked = await chosenSeasons(
      row.measure === "compare" && !row.season ? { ...ctx, row: { ...row, season: "all" } } : ctx,
      (e) => e.kind === "harvest" && within(row)(e),
    ),
    reaped = (s) => live(s).some((e) => e.kind === "harvest");
  // A growing crop has no yield yet, so the last harvested season is what can be compared.
  if (["own_yield", "compare"].includes(row.measure) && !picked.some(reaped))
    picked.push(...(await seasonsOf(farm, 12)).filter(reaped).slice(0, 1));
  const rows = picked.slice(0, 4).map((s) => {
    const a = summary(s),
      yieldHa = a.harvestKg && a.areaHa ? Math.round(a.harvestKg / a.areaHa) : null,
      date = live(s)
        .filter((e) => e.kind === "harvest")
        .sort(newest)[0]?.date;
    if (!a.harvestKg)
      return lead(
        `${s.name}: no harvest is recorded yet.`,
        `${s.name}: அறுவடைப் பதிவு இன்னும் இல்லை.`,
        "Your farm diary",
        s.startDate,
      );
    const left = a.harvestKg - a.soldKg - a.lossKg;
    return lead(
      `${s.name}: ${a.harvestKg} kg harvested${date ? ` (${date})` : ""}${yieldHa ? `, ${yieldHa} kg per hectare as recorded` : ""}. ${a.soldKg} kg sold, ${a.lossKg} kg recorded as lost, ${left} kg not recorded as sold or lost.`,
      `${s.name}: அறுவடை ${a.harvestKg} கிலோ${date ? ` (${date})` : ""}${yieldHa ? `; பதிவின்படி ஹெக்டேருக்கு ${yieldHa} கிலோ` : ""}. விற்றது ${a.soldKg} கிலோ, இழப்பு ${a.lossKg} கிலோ, விற்காமல் மீதி ${left} கிலோ.`,
      "Your farm diary",
      date || s.startDate,
    );
  });
  return [...rows, ...(["own_yield", "compare"].includes(row.measure) ? leading(past) : past)];
}
/* ---- Soil, crop choice, field ---- */
const nutrients = {
  nitrogen: ["nitrogenKgHa", "nitrogen", "தழைச்சத்து", "kg/ha"],
  phosphorus: ["phosphorusKgHa", "phosphorus", "மணிச்சத்து", "kg/ha"],
  potassium: ["potassiumKgHa", "potassium", "சாம்பல்சத்து", "kg/ha"],
  organic_carbon: ["organicCarbonPct", "organic carbon", "கரிமச்சத்து", "%"],
  salinity: ["ecDsM", "salinity (EC)", "உப்புத்தன்மை (EC)", "dS/m"],
};
/** The published pH limits of a crop, as the crop comparison uses them. */
function phLimits(crop) {
  const reference = require("../data/crop-requirements.json"),
    found = reference.crops.find((c) => c.key === normalizeCrop(guideCrop(crop)));
  if (!found) return [];
  const [low, from, to, high] = found.ph;
  return [
    lead(
      `Published soil pH limits for ${found.key}: best from ${from} to ${to}; it can grow from ${low} to ${high}. Below 7 is acidic.`,
      `${found.tamil} பயிருக்கு வெளியிடப்பட்ட மண் pH வரம்பு: ${from} முதல் ${to} வரை மிகவும் ஏற்றது; ${low} முதல் ${high} வரை வளரும். 7க்குக் கீழ் அமிலத்தன்மை.`,
      reference.source,
      null,
      reference.source_url,
    ),
  ];
}
async function soil(ctx) {
  const { farm, row } = ctx,
    rows = await tools.soil(ctx);
  if (row.measure === "ph" && rows.length)
    return [...leading(rows.slice(0, 1), 1), ...phLimits(row.crop || farm.cropType), ...rows.slice(1)];
  if (["summary", "compare", "ph", "last"].includes(row.measure)) return leading(rows, rows.length);
  if (row.measure === "lime")
    return [
      ...leading(rows, 1),
      lead(
        "Whether to add lime, and how much, is not worked out here. Ask the soil laboratory or your agriculture officer, and show them this result.",
        "சுண்ணாம்பு இட வேண்டுமா, எவ்வளவு என்பது இங்கு கணக்கிடப்படுவதில்லை. இந்த முடிவைக் காட்டி மண் ஆய்வகத்தையோ வேளாண் அலுவலரையோ கேட்கவும்.",
        "Your soil report",
      ),
      ...rows.slice(1),
    ];
  const [field, en, ta, unit] = nutrients[row.measure] || [
      null,
      row.item || "that nutrient",
      row.item ? tamilName(row.item) : "அந்தச் சத்து",
      "",
    ],
    test =
      field &&
      (await require("./planning").soilEvidence(farm)).tests.find(
        (t) => !t.voidedAt && Number.isFinite(t[field]),
      );
  if (test) {
    const rating = { low: ["low", "குறைவு"], medium: ["medium", "நடுத்தரம்"], high: ["high", "அதிகம்"] }[
      test.ratings?.[field]
    ];
    return [
      lead(
        `Your soil test of ${test.sampleDate} gives ${en} ${test[field]} ${unit}${rating ? `, rated ${rating[0]}` : ""}.`,
        `${test.sampleDate} மண் பரிசோதனையில் ${ta} ${test[field]} ${unit}${rating ? `; மதிப்பீடு: ${rating[1]}` : ""}.`,
        "Your soil report",
        test.sampleDate,
      ),
      ...rows,
    ];
  }
  return [
    lead(
      `Your soil records do not include ${en}. A soil laboratory can test for it.`,
      `உங்கள் மண் பதிவுகளில் ${ta} அளவு இல்லை. மண் ஆய்வகத்தில் பரிசோதிக்கலாம்.`,
      "Your soil report",
    ),
    ...rows,
  ];
}
const monthName = (n, locale) =>
  new Date(Date.UTC(2026, n - 1, 1)).toLocaleString(locale, { month: "long", timeZone: "UTC" });
async function cropChoice(ctx) {
  if (ctx.row.measure === "window")
    return [
      lead(
        "I do not have the published sowing or transplanting dates here. They are in the crop calendar under Crop planning. Ask your agriculture officer about this year's water release and your variety.",
        "விதைப்பு அல்லது நடவுக்கான வெளியிடப்பட்ட தேதிகள் என்னிடம் இல்லை. பயிர்த் திட்டமிடல் பக்கத்திலுள்ள பயிர் நாட்காட்டியில் அவை உள்ளன. இந்த ஆண்டின் நீர்த் திறப்பையும் உங்கள் ரகத்தையும் பற்றி வேளாண் அலுவலரிடம் கேளுங்கள்.",
        "Crop calendar",
      ),
    ];
  const { row, product, farm } = ctx,
    month = row.month || Number(indianDate().slice(5, 7)),
    subject = product ? { ...farm, cropType: guideCrop(product) } : farm,
    question = `sow in ${monthName(month, "en")}`.replace("May", "during May");
  const rows = await tools.suitability({ farm: subject, product, question });
  if (!rows.length && product)
    return [
      lead(
        `There are no published climate limits here for ${product}, so it cannot be compared.`,
        `${tamilName(product)} பயிருக்கான வெளியிடப்பட்ட காலநிலை வரம்புகள் இங்கு இல்லை; அதனால் ஒப்பிட முடியாது.`,
        "FAO EcoCrop + NASA POWER",
      ),
    ];
  if (product || row.measure !== "rain_only") return leading(rows);
  const dry = await suitability(farm, { sowingMonth: month, irrigated: false });
  if (dry.status !== "available") throw new Error("unavailable");
  const best = dry.crops.slice(0, 4);
  return [
    lead(
      `On average rain alone, sown in ${monthName(month, "en-IN")}, the closest matches are ${best.map((c) => `${c.key} (${c.score} of 100)`).join(", ")}. This compares climate and soil limits; it is not a yield forecast.`,
      `${monthName(month, "ta-IN")} விதைப்பில், சராசரி மழையை மட்டும் நம்பினால் நெருங்கிப் பொருந்துபவை: ${best.map((c) => `${c.tamil} (100க்கு ${c.score})`).join(", ")}. இது காலநிலை, மண் ஒப்பீடு; விளைச்சல் கணிப்பு அல்ல.`,
      "FAO EcoCrop + NASA POWER",
      dry.reference.retrieved_on || null,
    ),
    ...rows,
  ];
}
/** Which part of the field to look at. The map holds the place; words here give only what was measured. */
async function greenness(ctx) {
  if (ctx.row.measure !== "where") return tools.satellite(ctx);
  const rows = await require("../models/SatellitePreview")
      .find({ farmId: ctx.farm._id })
      .select("metadata.acquired_at metadata.indices.NDVI metadata.provider")
      .sort({ "metadata.acquired_at": -1 })
      .limit(40)
      .lean(),
    seen = rows.find(({ metadata: { indices } }) => {
      const n = indices?.NDVI;
      return n?.valid_coverage >= 0.5 && n.valid_pixels >= 30 && n.p10 != null && n.p90 != null;
    })?.metadata;
  if (!seen)
    return [
      lead(
        "No saved image shows enough of this field to compare its parts. Walk the field and look for shorter or paler plants.",
        "வயலின் பகுதிகளை ஒப்பிடப் போதுமான படம் எதுவும் இல்லை. வயலில் நடந்து, குட்டையான அல்லது வெளிறிய செடிகளைப் பாருங்கள்.",
        "Stored satellite observations",
      ),
    ];
  const { p10, p90 } = seen.indices.NDVI,
    on = indianDate(new Date(seen.acquired_at)),
    span = [fixed(p10, 2), fixed(p90, 2)];
  return [
    p90 - p10 < 0.1
      ? lead(
          `On ${on} the field looked even: most of it had greenness (NDVI) from ${span[0]} to ${span[1]}. No part stands out.`,
          `${on} அன்று வயல் சீராகத் தெரிந்தது: பெரும்பாலான பகுதியின் பசுமை (NDVI) ${span[0]} முதல் ${span[1]} வரை. தனியாகத் தெரியும் பகுதி இல்லை.`,
          seen.provider,
          on,
        )
      : lead(
          `On ${on} greenness (NDVI) ran from ${span[0]} to ${span[1]} across the field. The palest third is marked on the “Where to look” map on your dashboard. Walk there first. The image cannot tell the cause.`,
          `${on} அன்று வயலின் பசுமை (NDVI) ${span[0]} முதல் ${span[1]} வரை இருந்தது. மிக வெளிறிய மூன்றில் ஒரு பகுதி முகப்பிலுள்ள “எங்கு பார்க்க வேண்டும்” வரைபடத்தில் குறிக்கப்பட்டுள்ளது. முதலில் அங்கு செல்லுங்கள். காரணத்தைப் படம் சொல்லாது.`,
          seen.provider,
          on,
        ),
  ];
}
const hectares = (farm) => (farm.areaUnit && farm.areaUnit !== "hectares" ? null : farm.area);
async function field({ farm }) {
  const ha = hectares(farm);
  if (!Number.isFinite(ha)) return leading(await tools.farm({ farm }));
  return [
    lead(
      `${farm.farmName}: ${farm.cropType || "no crop"} on ${fixed(ha, 2)} hectares, about ${fixed(ha * ACRES, 2)} acres${farm.district ? ", in " + farm.district : ""}.`,
      `${farm.farmName}: ${farm.cropType || "பயிர் பதிவு இல்லை"}, ${fixed(ha, 2)} ஹெக்டேர், சுமார் ${fixed(ha * ACRES, 2)} ஏக்கர்${farm.district ? ", " + tamilDistrict(farm.district) : ""}.`,
      "Your farm record",
    ),
  ];
}
async function pests(ctx) {
  const rows = await tools.pests({
      farm: ctx.product ? { ...ctx.farm, cropType: guideCrop(ctx.product) } : ctx.farm,
    }),
    names = (ctx.row.item || "")
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length > 3),
    named = rows.filter((f) => names.some((w) => f.en.split(":")[0].toLowerCase().includes(w)));
  return named.length ? [...leading(named), ...rows.filter((f) => !named.includes(f))] : rows;
}
const schemeWords = {
  insurance: "insurance",
  irrigation: "irrigation",
  credit: "credit loan",
  income: "pm-kisan income",
  machinery: "machinery tractor",
};
const own = {
  weather,
  diary,
  accounts,
  seasons: seasonRecords,
  soil,
  suitability: cropChoice,
  satellite: greenness,
  farm: field,
  pests,
  schemes: ({ row, question }) => tools.schemes({ question: schemeWords[row.item] || question }),
  market: async ({ farm, product, row }) => {
    const named = product || (farm?.cropType && saleName(farm.cropType)),
      ranked =
        named &&
        ["highest", "lowest"].includes(row.measure) &&
        (await rankedPrices(named, row.measure === "lowest"));
    return ranked || tools.market({ farm, product, district: row.district, day: row.from, question: "" });
  },
  storage: ({ farm, product }) =>
    tools.storage({ farm: product ? { ...farm, cropType: guideCrop(product) } : farm }),
};
/* ---- Sums ---- */
async function recordNumbers(ctx, lookups) {
  const about = lookups.find((l) => ["accounts", "seasons", "diary"].includes(l.tool)) || { season: null },
    [s] = ctx.farm
      ? await chosenSeasons(
          { ...ctx, row: about },
          about.tool === "seasons" ? (e) => e.kind === "harvest" : null,
        )
      : [],
    a = s && summary(s),
    ha = ctx.farm && hectares(ctx.farm);
  return {
    season: s?.name || null,
    values: {
      ...(Number.isFinite(ha) ? { area_ha: ha, area_acres: ha * ACRES } : {}),
      ...(a
        ? {
            costs: a.expensePaise / 100,
            income: a.receiptPaise / 100,
            sale_income:
              live(s)
                .filter((e) => e.kind === "sale")
                .reduce((n, e) => n + (e.amountPaise || 0), 0) / 100,
            harvest_kg: a.harvestKg,
            sold_kg: a.soldKg,
            lost_kg: a.lossKg,
          }
        : {}),
    },
  };
}
const unitText = {
  rupees: ["", ""],
  rupees_per_kg: [" per kg", " (ஒரு கிலோவுக்கு)"],
  rupees_per_hectare: [" per hectare", " (ஒரு ஹெக்டேருக்கு)"],
  rupees_per_acre: [" per acre", " (ஒரு ஏக்கருக்கு)"],
  kg: [" kg", " கிலோ"],
  kg_per_hectare: [" kg per hectare", " கிலோ (ஒரு ஹெக்டேருக்கு)"],
  days: [" days", " நாட்கள்"],
  hectares: [" hectares", " ஹெக்டேர்"],
  acres: [" acres", " ஏக்கர்"],
  mm: [" mm", " மி.மீ."],
  percent: ["%", "%"],
  count: ["", ""],
  none: ["", ""],
};
/** A sum shown with every number it used, so the farmer can check it. */
function sumFact({ expression, unit }, values, given, season = null) {
  const done = evaluate(expression, values, given);
  if (!done) return null;
  const number = (v) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 }),
    shown = done.tokens
      .map(
        (t) =>
          ({ "*": "×", "/": "÷", "-": "−" })[t] ||
          (Object.hasOwn(values, t) ? number(values[t]) : /^\d/.test(t) ? number(Number(t)) : t),
      )
      .join(" ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")"),
    result = (unit.startsWith("rupees") ? "₹" : "") + number(done.result),
    records = done.tokens.some((t) => Object.hasOwn(values, t)),
    from = records && season ? [`${season}: `, `${season}: `] : ["", ""];
  return lead(
    `${from[0]}${shown} = ${result}${unitText[unit][0]}.`,
    `${from[1]}${shown} = ${result}${unitText[unit][1]}.`,
    records ? "Your farm accounts" : "Calculated from your question",
  );
}
const cropTools = new Set(["market", "pests", "storage", "suitability"]),
  farmless = new Set(["tasks", "meetings", "schemes", "alerts"]);
/** Whether a named crop is simply the field's own crop under another name. */
const isOwn = (crop, farm) =>
  Boolean(farm) &&
  [normalizeCrop(farm.cropType), guideCrop(saleName(farm.cropType))].includes(guideCrop(crop));
/** Runs every lookup of a plan. A failed source is reported and never hides the others. */
async function gather(plan, ctx, run = own) {
  const usable = plan.lookups.filter(
    (l) => ctx.farm || farmless.has(l.tool) || (l.crop && cropTools.has(l.tool) && l.tool !== "suitability"),
  );
  const results = await Promise.all(
    usable.map(async (row) => {
      const product = row.crop && cropTools.has(row.tool) && !isOwn(row.crop, ctx.farm) ? row.crop : null;
      try {
        const facts = await (run[row.tool] || tools[row.tool])({
          ...ctx,
          row,
          product,
          question: plan.question,
        });
        // The other record types answer whole, so their own first lines lead.
        return { tool: row.tool, product, facts: facts.some((f) => f.direct) ? facts : leading(facts, 4) };
      } catch {
        return { tool: row.tool, product, failed: true, facts: [] };
      }
    }),
  );
  return { results, needsFarm: plan.lookups.length > 0 && !usable.length };
}
module.exports = { gather, recordNumbers, sumFact };
