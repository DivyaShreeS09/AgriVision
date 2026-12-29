"use client";
import { districtLabel } from "@/services/districts";
import { useState, type FormEvent } from "react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { Panel, Message, actionClass, fieldClass } from "@/components/ui/Workspace";
import { useLanguage } from "@/components/providers/Language";

type Option = { state: string; district: string; crop: string; season: string };
type Metrics = { mae_kg_ha: number; rmse_kg_ha: number; r2: number };
type Domain = {
  status: string;
  reason?: string;
  prediction_year: number;
  combinations: Option[];
  source: string;
  license: string;
};
type Estimate = {
  status: string;
  reason?: string;
  yield_kg_ha?: number;
  predicted_yield_kg?: number;
  model_version?: string;
  limitations?: string;
  evaluation_year?: number;
  validation?: {
    samples: number;
    district_model: Metrics;
    district_median: Metrics;
    district_model_abs_error_p90_kg_ha: number;
  };
};
type History =
  | { status: "unavailable" }
  | {
      status: "available";
      recorded_district: string;
      median: number;
      low: number;
      high: number;
      years: number;
      period: [number, number];
      milled: boolean;
      source: string;
      source_url: string;
      license: string;
    };
const num = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

export default function YieldEstimate({
  farmId,
  crop,
  district,
}: {
  farmId?: string;
  crop?: string;
  district?: string;
}) {
  const { text } = useLanguage();
  const domain = useApi<Domain>("/intelligence/yield-domain");
  const history = useApi<History>(
    crop && district
      ? `/planning/yield-history?crop=${encodeURIComponent(crop)}&district=${encodeURIComponent(district)}`
      : null,
  );
  const past = history.data?.status === "available" ? history.data : null;
  const [result, setResult] = useState<Estimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = domain.data?.status === "available" ? domain.data : null;
  const normalize = (value?: string) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

  const matchingOptions = (available?.combinations ?? [])
    .map((item, index) => ({ item, index }))
    .filter(
      ({ item }) =>
        Boolean(crop && district) &&
        normalize(item.state) === "tamil nadu" &&
        normalize(item.crop) === normalize(crop) &&
        normalize(item.district) === normalize(district),
    );

  async function estimate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!farmId || !available) return;
    const fields = new FormData(event.currentTarget);
    const selected = fields.get("combination");
    if (typeof selected !== "string" || !/^\d+$/.test(selected)) return;
    const option = available.combinations[Number(selected)];
    if (!option || !matchingOptions.some((entry) => entry.item === option)) return;
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const { data } = await backendApi.post<{ data: Estimate }>("/intelligence/" + farmId + "/yield", {
        crop_type: option.crop,
        region: option.state + "/" + option.district,
        season: option.season,
        year: available.prediction_year,
      });
      setResult(data.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel>
      <h2 className="text-xl font-semibold">{text("Yield in your district", "உங்கள் மாவட்டத்தின் மகசூல்")}</h2>
      {past && (
        <div className="space-y-2">
          <p>
            <strong className="text-2xl">
              {num.format(past.low)}–{num.format(past.high)} kg/ha
            </strong>{" "}
            {past.milled && text("as milled rice", "அரிசியாக")}
          </p>
          <p>
            {text(
              `This is what ${past.recorded_district} district harvested in ${past.years} recorded years from ${past.period[0]} to ${past.period[1]}. The median was ${num.format(past.median)} kg/ha: about half the years gave more and half gave less.`,
              `${past.period[0]} முதல் ${past.period[1]} வரை பதிவான ${past.years} ஆண்டுகளில் ${districtLabel("ta", past.recorded_district)} மாவட்டத்தில் கிடைத்த மகசூல் இது. இடைநிலை அளவு ${num.format(past.median)} kg/ha: ஏறக்குறைய பாதி ஆண்டுகளில் இதைவிட அதிகமும், மீதி ஆண்டுகளில் குறைவும் கிடைத்தது.`,
            )}
          </p>
          <p>
            {text(
              "Compare it with your own harvest records. It is a past record, not a forecast for this season.",
              "உங்கள் அறுவடைப் பதிவுகளுடன் ஒப்பிடவும். இது கடந்தகாலப் பதிவு; இந்தப் பருவத்துக்கான கணிப்பு அல்ல.",
            )}
          </p>
          <a className="inline-flex min-h-11 items-center text-sm underline" href={past.source_url}>
            {past.source}, {past.license}
          </a>
        </div>
      )}
      <h3 className="font-semibold">
        {text("Historical district yield estimate", "மாவட்டத்தின் வரலாற்று மகசூல் மதிப்பீடு")}
      </h3>
      <p>
        {text(
          "The historical model supports 2014 only. Current-season yield estimates are unavailable.",
          "வரலாற்று மாதிரி 2014 ஆம் ஆண்டுக்கு மட்டுமே பொருந்தும். நடப்புப் பருவ மகசூல் மதிப்பீடு கிடைக்கவில்லை.",
        )}
      </p>
      <div className="space-y-2 text-sm">
        <h3 className="font-semibold">
          {text("Recent official district statistics", "அண்மைய அதிகாரப்பூர்வ மாவட்டப் புள்ளிவிவரங்கள்")}
        </h3>
        <p>
          {text(
            "The Tamil Nadu 2024–25 report gives cultivated area, production and yield by district. See Tables IV and V. These statistics describe the published crop year.",
            "தமிழ்நாட்டின் 2024–25 அறிக்கையில் மாவட்ட வாரியான சாகுபடிப் பரப்பு, உற்பத்தி மற்றும் மகசூல் உள்ளன. அட்டவணைகள் IV மற்றும் V ஐப் பார்க்கவும். இவை வெளியிடப்பட்ட பயிர் ஆண்டுக்கான புள்ளிவிவரங்கள்.",
          )}
        </p>
        <a className="inline-flex min-h-11 items-center underline" href="https://des.tn.gov.in/en/node/18">
          {text(
            "Open the official Season and Crop Reports",
            "அதிகாரப்பூர்வ பருவம் மற்றும் பயிர் அறிக்கைகளைத் திறக்கவும்",
          )}
        </a>
      </div>
      <Message loading={domain.loading} error={domain.error || error} />
      {available && matchingOptions.length === 0 && (
        <div className="rounded-xl border border-border bg-muted/30 p-5">
          <h3 className="font-semibold">
            {text("Historical yield unavailable for this farm", "இந்த வயலுக்கான வரலாற்று மகசூல் கிடைக்கவில்லை")}
          </h3>
          <p className="mt-2">
            {crop} / {district}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {text(
              "No matching crop and district combination exists in the historical model. An unrelated crop estimate will not be substituted.",
              "இந்தப் பயிருக்கும் மாவட்டத்திற்கும் பொருந்தும் வரலாற்றுத் தரவு இல்லை.",
            )}
          </p>
        </div>
      )}
      {available && matchingOptions.length > 0 ? (
        <form className="space-y-3" onSubmit={estimate}>
          <label className="block">
            {text("Historical district, crop and season", "வரலாற்று மாவட்டம், பயிர் மற்றும் பருவம்")}
            <select required name="combination" className={fieldClass}>
              <option value="">
                {text("Choose a supported combination", "பொருந்தும் சேர்க்கையைத் தேர்ந்தெடுக்கவும்")}
              </option>
              {matchingOptions.map(({ item, index }) => (
                <option key={index} value={index}>
                  {item.district} / {item.crop} / {item.season}
                </option>
              ))}
            </select>
          </label>
          <p>
            {text("Supported year", "தரவு பொருந்தும் ஆண்டு")} {available.prediction_year}.{" "}
            <a className="underline" href={available.source}>
              {text(
                "Directorate of Economics and Statistics crop statistics",
                "பொருளியல் மற்றும் புள்ளியியல் இயக்ககத்தின் பயிர்த் தரவு",
              )}
            </a>
            . {available.license}.
          </p>
          <button disabled={busy || !farmId} className={actionClass}>
            {busy
              ? text("Estimating…", "மதிப்பிடப்படுகிறது…")
              : text("Estimate historical yield", "வரலாற்று மகசூலை மதிப்பிடவும்")}
          </button>
        </form>
      ) : (
        !available &&
        domain.data && (
          <p>
            {text(
              domain.data.reason || "Historical yield estimates are unavailable.",
              "வரலாற்று மகசூல் மதிப்பீடுகள் கிடைக்கவில்லை.",
            )}
          </p>
        )
      )}
      {result && (
        <div className="space-y-2" role="status">
          {result.status === "available" &&
          result.yield_kg_ha !== undefined &&
          result.predicted_yield_kg !== undefined ? (
            <p>
              <strong>{num.format(result.yield_kg_ha)} kg/ha</strong> /{" "}
              {num.format(result.predicted_yield_kg)} kg{" "}
              {text(
                "when multiplied by the saved boundary area.",
                "பதிவு செய்யப்பட்ட வயல் பரப்பால் பெருக்கும்போது கிடைக்கும் அளவு.",
              )}
            </p>
          ) : (
            <p>{text(result.reason || "Estimate unavailable.", "மதிப்பீடு கிடைக்கவில்லை.")}</p>
          )}
          {result.validation && (
            <p>
              {result.evaluation_year} {text("holdout", "தனி மதிப்பீடு")} ({result.validation.samples}{" "}
              {text("rows", "பதிவுகள்")}). MAE {num.format(result.validation.district_model.mae_kg_ha)} kg/ha,
              RMSE {num.format(result.validation.district_model.rmse_kg_ha)} kg/ha, R²{" "}
              {result.validation.district_model.r2.toFixed(3)}.{" "}
              {text("District median baseline MAE", "மாவட்ட இடைநிலை ஒப்பீட்டின் MAE")}{" "}
              {num.format(result.validation.district_median.mae_kg_ha)} kg/ha.{" "}
              {text("90th percentile absolute error", "முழுமைப் பிழையின் 90ஆம் சதவீத நிலை")}{" "}
              {num.format(result.validation.district_model_abs_error_p90_kg_ha)} kg/ha.
            </p>
          )}
          {result.model_version && (
            <p className="break-all text-sm">
              {text("Model version", "மாதிரிப் பதிப்பு")} {result.model_version}
            </p>
          )}
          {result.limitations && (
            <p>
              {text(
                result.limitations,
                "இது ஆதரிக்கப்படும் மாவட்டம், பயிர், பருவம் மற்றும் 2014 ஆண்டுக்கான வரலாற்று மதிப்பீடு. தனிப்பட்ட வயலின் நடப்புப் பருவ மகசூலை இது கணிக்காது.",
              )}
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
