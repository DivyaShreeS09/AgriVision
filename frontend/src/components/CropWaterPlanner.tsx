"use client";
import { useLanguage } from "@/components/providers/Language";
import { translateScientific } from "@/services/scientificMessages";
import { useDay } from "@/components/FieldFindings";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { backendApi, errorMessage } from "@/services/api";
import { Panel, Message, fieldClass, actionClass, quietActionClass } from "@/components/ui/Workspace";

type Profile = {
  plantingDate: string;
  stageDurations: number[];
  variety: string;
  floodedRiceReference?: boolean;
};

type WaterResult = {
  status: string;
  reason?: string;
  crop_et_mm?: number;
  rainfall_mm?: number;
  rainfall_minus_crop_et_mm?: number;
  period_start?: string;
  period_end?: string;
  weather_source?: string;
  weather_source_url?: string;
  weather_retrieved_at?: string;
  weather_cache_hit?: boolean;
  period_kind?: string;
  covered_days?: number;
  requested_days?: number;
  source?: string;
  source_url?: string;
  limitations?: string[];
  daily?: {
    date: string;
    estimated_stage: string;
    coefficient: number;
    rainfall_mm: number;
    crop_et_mm: number;
  }[];
};

const stages = ["Initial establishment", "Vegetative development", "Mid-season", "Late-season"];

export default function CropWaterPlanner({ farmId }: { farmId: string }) {
  const { language, text } = useLanguage();
  const day = useDay();
  const tr = (value?: string | null) => translateScientific(language, value ?? "");
  const [crop, setCrop] = useState("");
  const [supported, setSupported] = useState(false);
  const [floodedRiceOption, setFloodedRiceOption] = useState(false);
  const [floodedRiceReference, setFloodedRiceReference] = useState(false);
  const [plantingDate, setPlantingDate] = useState("");
  const [variety, setVariety] = useState("");
  const [durations, setDurations] = useState<string[]>(["", "", "", ""]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<WaterResult>();

  const path = `/intelligence/${farmId}`;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      try {
        const response = await backendApi.get(path + "/crop-profile", { signal: controller.signal });

        if (controller.signal.aborted) return;

        const data = response.data.data;
        const profile = data.profile as Profile | null;

        setCrop(data.crop);
        setSupported(data.supported);
        setFloodedRiceOption(data.floodedRiceOption === true);
        setFloodedRiceReference(profile?.floodedRiceReference === true);

        if (profile) {
          setPlantingDate(profile.plantingDate);
          setVariety(profile.variety);
          setDurations(profile.stageDurations.map(String));
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(errorMessage(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [path]);

  async function calculate(params?: { start_date: string; end_date: string }) {
    setSaving(true);
    setError("");
    setResult(undefined);

    try {
      const response = await backendApi.get(path + "/crop-water", { params });
      setResult(response.data.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    setResult(undefined);

    try {
      await backendApi.put(path + "/crop-profile", {
        plantingDate,
        variety,
        ...(floodedRiceOption ? { floodedRiceReference } : {}),
        stageDurations: durations.map(Number),
      });

      setMessage("Crop profile saved successfully.");
      if (floodedRiceOption) setSupported(floodedRiceReference);

      const response = await backendApi.get(path + "/crop-water");

      setResult(response.data.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

  const number = (value?: number, unit = "") =>
    finite(value)
      ? value.toLocaleString("en-IN", {
          maximumFractionDigits: 2,
        }) + (unit ? " " + unit : "")
      : tr("Not available");

  return (
    <Panel>
      <h2 className="text-xl font-semibold">{text("Crop water planning", "பயிர் நீர்த் திட்டமிடல்")}</h2>

      <Message loading={loading} error={error ? tr(error) : undefined} />

      {!loading && (
        <>
          <p>
            {text("Registered crop", "பதிவு செய்யப்பட்ட பயிர்")}: {crop}
          </p>

          {!supported && !floodedRiceOption && (
            <p role="status">
              {text(
                "Reference water coefficients are not yet available for this crop.",
                "இந்தப் பயிருக்கான குறிப்பு நீர்த் தேவைக் குணகங்கள் இன்னும் கிடைக்கவில்லை.",
              )}
            </p>
          )}

          <form onSubmit={save} className="space-y-4">
            <label className="block">
              {text("Planting or establishment date", "நடவு அல்லது விதைப்புத் தேதி")}
              <input
                type="date"
                required
                className={fieldClass}
                value={plantingDate}
                max={new Intl.DateTimeFormat("en-CA", {
                  timeZone: "Asia/Kolkata",
                  year: "numeric",
                  month: "2-digit",
                  day: "2-digit",
                }).format()}
                onChange={(e) => setPlantingDate(e.target.value)}
              />
            </label>

            {floodedRiceOption && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={floodedRiceReference}
                  onChange={(e) => setFloodedRiceReference(e.target.checked)}
                />
                {text(
                  "Use a flooded-rice evapotranspiration reference",
                  "நீர் தேங்கிய நெல் வயலுக்கான ஆவியீர்ப்புக் குறிப்பைப் பயன்படுத்து",
                )}
              </label>
            )}

            {floodedRiceOption && !supported && (
              <p>
                {text(
                  "The water outlook for paddy needs a flooded field. If yours is kept flooded, tick the box and save.",
                  "நெல்லுக்கான நீர் மதிப்பீடு நீர் தேங்கிய வயலுக்கு மட்டுமே. உங்கள் வயலில் நீர் தேங்கியிருந்தால் பெட்டியைத் தேர்ந்தெடுத்துச் சேமிக்கவும்.",
                )}
              </p>
            )}

            <label className="block">
              {text("Crop variety (optional)", "பயிர் வகை (விருப்பத்திற்கேற்ப)")}
              <input
                className={fieldClass}
                maxLength={100}
                value={variety}
                onChange={(e) => setVariety(e.target.value)}
              />
            </label>

            <p>
              {text(
                "Enter the expected duration of each stage using guidance for your crop variety.",
                "உங்கள் பயிர் வகைக்கான வழிகாட்டுதலின்படி ஒவ்வொரு வளர்ச்சி நிலையின் கால அளவையும் உள்ளிடவும்.",
              )}
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              {stages.map((stage, index) => (
                <label key={stage}>
                  {tr(stage)} ({text("days", "நாட்கள்")})
                  <input
                    type="number"
                    required
                    min={1}
                    max={365}
                    step={1}
                    className={fieldClass}
                    value={durations[index]}
                    onChange={(e) =>
                      setDurations((previous) =>
                        previous.map((value, i) => (i === index ? e.target.value : value)),
                      )
                    }
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              <button data-writes="" className={actionClass} disabled={saving || !crop}>
                {saving ? tr("Working...") : text("Save crop profile", "பயிர் விவரங்களைச் சேமிக்கவும்")}
              </button>

              <button
                type="button"
                className={quietActionClass}
                disabled={saving || !supported}
                onClick={() => void calculate()}
              >
                {text("Refresh water outlook", "நீர் மதிப்பீட்டைப் புதுப்பிக்கவும்")}
              </button>
            </div>
          </form>

          {supported && (
            <details>
              <summary className="min-h-11 cursor-pointer">
                {text("Review historical crop water", "கடந்த காலப் பயிர் நீர் நிலையைப் பாருங்கள்")}
              </summary>
              <p className="text-sm">
                {text(
                  "Use the saved crop profile. Select up to 90 days ending at least seven days ago.",
                  "சேமித்த பயிர் விவரங்கள் பயன்படுத்தப்படும். குறைந்தது ஏழு நாட்களுக்கு முன் முடியும் 90 நாட்கள் வரையிலான காலத்தைத் தேர்ந்தெடுக்கவும்.",
                )}
              </p>
              <form
                className="grid gap-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const dates = new FormData(event.currentTarget);
                  void calculate({
                    start_date: String(dates.get("start_date")),
                    end_date: String(dates.get("end_date")),
                  });
                }}
              >
                <label>
                  {text("History start date", "வரலாற்றுத் தொடக்க தேதி")}
                  <input name="start_date" type="date" required className={fieldClass} />
                </label>
                <label>
                  {text("History end date", "வரலாற்று முடிவு தேதி")}
                  <input name="end_date" type="date" required className={fieldClass} />
                </label>
                <button className={actionClass} disabled={saving}>
                  {text("Calculate historical crop water", "கடந்த காலப் பயிர் நீர் நிலையைக் கணக்கிடு")}
                </button>
              </form>
            </details>
          )}
          {message && <p role="status">{tr(message)}</p>}
        </>
      )}

      {result && (
        <section className="space-y-4">
          {result.status !== "available" ? (
            <p role="status">{tr(result.reason)}</p>
          ) : (
            <>
              <h3 className="font-semibold">
                {result.period_kind === "archive"
                  ? text("Historical modeled crop water", "கடந்த காலப் பயிர் நீர் மதிப்பீடு")
                  : text("Estimated crop water outlook", "பயிரின் மதிப்பிடப்பட்ட நீர் நிலவரம்")}
              </h3>

              <p>
                {day(result.period_start)} {text("to", "முதல்")} {day(result.period_end)}
              </p>
              {result.period_kind === "archive" && (
                <p className="text-sm">
                  {text("Crop days included", "கணக்கில் எடுத்த பயிர் நாட்கள்")}: {result.covered_days}/
                  {result.requested_days} · IST
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  [text("Estimated crop water loss", "மதிப்பிடப்பட்ட பயிர் நீர் இழப்பு"), result.crop_et_mm],
                  [
                    result.period_kind === "archive"
                      ? text("Reanalysis rainfall", "மறுபகுப்பாய்வு மழை")
                      : text("Forecast rainfall", "எதிர்பார்க்கப்படும் மழை"),
                    result.rainfall_mm,
                  ],
                  [
                    text("Rainfall minus crop water loss", "மழை அளவு கழித்த பயிர் நீர் இழப்பு"),
                    result.rainfall_minus_crop_et_mm,
                  ],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl border border-border p-4">
                    <p>{label}</p>
                    <p className="text-2xl font-semibold">{number(value as number, "mm")}</p>
                  </div>
                ))}
              </div>

              <p>
                {result.period_kind === "archive"
                  ? text(
                      "Use this comparison alongside rain gauge and irrigation records. It cannot reconstruct field moisture.",
                      "இந்த ஒப்பீட்டை மழைமானி மற்றும் பாசனப் பதிவுகளுடன் பயன்படுத்தவும். இது கடந்த கால வயல் ஈரத்தை அளவிடாது.",
                    )
                  : !finite(result.rainfall_minus_crop_et_mm)
                    ? text(
                        "Insufficient evidence to assess the crop water balance.",
                        "பயிரின் நீர்ச் சமநிலையை மதிப்பிடப் போதுமான தரவு இல்லை.",
                      )
                    : result.rainfall_minus_crop_et_mm < 0
                      ? text(
                          "Forecast rainfall is below estimated crop water loss. Check soil moisture and existing irrigation.",
                          "எதிர்பார்க்கப்படும் மழை மதிப்பிடப்பட்ட பயிர் நீர் இழப்பைவிடக் குறைவாக உள்ளது. மண் ஈரப்பதத்தையும் தற்போதைய பாசனத்தையும் சரிபார்க்கவும்.",
                        )
                      : text(
                          "Forecast rainfall equals or exceeds estimated crop water loss. Actual field water availability may differ.",
                          "எதிர்பார்க்கப்படும் மழை மதிப்பிடப்பட்ட பயிர் நீர் இழப்புக்கு சமமாகவோ அதிகமாகவோ உள்ளது. வயலில் உண்மையாகக் கிடைக்கும் நீரின் அளவு மாறுபடலாம்.",
                        )}
              </p>

              <div
                className="overflow-x-auto"
                role="region"
                aria-label={text("Crop water table", "பயிர் நீர் அட்டவணை")}
                tabIndex={0}
              >
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="p-2">
                        {text("Date", "தேதி")}
                      </th>
                      <th scope="col" className="p-2">
                        {text("Estimated stage", "மதிப்பிடப்பட்ட வளர்ச்சி நிலை")}
                      </th>
                      <th scope="col" className="p-2">
                        {text("Rain (mm)", "மழை (mm)")}
                      </th>
                      <th scope="col" className="p-2">
                        {text("Crop ET (mm)", "பயிர் ET (mm)")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.daily?.map((row) => (
                      <tr key={row.date} className="border-t border-border">
                        <td className="p-2">{day(row.date)}</td>
                        <td className="p-2">{tr(row.estimated_stage)}</td>
                        <td className="p-2">{number(row.rainfall_mm)}</td>
                        <td className="p-2">{number(row.crop_et_mm)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p>
                {text("Weather source", "வானிலைத் தரவு மூலம்")}: {result.weather_source}
              </p>
              {result.weather_source_url && (
                <a className="underline" href={result.weather_source_url}>
                  {text("ERA5 archive and grid details", "ERA5 வரலாற்றுத் தரவு மற்றும் கட்ட விவரங்கள்")}
                </a>
              )}
              {result.weather_retrieved_at && (
                <p className="text-sm">
                  {text("Original retrieval", "முதலில் பெறப்பட்ட நேரம்")}{" "}
                  <time dateTime={result.weather_retrieved_at}>
                    {new Date(result.weather_retrieved_at).toLocaleString(
                      language === "ta" ? "ta-IN" : "en-IN",
                      { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" },
                    )}{" "}
                    IST
                  </time>
                  {result.weather_cache_hit && <> · {text("cached", "சேமித்த தரவு")}</>}
                </p>
              )}
              <p>
                {text("Coefficient reference", "குணக ஆதாரம்")}: {result.source}
              </p>

              <details>
                <summary>{text("Method and limitations", "கணக்கீட்டு முறை மற்றும் வரம்புகள்")}</summary>
                {result.limitations?.map((item) => (
                  <p key={item} className="mt-2">
                    {tr(item)}
                  </p>
                ))}
              </details>
            </>
          )}
        </section>
      )}
    </Panel>
  );
}
