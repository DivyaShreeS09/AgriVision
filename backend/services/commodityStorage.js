const { z } = require("../middleware/validation");
const CommodityPrice = require("../models/CommodityPrice");
const { indianDate } = require("./localDates");

const { productName, districtName } = require("./marketNames");

const label = z.string().trim().min(1).max(100);
const price = z.number().nonnegative().max(100000000);

const record = z
  .object({
    state: label,
    district: label,
    market: label,
    commodity: label,
    variety: label,
    grade: label.default("Unspecified"),
    observed_date: z.iso.date(),
    min_price: price,
    modal_price: price,
    max_price: price,
  })
  .strict()
  .refine((row) => row.min_price <= row.modal_price && row.modal_price <= row.max_price);

const provenanceFields = [
  "source",
  "source_url",
  "license",
  "attribution",
  "source_version",
  "provider_retrieved_at",
];

function provenance(upstream) {
  return Object.fromEntries(
    provenanceFields
      .filter((key) => typeof upstream[key] === "string" && upstream[key].length <= 2000)
      .map((key) => [key, upstream[key]]),
  );
}

async function storeCommodityPage(upstream, query, retrievedAt = new Date()) {
  const { state, commodity, district, date } = query;

  if (upstream.status !== "available") {
    throw new Error("Provider observations unavailable");
  }

  if (upstream.unit !== "INR/quintal") {
    throw new Error("Unexpected wholesale price unit");
  }

  const parsed = z.array(record).max(100).safeParse(upstream.records);

  if (!parsed.success) {
    throw new Error("Invalid wholesale price response");
  }

  const today = indianDate(retrievedAt);

  const records = parsed.data.filter(
    (row) =>
      row.observed_date <= today &&
      row.state.toLowerCase() === state.toLowerCase() &&
      (!commodity || productName(row.commodity).toLowerCase() === productName(commodity).toLowerCase()) &&
      (!district || districtName(row.district).toLowerCase() === districtName(district).toLowerCase()) &&
      (!date || row.observed_date === date),
  );

  const metadata = provenance(upstream);
  const providerTime = new Date(metadata.provider_retrieved_at || retrievedAt);
  if (!Number.isFinite(+providerTime) || +providerTime > +retrievedAt + 1000)
    throw new Error("Invalid original provider retrieval timestamp");
  let ingestion;
  if (require("mongoose").connection.readyState === 1) {
    const scope = Object.fromEntries(
      Object.entries(query)
        .filter(([, value]) => value !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    );
    const bytes = Buffer.from(
      JSON.stringify({
        scope,
        unit: "INR/quintal",
        records: [...records].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      }),
    );
    ingestion = await require("./datasetIngestion").registerManifest(
      "agmarknet",
      {
        source_url: metadata.source_url || "https://agmarknet.gov.in/",
        license: metadata.license || "Unverified",
        source_version: metadata.source_version,
        normalized_sha256: require("node:crypto").createHash("sha256").update(bytes).digest("hex"),
        record_count: records.length,
        districts: [...new Set(records.map((r) => r.district))],
        years: [...new Set(records.map((r) => Number(r.observed_date.slice(0, 4))))],
        retrieved_at: providerTime.toISOString(),
        source_units: { price: "INR/quintal" },
      },
      bytes,
    );
    await require("../models/DatasetIngestion").updateOne(
      { _id: ingestion._id, "checkpoint.status": { $ne: "complete" } },
      {
        $set: {
          "checkpoint.status": "writing",
          "checkpoint.scope": scope,
          ...(upstream.persistence?.request_hash
            ? {
                "checkpoint.cache_request_hash": upstream.persistence.request_hash,
                "checkpoint.cache_payload_checksum": upstream.persistence.checksum,
              }
            : {}),
        },
      },
    );
  }

  await CommodityPrice.init();

  if (records.length) {
    await CommodityPrice.bulkWrite(
      records.map((row) => {
        const { min_price, modal_price, max_price, ...series } = row;

        return {
          updateOne: {
            filter: series,
            update: {
              $set: {
                min_price,
                modal_price,
                max_price,
                retrievedAt: providerTime,
                persistedAt: retrievedAt,
                ...(ingestion ? { ingestionId: ingestion._id } : {}),
                ...metadata,
              },
              $unset: Object.fromEntries(
                provenanceFields.filter((key) => !(key in metadata)).map((key) => [key, ""]),
              ),
            },
            upsert: true,
          },
        };
      }),
    );
  }

  if (ingestion)
    await require("../models/DatasetIngestion").updateOne(
      { _id: ingestion._id },
      {
        $set: {
          "checkpoint.status": "complete",
          "checkpoint.next_offset": upstream.next_offset ?? null,
          "checkpoint.completed_at": new Date(),
          "checkpoint.observation_dates": [...new Set(records.map((r) => r.observed_date))].sort(),
        },
      },
    );
  return { records, metadata, retrievedAt: providerTime };
}

module.exports = { storeCommodityPage, record };
