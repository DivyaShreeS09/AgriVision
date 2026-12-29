import { useLanguage } from "@/components/providers/Language";
import { translateScientific } from "@/services/scientificMessages";
import { ago } from "@/services/dates";
import type { ScienceResult } from "@/services/types";
import { useDay } from "@/components/FieldFindings";
import { useExperience } from "@/components/providers/Experience";
import ScienceCharts from "@/components/ScienceCharts";
import WeatherHourTable from "@/components/WeatherHourTable";
import SoilIntelligence from "@/components/SoilIntelligence";
import StationValidationNote from "@/components/StationValidationNote";
import DataTableRegion from "@/components/ui/DataTableRegion";

const obj = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown) => (Array.isArray(value) ? value.map(obj) : []);
const indices = ["NDVI", "NDWI", "NDMI", "NDBI", "EVI", "SAVI"];

/** SoilGrids codes in words. */
const soilNames: Record<string, [string, string]> = {
  phh2o: ["pH (in water)", "pH (நீரில்)"],
  soc: ["Organic carbon", "கரிம கார்பன்"],
  clay: ["Clay", "களிமண்"],
  sand: ["Sand", "மணல்"],
  silt: ["Silt", "வண்டல்"],
  nitrogen: ["Total nitrogen", "மொத்த நைட்ரஜன்"],
  cec: ["Cation exchange capacity", "நேரயனி பரிமாற்றத் திறன்"],
  bdod: ["Bulk density", "மண் அடர்த்தி"],
};

export default function ScienceDisplay({ data }: { data: ScienceResult | null }) {
  const { language, t } = useLanguage();
  const day = useDay();
  const mode = useExperience();
  const number = (value: unknown, places = 2) =>
    typeof value === "number" && Number.isFinite(value) ? value.toFixed(places) : t("sciNotReported");
  const label = (value: unknown) => (typeof value === "string" ? value : t("sciNotReported"));
  const tr = (value?: string | null) => translateScientific(language, value ?? "");
  if (!data) return <p>{t("dataUnrequested")}</p>;
  const stored = list(data.observations).filter((row) => row.result);
  const readings = (
    Object.keys(obj(data.indices)).length ? [{ ...data }] : stored.map((row) => obj(row.result))
  ).filter(
    (row) =>
      row.sensor !== "sentinel-2" ||
      (row.collection === "sentinel-2-c1-l2a" && row.processing_method === "sentinel-c1-nearest-v3"),
  );
  const weatherData = obj(data.data);
  const currentWeather = obj(weatherData.current);
  const daily = obj(weatherData.daily);
  const calendar =
    data.calendar_timezone === "Asia/Kolkata"
      ? "IST"
      : data.calendar_timezone === "UTC"
        ? "UTC"
        : t("sciNotReported");
  const dailyDates = Array.isArray(daily.time) ? daily.time : [];
  const dailyValue = (key: string, index: number) => (Array.isArray(daily[key]) ? daily[key][index] : null);
  const rain = daily.precipitation_sum;
  const et = daily.et0_fao_evapotranspiration;

  const validSevenDays = (values: unknown): values is number[] =>
    Array.isArray(values) &&
    values.length === 7 &&
    values.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);

  const validDates =
    dailyDates.length === 7 &&
    dailyDates.every(
      (date, i) =>
        typeof date === "string" &&
        Number.isFinite(Date.parse(date)) &&
        (i === 0 || Date.parse(date) - Date.parse(String(dailyDates[i - 1])) === 86400000),
    );

  const weatherSummary =
    data.status === "available" && validDates && validSevenDays(rain)
      ? {
          rain: rain.reduce((a, b) => a + b, 0),
          et: validSevenDays(et) ? et.reduce((a, b) => a + b, 0) : null,
        }
      : null;

  const periods = list(data.periods);
  const series = obj(data.series);
  const windows = list(data.trailing_windows);
  const rainfallWindows = list(data.windows);
  const text = (en: string, ta: string) => (language === "ta" ? ta : en);
  const requestedBalance = obj(data.requested_water_balance);
  const properties = list(data.properties);
  const texture = obj(data.texture);
  const recommendation = obj(data.recommendation);
  const current = obj(data.current_period),
    comparison = obj(data.comparison_period);
  const forecast = list(data.forecast);
  const validation = obj(data.validation);
  const tableClass =
    "w-full text-left text-sm [&_td]:px-2 [&_td]:py-2 [&_th]:px-2 [&_th]:py-2 [&_tr]:border-b [&_tr]:border-border";
  return (
    <div className="space-y-4">
      <p role="status" className="font-semibold">
        {t(
          data.status === "available"
            ? "dataAvailable"
            : data.status === "partial"
              ? "sciPartial"
              : data.status === "stale"
                ? "sciStale"
                : "dataUnavailable",
        )}
      </p>
      {data.reason && <p>{tr(data.reason)}</p>}
      {data.source && (
        <p>
          {t("sciSource")}: {data.source}
        </p>
      )}
      {data.limitations && <p className="text-sm">{tr(data.limitations)}</p>}
      {typeof data.first_day_from === "string" && (
        <p className="text-sm">
          {text("Today is covered from", "இன்றைய கணிப்பு தொடங்கும் நேரம்")} {data.first_day_from.slice(11)} IST.
        </p>
      )}
      {data.model === "ERA5" && <StationValidationNote />}
      {rainfallWindows.length > 0 && (
        <section className="space-y-2">
          <p>
            {text("Completed months through", "முடிவடைந்த மாதங்களின் கடைசித் தேதி")} {day(data.end_date)} · UTC ·
            ERA5 0.25°
          </p>
          <p className="text-sm">
            {text(
              "A low percentile means the period received less rain than most matching periods in 1991–2020. Check field moisture and local reports before acting.",
              "குறைந்த சதவீதத் தரவரிசை என்பது 1991–2020 காலத்தின் பெரும்பாலான ஒத்த காலப்பகுதிகளை விட மழை குறைவு என்பதைக் குறிக்கும். நடவடிக்கைக்கு முன் வயலின் ஈரத்தையும் உள்ளூர் அறிக்கைகளையும் சரிபார்க்கவும்.",
            )}
          </p>
          <dl>
            {rainfallWindows.map((window) => (
              <div key={String(window.months)} className="border-b border-border py-2">
                <dt className="font-semibold">
                  {number(window.months, 0)} {text("months", "மாதங்கள்")} · {day(window.start_date)}
                </dt>
                <dd>
                  {window.status === "available" ? (
                    <>
                      {number(window.precipitation_mm)} mm ·{" "}
                      {text("Reference median", "குறிப்புக் கால நடுமதிப்பு")}{" "}
                      {number(window.reference_median_mm)} mm · {text("Percentile", "சதவீதத் தரவரிசை")}{" "}
                      {number(window.percentile, 1)}
                    </>
                  ) : (
                    <>
                      {t("dataUnavailable")} ·{" "}
                      {text("Complete reference periods", "முழுமையான குறிப்புக் காலப்பகுதிகள்")}{" "}
                      {number(window.reference_samples, 0)}/30
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <details>
            <summary className="min-h-11 cursor-pointer">
              {text("Rainfall source details", "மழைப்பொழிவு தரவு மூல விவரங்கள்")}
            </summary>
            {[
              ["recent_provenance", text("Recent period", "அண்மைக் காலம்")],
              ["reference_provenance", text("Reference period", "குறிப்புக் காலம்")],
            ].map(([key, name]) => {
              const meta = obj(data[key]);
              return (
                <p key={key}>
                  {name} · {text("Retrieved", "பெறப்பட்ட நேரம்")} {label(meta.retrieved_at)}{" "}
                  {meta.cache_hit === true && text("· cached", "· சேமித்த தரவு")}
                </p>
              );
            })}
          </details>
        </section>
      )}
      {typeof data.retrieved_at === "string" && (
        <p className="text-sm">
          {language === "ta" ? "மூலத்திலிருந்து பெறப்பட்ட நேரம்" : "Provider retrieval"}{" "}
          {new Date(data.retrieved_at).toLocaleString(language === "ta" ? "ta-IN" : "en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Kolkata",
          })}{" "}
          IST
          {data.cache_hit === true && typeof data.cache_age_seconds === "number" && (
            <>
              {" "}
              · {language === "ta" ? "சேமித்த பிரதி," : "Saved copy,"} {ago(data.cache_age_seconds, language)}
            </>
          )}
        </p>
      )}
      {Object.keys(currentWeather).length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">{t("modeledWeather")}</h3>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              [t("sciTemperature"), currentWeather.temperature_2m, "°C"],
              [t("sciHumidity"), currentWeather.relative_humidity_2m, "%"],
              [t("sciWind"), currentWeather.wind_speed_10m, "km/h"],
              [text("Precipitation", "மழைப்பொழிவு"), currentWeather.precipitation, "mm"],
            ].map(([name, value, unit]) => (
              <div key={String(name)} className="agri-metric">
                <p className="text-sm opacity-75">{String(name)}</p>
                <p className="text-2xl font-semibold">
                  {typeof value === "number" && Number.isFinite(value)
                    ? `${number(value, 1)} ${unit}`
                    : t("sciNotReported")}
                </p>
              </div>
            ))}
          </div>
          <p className="text-sm">
            {text("Model time", "மாதிரி நேரம்")} {day(currentWeather.time)},{" "}
            {label(currentWeather.time).slice(11, 16)} · {calendar}.{" "}
            {text(
              "Grid-based estimates, not on-farm measurements.",
              "இவை கட்டப் பகுதி மாதிரி மதிப்பீடுகள். நேரடி வயல் அளவீடுகள் அல்ல.",
            )}
          </p>
        </section>
      )}
      {weatherSummary && Object.keys(currentWeather).length > 0 && (
        <section className="rounded-2xl border border-border bg-muted/30 p-5 space-y-4">
          <h3 className="text-xl font-bold">
            {language === "ta" ? "ஏழு நாள் வானிலை நிலவரம்" : "Seven-day weather outlook"}
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              [language === "ta" ? "எதிர்பார்க்கப்படும் மழை" : "Expected rainfall", weatherSummary.rain],
              [language === "ta" ? "குறிப்பு நீர் இழப்பு" : "Reference water loss", weatherSummary.et],
              [
                language === "ta" ? "நீர் சமநிலை" : "Reference water balance",
                weatherSummary.et === null ? null : weatherSummary.rain - weatherSummary.et,
              ],
            ].map(([name, value]) => (
              <article key={String(name)} className="agri-metric">
                <p className="text-sm text-muted-foreground">{name}</p>
                <p className="text-2xl font-bold">
                  {value === null ? t("sciNotReported") : `${number(value, 1)} mm`}
                </p>
              </article>
            ))}
          </div>
          <div className="rounded-xl bg-background border border-border p-4">
            <h4 className="font-semibold">
              {language === "ta" ? "வயலில் சரிபார்க்கவும்" : "What this means for your field"}
            </h4>
            <p className="mt-2">
              {weatherSummary.et !== null && weatherSummary.rain < weatherSummary.et
                ? language === "ta"
                  ? "எதிர்பார்க்கப்படும் மழை குறிப்பு நீர் இழப்பை விட குறைவாக உள்ளது. மண்ணின் ஈரப்பதத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும்."
                  : "Expected rainfall is below reference water loss. Check actual field moisture and irrigation records."
                : language === "ta"
                  ? "மண்ணின் ஈரப்பதத்தையும் வடிகால் நிலையையும் சரிபார்க்கவும்."
                  : "Continue checking field moisture and drainage."}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {language === "ta"
                ? "இது நேரடி பாசன அளவீடு அல்ல."
                : "This modeled balance is not an irrigation prescription."}
            </p>
          </div>
        </section>
      )}
      <ScienceCharts daily={daily} periods={periods} />
      {readings.length > 0 && (
        <div
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
          tabIndex={0}
          role="region"
          aria-label={text("Satellite observation table", "செயற்கைக்கோள் பதிவுகள் அட்டவணை")}
        >
          <table className={tableClass}>
            <caption className="text-left">
              {text(
                "Observed satellite index means (unitless), calculated from clear pixels within the farm boundary.",
                "வயல் எல்லைக்குள் உள்ள தெளிவான படப்புள்ளிகளிலிருந்து கணக்கிட்ட அலகற்ற சராசரி செயற்கைக்கோள் குறியீடுகள்.",
              )}
            </caption>
            <thead>
              <tr>
                {[
                  text("Acquired (UTC)", "பதிவு நேரம் (UTC)"),
                  t("sciSensor"),
                  t("sciProvider"),
                  "NDVI · " + t("sciCoverage"),
                  ...indices,
                ].map((name) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {readings.map((row, i) => (
                <tr key={String(row.item_id || i)}>
                  <td>
                    <time dateTime={String(row.acquired_at)}>{day(row.acquired_at)}</time>
                  </td>
                  <td>{label(row.sensor)}</td>
                  <td>{label(row.provider)}</td>
                  <td>
                    {typeof row.valid_coverage === "number"
                      ? number(row.valid_coverage * 100, 1) + "%"
                      : t("sciNotReported")}
                  </td>
                  {indices.map((name) => {
                    const stat = obj(obj(row.indices)[name]);
                    const coverage = stat.valid_coverage;
                    return (
                      <td key={name}>
                        <p className="font-semibold">{number(stat.mean, 3)}</p>
                        {typeof coverage === "number" &&
                          Number.isFinite(coverage) &&
                          coverage >= 0 &&
                          coverage <= 1 && (
                            <p className="text-xs text-muted-foreground">
                              {number(coverage * 100, 1)}% {t("sciCoverage")}
                            </p>
                          )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {readings.length === 1 && (
        <details className="rounded-xl border border-border p-4">
          <summary className="min-h-11 cursor-pointer">
            {text("Per-index data quality and spread", "ஒவ்வொரு குறியீட்டின் தரமும் மதிப்புப் பரவலும்")}
          </summary>
          <div
            className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
            tabIndex={0}
            role="region"
            aria-label={text("Within-field pixel statistics", "வயலுக்குள் உள்ள படப்புள்ளிப் புள்ளிவிவரங்கள்")}
          >
            <table className={tableClass}>
              <caption className="text-left">
                {text(
                  "Within-field pixel statistics (unitless values)",
                  "வயலுக்குள் உள்ள படப்புள்ளிகளின் அலகற்ற புள்ளிவிவரங்கள்",
                )}
              </caption>
              <thead>
                <tr>
                  {[
                    text("Index", "குறியீடு"),
                    text("Valid pixels", "பயன்படக்கூடிய படப்புள்ளிகள்"),
                    t("sciCoverage"),
                    t("sciMedian"),
                    text("10th percentile", "10 ஆம் சதவீதப் புள்ளி"),
                    text("90th percentile", "90 ஆம் சதவீதப் புள்ளி"),
                    text("Standard deviation", "நியம விலகல்"),
                  ].map((col) => (
                    <th key={col} scope="col">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {indices.map((name) => {
                  const stat = obj(obj(readings[0].indices)[name]);
                  return (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      <td>{number(stat.valid_pixels, 0)}</td>
                      <td>
                        {typeof stat.valid_coverage === "number"
                          ? number(stat.valid_coverage * 100, 1) + "%"
                          : t("sciNotReported")}
                      </td>
                      <td>{number(stat.median, 3)}</td>
                      <td>{number(stat.p10, 3)}</td>
                      <td>{number(stat.p90, 3)}</td>
                      <td>{number(stat.stddev, 3)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {periods.length > 0 && (
        <DataTableRegion label={text("Monthly satellite measurements", "மாதாந்திர செயற்கைக்கோள் அளவீடுகள்")}>
          <table className={tableClass}>
            <caption>
              {text(
                "Same-sensor monthly NDVI and NDMI medians",
                "ஒரே உணரியின் மாதாந்திர NDVI மற்றும் NDMI இடைநிலைகள்",
              )}
            </caption>
            <thead>
              <tr>
                <th scope="col">{text("Month", "மாதம்")}</th>
                <th scope="col">{text("NDVI dates", "NDVI தேதிகள்")}</th>
                <th scope="col">NDVI</th>
                <th scope="col">{text("NDMI dates", "NDMI தேதிகள்")}</th>
                <th scope="col">NDMI</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((row) => (
                <tr key={label(row.month)}>
                  <th scope="row">{label(row.month)}</th>
                  <td>{number(row.ndvi_dates, 0)}</td>
                  <td>{number(row.ndvi, 3)}</td>
                  <td>{number(row.ndmi_dates, 0)}</td>
                  <td>{number(row.ndmi, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableRegion>
      )}
      {Object.entries(series).map(([index, entry]) => {
        const summary = obj(entry),
          latest = obj(summary.latest),
          range = obj(summary.calendar_reference);
        if (!latest.date) return null;
        return (
          <section key={index} className="space-y-1">
            <h3 className="font-semibold">
              {index} {text("latest usable observation", "பயன்படுத்தக்கூடிய சமீபத்திய பதிவு")}
            </h3>
            <p>
              {number(latest.value, 3)} · {day(latest.date)} ·{" "}
              {text("Valid coverage", "பயன்பாட்டுக்குரிய பரப்பு")}{" "}
              {typeof latest.coverage === "number"
                ? number(latest.coverage * 100, 1) + "%"
                : t("sciNotReported")}{" "}
              · {t("sciProvider")} {label(latest.source)} · {text("Comparable dates", "ஒப்பிடக்கூடிய தேதிகள்")}{" "}
              {number(summary.observations, 0)}.
            </p>
            {obj(summary.change).previous_date !== undefined && (
              <p>
                {text("Change since", "பின்வரும் தேதியிலிருந்து மாற்றம்")} {day(obj(summary.change).previous_date)}
                : {number(obj(summary.change).difference, 3)}.
              </p>
            )}
            <p>
              {text("Median slope per 30 days", "30 நாட்களுக்கு இடைநிலை மாற்ற விகிதம்")}:{" "}
              {number(summary.median_slope_per_30_days, 3)}.
            </p>
            {range.samples === undefined ? (
              <p>
                {text(
                  "Insufficient earlier data for a same-month range.",
                  "இதே மாதத்திற்கான முந்தைய தரவு போதவில்லை.",
                )}
              </p>
            ) : (
              <p>
                {text("Same-month range", "இதே மாதத்தின் மதிப்பு வரம்பு")}: {number(range.minimum, 3)}–
                {number(range.maximum, 3)} · {number(range.samples, 0)} {text("dates", "தேதிகள்")} ·{" "}
                {number(range.years, 0)} {text("prior years", "முந்தைய ஆண்டுகள்")}.
              </p>
            )}
          </section>
        );
      })}
      {windows.length > 0 && (
        <ul aria-label="Rolling water balance">
          {windows.map((window) => (
            <li key={String(window.window_days)}>
              {number(window.window_days, 0)} {text("days ending", "நாட்கள், முடிவு தேதி")} {label(window.end)}:{" "}
              {window.status === "available" ? (
                <>
                  rain {number(window.rain_mm)} mm, reference ET {number(window.et0_mm)} mm, balance{" "}
                  {number(window.rain_minus_et0_mm)} mm.
                </>
              ) : (
                tr(label(window.reason))
              )}
            </li>
          ))}
        </ul>
      )}
      {requestedBalance.start !== undefined && (
        <section aria-label="Modeled water balance">
          <h3 className="font-semibold">
            {text(
              "Rainfall and reference ET for the selected dates",
              "தேர்ந்தெடுத்த தேதிகளுக்கான மழையும் குறிப்பு ஆவியீர்ப்பும்",
            )}
          </h3>
          <p>
            {label(requestedBalance.start)} to {label(requestedBalance.end)}.{" "}
            {requestedBalance.status === "available" ? (
              <>
                Rain {number(requestedBalance.rain_mm)} mm. Reference ET {number(requestedBalance.et0_mm)} mm.
                Balance {number(requestedBalance.rain_minus_et0_mm)} mm.
              </>
            ) : (
              tr(label(requestedBalance.reason))
            )}
          </p>
          <p className="text-sm">
            {text(
              "This atmospheric balance excludes irrigation, crop water demand and water stored in the soil.",
              "இந்த நீர்ச் சமநிலையில் பாசனம், பயிரின் நீர்த் தேவை, மண்ணில் சேமித்த நீர் ஆகியவை சேர்க்கப்படவில்லை.",
            )}
          </p>
        </section>
      )}
      {recommendation.action !== undefined && (
        <aside className="agri-metric">
          <h3 className="font-semibold">{text("Field check", "வயலில் சரிபார்க்கவும்")}</h3>
          <p>{tr(label(recommendation.action))}</p>
          <p>
            {tr(label(recommendation.reason))} {label(recommendation.previous_date)} to{" "}
            {label(recommendation.date)}. Source {label(recommendation.source)}.
          </p>
          <p>{tr(label(recommendation.limitations))}</p>
        </aside>
      )}
      {forecast.length > 0 && (
        <div>
          <p>
            {text("Method", "முறை")}: {tr(label(data.method))}.{" "}
            {text("Forecast from acquisition", "படம் பெறப்பட்ட நேரத்திலிருந்து கணிப்பு")}{" "}
            {day(data.last_acquired_at)}.
          </p>
          <ul>
            {forecast.map((row) => (
              <li key={String(row.days_after_last_observation)}>
                {text("Day", "நாள்")} {number(row.days_after_last_observation, 0)}: NDVI {number(row.ndvi, 3)}
              </li>
            ))}
          </ul>
          <p>
            {text("90th percentile of evaluation errors", "மதிப்பீட்டுப் பிழைகளின் 90வது சதவீதப் புள்ளி")}:{" "}
            {number(obj(data.uncertainty).empirical_target_absolute_error_p90, 3)} NDVI.{" "}
            {text(
              "This describes past tests. It is not a confidence range for these days.",
              "இது முந்தைய சோதனைகளை விவரிக்கிறது. இந்த நாட்களுக்கான நம்பக வரம்பு அல்ல.",
            )}
          </p>
        </div>
      )}
      {typeof validation.horizon_days === "number" && (
        <details>
          <summary className="min-h-11 cursor-pointer">
            {text("Forecast validation", "கணிப்பு சரிபார்ப்பு")}
          </summary>
          <p>
            {text("Days ahead", "முன்னோக்கு நாட்கள்")}: {number(validation.horizon_days, 0)} ·{" "}
            {text("Evaluation cases", "மதிப்பீட்டு நிகழ்வுகள்")}: {number(validation.evaluation_points, 0)}
          </p>
          {typeof validation.persistence_mae === "number" && (
            <p>
              {text("Average absolute NDVI error", "சராசரி முழுமையான NDVI பிழை")} ·{" "}
              {text("Last reading baseline", "கடைசி வாசிப்பு அடிப்படை")} {number(validation.persistence_mae, 3)}{" "}
              · {text("Linear trend", "நேரியல் போக்கு")} {number(validation.linear_mae, 3)}
            </p>
          )}
        </details>
      )}
      {dailyDates.length > 0 && (
        <details className="rounded-xl border border-border p-4">
          <summary className="min-h-11 cursor-pointer font-semibold">
            {text("Inspect all daily weather estimates", "அனைத்து தினசரி வானிலை மதிப்பீடுகளையும் பாருங்கள்")} (
            {dailyDates.length})
          </summary>
          <DataTableRegion label={text("Daily weather estimates", "தினசரி வானிலை மதிப்பீடுகள்")}>
            <table className={tableClass}>
              <caption className="text-left">
                {text("Modeled daily weather", "மாதிரி தினசரி வானிலை")} ({calendar})
              </caption>
              <thead>
                <tr>
                  {[
                    t("sciDate"),
                    t("sciMinimumTemperature") + " (°C)",
                    t("sciMaximumTemperature") + " (°C)",
                    t("sciRainfall") + " (mm)",
                    t("sciReferenceET") + " (mm)",
                  ].map((col) => (
                    <th scope="col" key={col}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dailyDates.map((date, i) => (
                  <tr key={String(date)}>
                    <th scope="row">{day(date)}</th>
                    {[
                      "temperature_2m_min",
                      "temperature_2m_max",
                      "precipitation_sum",
                      "et0_fao_evapotranspiration",
                    ].map((key) => {
                      const value = dailyValue(key, i);
                      return (
                        <td key={key}>
                          {typeof value === "number" && Number.isFinite(value)
                            ? value.toFixed(2)
                            : t("sciNotReported")}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableRegion>
        </details>
      )}
      <WeatherHourTable
        hourly={obj(weatherData.hourly)}
        units={obj(weatherData.hourly_units)}
        calendar={calendar}
      />
      {current.start !== undefined && (
        <section className="space-y-2">
          {data.model === "ERA5" && <p>ERA5 · {number(data.nominal_grid_degrees)}° · UTC</p>}
          {[current, comparison].map((period, index) => (
            <div key={index} className="border-b border-border pb-2">
              <p>
                {label(period.start)} – {label(period.end)} · {language === "ta" ? "மழை" : "Rain"}{" "}
                {number(period.rain_mm)} mm ·{" "}
                {language === "ta" ? "மழை கழித்த குறிப்பு ஆவியீர்ப்பு" : "Rain minus reference ET"}{" "}
                {number(period.rain_minus_et0_mm)} mm
              </p>
              {period.temperature != null && (
                <p>
                  {language === "ta"
                    ? "சராசரி தினசரி குறைந்த / அதிக வெப்பநிலை"
                    : "Mean daily minimum / maximum temperature"}{" "}
                  {number(obj(period.temperature).mean_daily_min_c)} /{" "}
                  {number(obj(period.temperature).mean_daily_max_c)} °C
                </p>
              )}
              {typeof period.retrieved_at === "string" && (
                <p className="text-sm text-muted-foreground">
                  {language === "ta" ? "மூலத்திலிருந்து பெற்ற நேரம்" : "Provider retrieval"}:{" "}
                  {day(period.retrieved_at)}
                  {period.cache_hit === true ? (language === "ta" ? " · சேமித்த தரவு" : " · cached") : ""}
                </p>
              )}
            </div>
          ))}
          <p>
            {language === "ta"
              ? "ஒப்பீட்டு ஆண்டை விட மழைப் பற்றாக்குறை"
              : "Rainfall shortfall relative to the comparison year"}
            : {number(data.rainfall_shortfall_mm)} mm.
          </p>
        </section>
      )}
      {properties.length > 0 && (
        <SoilIntelligence properties={properties} texture={texture} resolution={data.resolution_m} />
      )}
      {properties.length > 0 && (
        <div>
          <p>
            {text("SoilGrids modeled texture", "SoilGrids மண் அமைப்பு மதிப்பீடு")}:{" "}
            {texture.status === "available"
              ? tr(label(texture.class).toLowerCase())
              : tr(label(texture.reason))}
            . {text("Grid resolution", "கட்டத் தரவின் இடைவெளி")} {number(data.resolution_m, 0)} m.
          </p>
          <DataTableRegion label={text("Soil values by depth", "ஆழம் வாரியான மண் மதிப்புகள்")}>
            <table className={tableClass}>
              <caption>
                {text(
                  "Modeled means and 5th to 95th percentile estimates by depth",
                  "ஆழம் வாரியாக மாதிரி சராசரிகளும் 5 முதல் 95 வரையிலான சதவீதப் புள்ளிகளும்",
                )}
              </caption>
              <thead>
                <tr>
                  {[
                    text("Property", "பண்பு"),
                    text("Depth", "ஆழம்"),
                    t("sciUnit"),
                    t("sciMean"),
                    text("5th percentile", "5 ஆம் சதவீதப் புள்ளி"),
                    text("95th percentile", "95 ஆம் சதவீதப் புள்ளி"),
                  ].map((col) => (
                    <th scope="col" key={col}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {properties.map((row) => (
                  <tr key={String(row.property) + String(row.depth)}>
                    <th scope="row">
                      {text(
                        ...(soilNames[String(row.property)] ?? [label(row.property), label(row.property)]),
                      )}
                    </th>
                    <td>{label(row.depth)}</td>
                    <td>{label(row.unit)}</td>
                    <td>{number(row.mean)}</td>
                    <td>{number(row["Q0.05"])}</td>
                    <td>{number(row["Q0.95"])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableRegion>
        </div>
      )}
      {mode === "professional" && data.status === "available" && (
        <details>
          <summary>{t("evidenceDetails")}</summary>
          <pre className="text-xs max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-background/70 p-4">
            {JSON.stringify(data, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}
