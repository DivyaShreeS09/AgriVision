const { storeCommodityPage } = require("../services/commodityStorage");
const router = require("express").Router();
const { z, validate } = require("../middleware/validation");
const CommodityPrice = require("../models/CommodityPrice");
const { historicalForecast } = require("../services/commodityForecast");
const { intelligence } = require("../services/intelligenceService");
const { indianDate } = require("../services/localDates");

const { productName, districtName, officialDistrict } = require("../services/marketNames");

const label = z.string().trim().min(1).max(100);
const filters = z
  .object({
    state: label.default("Tamil Nadu"),
    commodity: label.optional(),
    district: label.optional(),
    market: label.optional(),
    variety: label.optional(),
    grade: label.optional(),
  })
  .strict();

const dateFilter = z.iso.date().refine((value) => value <= indianDate(), "Future dates are not supported");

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

const historyFilters = filters.extend({
  date: dateFilter.optional(),
});

const ingestion = historyFilters.extend({
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

const present = (row) => ({
  ...row,
  official_district: officialDistrict(row.district),
  modal_inr_per_kg: row.modal_price / 100,
  min_inr_per_kg: row.min_price / 100,
  max_inr_per_kg: row.max_price / 100,
});

function databaseFilters(query) {
  const { date, offset, commodity, district, ...rest } = query;
  return {
    ...rest,
    ...(commodity ? { commodity: { $in: [commodity, productName(commodity)] } } : {}),
    ...(district ? { district: { $in: [district, districtName(district)] } } : {}),
    ...(date ? { observed_date: date } : {}),
  };
}

function savedResponse(rows, mode = "saved") {
  const sources = [...new Set(rows.map((row) => row.source || "Source not recorded"))];

  return {
    status: rows.length ? "available" : "unavailable",
    mode,
    unit: "INR/quintal",
    source: sources.length === 1 ? sources[0] : "Saved market observations",
    sources,
    records: rows.map(present),
    latest_reported_date: rows[0]?.observed_date ?? null,
    next_offset: null,
    ...(rows.length
      ? {}
      : {
          reason: "No matching prices have been stored.",
        }),
  };
}

async function savedRows(query) {
  return CommodityPrice.find(databaseFilters(query)).sort({ observed_date: -1 }).limit(500).lean();
}

router.get("/prices", validate(ingestion, "query"), async (req, res, next) => {
  try {
    const query = req.validated.query;
    const { state, commodity, district, date, offset } = query;

    const search = new URLSearchParams({
      state,
      ...(commodity ? { crop: productName(commodity) } : {}),
      ...(district ? { district: districtName(district) } : {}),
      ...(date ? { date } : {}),
      ...(offset ? { offset: String(offset) } : {}),
    });

    let upstream;

    try {
      upstream = await intelligence("/commodity?" + search);
    } catch {
      upstream = {
        status: "unavailable",
        reason: "Commodity provider could not be reached",
      };
    }

    if (upstream.status !== "available") {
      const rows = await savedRows(query);

      if (!rows.length) {
        return res.json({
          success: true,
          data: upstream,
        });
      }

      return res.json({
        success: true,
        data: {
          ...savedResponse(rows, "saved_fallback"),
          warning: "Live provider unavailable. Showing saved observations.",
        },
      });
    }

    if (upstream.unit !== "INR/quintal") {
      return res.status(502).json({
        success: false,
        message: "Unexpected wholesale price unit",
      });
    }

    const parsed = z.array(record).max(100).safeParse(upstream.records);

    if (!parsed.success) {
      return res.status(502).json({
        success: false,
        message: "Invalid wholesale price response",
      });
    }

    const { records, metadata, retrievedAt } = await storeCommodityPage(upstream, query);

    const { market, variety, grade } = query;

    const shown = records.filter(
      (row) =>
        (!market || row.market === market) &&
        (!variety || row.variety === variety) &&
        (!grade || row.grade === grade),
    );

    res.json({
      success: true,
      data: {
        ...upstream,
        mode: "provider",
        status: shown.length ? "available" : "unavailable",
        records: shown.map((row) => present({ ...row, ...metadata, retrievedAt })),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/history", validate(historyFilters, "query"), async (req, res, next) => {
  try {
    const rows = await savedRows(req.validated.query);

    res.json({
      success: true,
      data: savedResponse(rows),
    });
  } catch (error) {
    next(error);
  }
});

const comparison = z
  .object({
    state: label,
    commodity: label,
    variety: label,
    grade: label,
    date: dateFilter,
  })
  .strict();

router.get("/compare", validate(comparison, "query"), async (req, res, next) => {
  try {
    const { date, ...series } = req.validated.query;

    const rows = await CommodityPrice.find({
      ...series,
      observed_date: date,
    })
      .sort({ district: 1, market: 1 })
      .limit(100)
      .lean();

    res.json({
      success: true,
      data: savedResponse(rows),
    });
  } catch (error) {
    next(error);
  }
});

const exactSeries = z
  .object({
    state: label,
    commodity: label,
    variety: label,
    grade: label,
    district: label,
    market: label,
  })
  .strict();

router.get("/forecast", validate(exactSeries, "query"), async (req, res, next) => {
  try {
    const rows = await CommodityPrice.find(req.validated.query).sort({ observed_date: -1 }).limit(500).lean();

    res.json({
      success: true,
      data: historicalForecast(rows),
    });
  } catch (error) {
    next(error);
  }
});

const catalogueQuery = z
  .object({
    state: label.default("Tamil Nadu"),
  })
  .strict();

router.get("/catalogue", validate(catalogueQuery, "query"), async (req, res, next) => {
  try {
    const { state } = req.validated.query;
    let upstream;

    try {
      upstream = await intelligence("/commodity/catalogue?" + new URLSearchParams({ state }));
    } catch {
      upstream = { status: "unavailable" };
    }

    if (upstream.status === "available") {
      const parsed = z.array(label).max(2000).safeParse(upstream.commodities);

      if (!parsed.success) {
        return res.status(502).json({
          success: false,
          message: "Invalid commodity catalogue",
        });
      }

      const commodities = [...new Set(parsed.data)].sort((a, b) => a.localeCompare(b));

      return res.json({
        success: true,
        data: {
          ...upstream,
          mode: "provider",
          commodities,
          count: commodities.length,
        },
      });
    }

    const commodities = (await CommodityPrice.distinct("commodity", { state })).sort((a, b) =>
      a.localeCompare(b),
    );

    res.json({
      success: true,
      data: {
        status: commodities.length ? "available" : "unavailable",
        state,
        mode: "saved_fallback",
        commodities,
        count: commodities.length,
        source: "Saved market observations",
        warning: "Live catalogue unavailable. Showing previously stored commodities.",
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/statistics", validate(exactSeries, "query"), async (req, res, next) => {
  try {
    const { marketAnalytics } = require("../services/commodityAnalytics");

    const rows = await CommodityPrice.find(req.validated.query).sort({ observed_date: -1 }).limit(500).lean();

    res.json({
      success: true,
      data: {
        ...marketAnalytics(rows),
        observation_limit: 500,
        limit_reached: rows.length === 500,
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
