require("dotenv").config({
  path: require("path").join(__dirname, "../.env"),
  quiet: true
});

const mongoose = require("mongoose");
const CommodityPrice = require("../models/CommodityPrice");
const { intelligence } = require("../services/intelligenceService");
const { storeCommodityPage } = require("../services/commodityStorage");
const { historicalForecast } = require("../services/commodityForecast");

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const DAY = 86400000;

async function main() {
  const [
    state = "Tamil Nadu",
    district = "Chengalpet",
    commodity = "Tomato",
    requestedDays = "30"
  ] = process.argv.slice(2);

  const days = Number(requestedDays);

  if (!Number.isInteger(days) || days < 1 || days > 30) {
    throw new Error("Historical window must be between 1 and 30 days.");
  }

  if ([state, district, commodity].some(
    value => !value.trim() || value.length > 100
  )) {
    throw new Error("Invalid market filters.");
  }

  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is not configured.");
  }

  const database = new URL(process.env.MONGO_URI);

  if (
    database.protocol !== "mongodb:" ||
    !["127.0.0.1", "localhost"].includes(database.hostname) ||
    database.pathname !== "/agrisphere"
  ) {
    throw new Error("This utility is restricted to the local AgriSphere database.");
  }

  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 5000
  });

  const stats = {
    requestedDays: days,
    completedDays: 0,
    noReports: 0,
    unavailableDays: 0,
    incompleteDays: 0,
    processedObservations: 0
  };

  let consecutiveFailures = 0;
  const indiaToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());

  const start = Date.parse(indiaToday + "T00:00:00Z");

  for (let ago = 1; ago <= days; ago++) {
    const date = new Date(start - ago * DAY)
      .toISOString().slice(0, 10);

    const query = { state, district, commodity, date };

    let offset = 0;
    let count = 0;
    let complete = false;

    try {
      for (let page = 0; page < 10; page++) {
        const search = new URLSearchParams({
          state,
          district,
          crop: commodity,
          date,
          offset: String(offset)
        });

        const upstream = await intelligence("/commodity?" + search);

        if (upstream.status !== "available") {
          if (
            page === 0 &&
            Array.isArray(upstream.records) &&
            upstream.records.length === 0 &&
            upstream.unit === "INR/quintal"
          ) {
            complete = true;
            break;
          }

          throw new Error("Provider unavailable or response incomplete.");
        }

        const saved = await storeCommodityPage(upstream, query);

        count += saved.records.length;
        stats.processedObservations += saved.records.length;

        if (upstream.next_offset == null) {
          complete = !upstream.truncated;
          break;
        }

        if (
          !Number.isInteger(upstream.next_offset) ||
          upstream.next_offset <= offset ||
          upstream.next_offset >= 1000
        ) {
          throw new Error("Invalid provider pagination.");
        }

        offset = upstream.next_offset;
        await sleep(2000);
      }

      if (!complete) {
        stats.incompleteDays++;
        consecutiveFailures++;
        console.log(date, "INCOMPLETE", count);
      } else if (count === 0) {
        stats.noReports++;
        consecutiveFailures = 0;
        console.log(date, "NO REPORTS");
      } else {
        stats.completedDays++;
        consecutiveFailures = 0;
        console.log(date, "PROCESSED", count);
      }
    } catch (error) {
      stats.unavailableDays++;
      consecutiveFailures++;
      console.log(date, "UNAVAILABLE", error.message);
    }

    if (consecutiveFailures >= 3) {
      console.log("Stopped after three consecutive failures.");
      break;
    }

    await sleep(2000);
  }

  console.log("\n========== INGESTION SUMMARY ==========");
  console.log(JSON.stringify(stats, null, 2));

  const rows = await CommodityPrice.find({
    state, district, commodity
  }).sort({ observed_date: 1 }).lean();

  const groups = new Map();

  for (const row of rows) {
    const key = JSON.stringify([
      row.state,
      row.district,
      row.market,
      row.commodity,
      row.variety,
      row.grade
    ]);

    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  console.log("\nStored unique observations:", rows.length);
  console.log("Distinct market series:", groups.size);

  let eligible = 0;

  for (const [key, observations] of groups) {
    const result = historicalForecast(observations);

    if (result.status === "available") eligible++;

    console.log(JSON.stringify({
      series: JSON.parse(key),
      reportedDates: observations.length,
      first: observations[0].observed_date,
      last: observations.at(-1).observed_date,
      forecast: result
    }));
  }

  console.log("\nForecast-eligible series:", eligible);

  const accountedDays =
    stats.completedDays +
    stats.noReports +
    stats.unavailableDays +
    stats.incompleteDays;

  if (
    stats.unavailableDays > 0 ||
    stats.incompleteDays > 0 ||
    accountedDays !== stats.requestedDays
  ) {
    process.exitCode = 1;
  }
}

main()
  .catch(error => {
    console.error("Backfill failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
