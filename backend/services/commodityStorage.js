const { z } = require("../middleware/validation");
const CommodityPrice = require("../models/CommodityPrice");
const { indianDate } = require("./localDates");

const label = z.string().trim().min(1).max(100);
const price = z.number().nonnegative().max(100000000);

const record = z.object({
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
}).strict().refine(
  row => row.min_price <= row.modal_price &&
         row.modal_price <= row.max_price
);

const provenanceFields = [
  "source", "source_url", "license",
  "attribution", "source_version",
  "provider_retrieved_at",
];

function provenance(upstream) {
  return Object.fromEntries(
    provenanceFields
      .filter(key =>
        typeof upstream[key] === "string" &&
        upstream[key].length <= 2000
      )
      .map(key => [key, upstream[key]])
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

    const records = parsed.data.filter(row =>
      row.observed_date <= today &&
      row.state.toLowerCase() === state.toLowerCase() &&
      (!commodity || row.commodity.toLowerCase() === commodity.toLowerCase()) &&
      (!district || row.district.toLowerCase() === district.toLowerCase()) &&
      (!date || row.observed_date === date)
    );

    const metadata = provenance(upstream);

    await CommodityPrice.init();

    if (records.length) {
      await CommodityPrice.bulkWrite(records.map(row => {
        const { min_price, modal_price, max_price, ...series } = row;

        return {
          updateOne: {
            filter: series,
            update: {
              $set: {
                min_price,
                modal_price,
                max_price,
                retrievedAt,
                ...metadata,
              },
              $unset: Object.fromEntries(
                provenanceFields
                  .filter(key => !(key in metadata))
                  .map(key => [key, ""])
              ),
            },
            upsert: true,
          },
        };
      }));
    }


    return { records, metadata, retrievedAt };
}

module.exports = { storeCommodityPage };
