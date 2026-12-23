// TNAU "Rating Chart for Soil Test Data". Boundary values belong to the medium class.
const SOURCE = {
  name: "TNAU rating chart for soil test data",
  url: "https://agritech.tnau.ac.in/agriculture/agri_soil_soilratingchart.html",
};
const nutrients = {
  organicCarbonPct: [0.5, 0.75],
  nitrogenKgHa: [240, 480],
  phosphorusKgHa: [11, 22],
  potassiumKgHa: [110, 280],
};
function rateSoil(test) {
  const has = (key) => Number.isFinite(test[key]),
    ratings = {};
  for (const [key, [low, high]] of Object.entries(nutrients))
    if (has(key)) ratings[key] = test[key] < low ? "low" : test[key] > high ? "high" : "medium";
  // The chart prints no class for pH 8.5-8.9; those values stay unrated.
  if (has("ph"))
    ratings.ph =
      test.ph < 6
        ? "acid"
        : test.ph <= 8.5
          ? "normal"
          : test.ph > 9
            ? "alkaline"
            : test.ph >= 8.9
              ? "tending_alkaline"
              : "unrated";
  if (has("ecDsM"))
    ratings.ecDsM =
      test.ecDsM < 1
        ? "normal"
        : test.ecDsM < 2
          ? "critical_germination"
          : test.ecDsM <= 4
            ? "critical_sensitive_crops"
            : "injurious";
  return ratings;
}
module.exports = { rateSoil, SOURCE };
