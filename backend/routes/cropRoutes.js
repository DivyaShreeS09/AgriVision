const CropProfile = require("../models/CropProfile");
const { recordEvent, recordSignals } = require("../services/farmEvidenceEvents");
const { indianDate } = require("../services/localDates");
const { validDate, normalizeCrop, CROPS } = require("../services/cropWater");

const { assessCropWater } = require("../services/cropIntelligence");

const { z, validate } = require("../middleware/validation");

const { environmentalOutlook } = require("../services/environmentalOutlook");

const { intelligence } = require("../services/intelligenceService");

const { validateFarm, weatherAssessment } = require("../services/farmAssessment");

const { satelliteEvidence, combineEvidence } = require("../services/satelliteEvidence");

function registerCropRoutes(router) {
  router.get("/:id/crop-profile", async (req, res, next) => {
    try {
      const profile = await CropProfile.findOne({
        farmId: req.farm._id,
      }).lean();

      res.json({
        success: true,
        data: {
          profile,
          crop: req.farm.cropType,
          floodedRiceOption: normalizeCrop(req.farm.cropType) === "rice",
          supported:
            Object.hasOwn(CROPS, normalizeCrop(req.farm.cropType)) ||
            (normalizeCrop(req.farm.cropType) === "rice" && profile?.floodedRiceReference === true),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.put(
    "/:id/crop-profile",
    validate(
      z
        .object({
          plantingDate: z.iso.date(),
          stageDurations: z.array(z.number().int().min(1).max(365)).length(4),
          variety: z.string().trim().max(100).default(""),
          floodedRiceReference: z.boolean().optional(),
        })
        .strict(),
    ),
    async (req, res, next) => {
      try {
        const body = req.validated.body;
        const today = indianDate();

        if (
          (body.floodedRiceReference === true && normalizeCrop(req.farm.cropType) !== "rice") ||
          !validDate(body.plantingDate) ||
          body.plantingDate > today ||
          body.stageDurations.reduce((a, b) => a + b, 0) > 550
        )
          return res.status(400).json({
            success: false,
            message: "Invalid planting date or crop duration.",
          });

        await CropProfile.init();

        const profile = await CropProfile.findOneAndUpdate(
          { farmId: req.farm._id },
          {
            $set: {
              ...body,
              crop: req.farm.cropType,
              source: "farmer_confirmed",
            },
          },
          {
            upsert: true,
            returnDocument: "after",
            runValidators: true,
          },
        );

        await recordEvent(
          req.farm._id,
          "planting",
          [
            profile.crop,
            profile.plantingDate,
            profile.stageDurations,
            profile.variety,
            profile.floodedRiceReference === true,
          ],
          profile.updatedAt,
        );
        res.json({ success: true, data: profile });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/:id/environmental-outlook", async (req, res, next) => {
    try {
      const error = validateFarm(req.farm);

      if (error)
        return res.json({
          success: true,
          data: { status: "unavailable", reason: error },
        });

      const [longitude, latitude] = req.farm.location.coordinates;

      let rawWeather;

      try {
        rawWeather = await intelligence("/weather", { longitude, latitude });
      } catch {
        rawWeather = {
          status: "unavailable",
          reason: "Weather provider unavailable.",
        };
      }

      const weather = weatherAssessment(rawWeather);
      const cropWater = await assessCropWater(req.farm, {
        fetchWeather: async () => (weather.status === "available" ? rawWeather : weather),
      });
      const outlook = environmentalOutlook(weather, cropWater);
      await recordSignals(req.farm._id, { weather, cropWater });

      let satellite;

      try {
        const vegetation = await require("../services/farmAssessment").vegetationAssessment(req.farm._id);
        satellite = vegetation.evidence || satelliteEvidence([]);
      } catch {
        satellite = satelliteEvidence([]);
        satellite.reason = "Stored observations unavailable.";
      }

      const data = combineEvidence(outlook, satellite);

      res.json({
        success: true,
        data: {
          ...data,
          generated_at: new Date().toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  const cropWaterPeriod = z
    .object({ start_date: z.iso.date().optional(), end_date: z.iso.date().optional() })
    .strict();
  router.get("/:id/crop-water", validate(cropWaterPeriod, "query"), async (req, res, next) => {
    try {
      const { start_date, end_date } = req.validated.query;
      const history = start_date || end_date;
      if (history) {
        const cutoff = new Date(Date.parse(indianDate()) - 7 * 86400000).toISOString().slice(0, 10);
        if (
          !start_date ||
          !end_date ||
          end_date < start_date ||
          end_date > cutoff ||
          Date.parse(end_date) - Date.parse(start_date) >= 90 * 86400000
        )
          return res
            .status(400)
            .json({
              success: false,
              message: "Select up to 90 archived days ending at least seven days ago.",
            });
      }
      const data = await assessCropWater(req.farm, history ? { history: { start_date, end_date } } : {});
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  });
}

module.exports = { registerCropRoutes };
