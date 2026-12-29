"use client";

import { useDay } from "@/components/FieldFindings";
import { useLanguage } from "@/components/providers/Language";
import { translateScientific } from "@/services/scientificMessages";

import { useState, type FormEvent } from "react";
import { Line, LineChart, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { backendApi, errorMessage } from "@/services/api";
import { Panel, Message, actionClass, quietActionClass, fieldClass } from "@/components/ui/Workspace";

type Row = {
  state: string;
  district: string;
  market: string;
  commodity: string;
  variety: string;
  grade: string;
  observed_date: string;
  modal_price: number;
  min_price?: number;
  max_price?: number;
  modal_inr_per_kg: number;
  source?: string;
  license?: string;
  attribution?: string;
  provider_retrieved_at?: string;
};

type Prices = {
  status: string;
  reason?: string;
  records?: Row[];
  next_offset?: number | null;
  source?: string;
  mode?: string;
  warning?: string;
  truncated?: boolean;
  limitations?: string;
};

type Catalogue = {
  commodities: string[];
  source?: string;
  warning?: string;
};

type Forecast = {
  status: string;
  reason?: string;
  date?: string;
  calendar_timezone?: string;
  last_reported_date?: string;
  estimate?: number;
  evaluation_samples?: number;
  method?: string;
  absolute_error_p90?: number;
  mae?: {
    persistence: number;
    recent_median: number;
    weekly_naive?: number;
  };
};

type Statistics = {
  status: string;
  reason?: string;
  reported_dates?: number;
  first_reported_date?: string;
  last_reported_date?: string;
  calendar_span_days?: number;
  missing_dates?: number;
  coverage_percent?: number;
  minimum_modal_price?: number;
  maximum_modal_price?: number;
  mean_modal_price?: number;
  median_modal_price?: number;
  observed_change_percent?: number | null;
  daily_change_volatility_percent?: number | null;
  consecutive_change_samples?: number;
  forecast_ready?: boolean;
  forecast_reason?: string;
  minimum_forecast_dates?: number;
  additional_dates_required?: number;
  limit_reached?: boolean;
  limitations?: string;
};

type Query = {
  state: string;
  commodity: string;
  district: string;
  date: string;
};

const currency = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

const seriesKey = (r: Row) => [r.state, r.district, r.market, r.commodity, r.variety, r.grade].join(" / ");

export default function CommodityIntel() {
  const day = useDay();
  const { language, t, text } = useLanguage();
  const tr = (value?: string | null) => translateScientific(language, value ?? "");
  const [statistics, setStatistics] = useState<Statistics | null>(null);
  const [result, setResult] = useState<Prices | null>(null);
  const [selected, setSelected] = useState("");
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [comparison, setComparison] = useState<Row[] | null>(null);
  const [catalogue, setCatalogue] = useState<string[]>([]);
  const [catalogueNotice, setCatalogueNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState<Query>({
    state: "Tamil Nadu",
    commodity: "",
    district: "",
    date: "",
  });

  const records = result?.records ?? [];
  const series = Array.from(new Set(records.map(seriesKey)));

  const chart = records
    .filter((row) => seriesKey(row) === (selected || series[0]))
    .sort((a, b) => a.observed_date.localeCompare(b.observed_date));

  const last = chart.at(-1);

  const chartPoints: {
    observed_date: string;
    modal_price: number | null;
  }[] = [];

  for (let i = 0; i < chart.length; i++) {
    const current = chart[i];

    if (i > 0) {
      const previous = Date.parse(chart[i - 1].observed_date);
      const next = Date.parse(current.observed_date);

      if (next - previous > 86400000) {
        chartPoints.push({
          observed_date: new Date(previous + 86400000).toISOString().slice(0, 10),
          modal_price: null,
        });
      }
    }

    chartPoints.push({
      observed_date: current.observed_date,
      modal_price: current.modal_price,
    });
  }

  function updateQuery(key: keyof Query, value: string) {
    setQuery((previous) => ({
      ...previous,
      [key]: value,
      ...(key === "state" ? { commodity: "", district: "" } : {}),
    }));

    setResult(null);
    setSelected("");
    setForecast(null);
    setStatistics(null);
    setComparison(null);
    setError("");

    if (key === "state") {
      setCatalogue([]);
      setCatalogueNotice("");
    }
  }

  async function discover() {
    setBusy(true);
    setError("");
    setCatalogue([]);
    setCatalogueNotice("");

    try {
      const { data } = await backendApi.get<{ data: Catalogue }>("/intelligence/commodity/catalogue", {
        params: { state: query.state.trim() },
      });

      setCatalogue(data.data.commodities);
      setCatalogueNotice(
        data.data.warning ||
          `${data.data.commodities.length} reported commodities. ${data.data.source ?? ""}`,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function retrieve(mode: "prices" | "history", offset = 0) {
    setBusy(true);
    setError("");
    setForecast(null);
    setStatistics(null);
    setComparison(null);
    setSelected("");
    setResult(null);

    try {
      const params = {
        state: query.state.trim(),
        ...(query.commodity.trim()
          ? {
              commodity: query.commodity.trim(),
            }
          : {}),
        ...(query.district.trim()
          ? {
              district: query.district.trim(),
            }
          : {}),
        ...(query.date ? { date: query.date } : {}),
        ...(offset ? { offset } : {}),
      };

      const { data } = await backendApi.get<{ data: Prices }>("/intelligence/commodity/" + mode, { params });

      setResult(data.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void retrieve("history");
  }

  async function related(mode: "compare" | "forecast" | "statistics") {
    if (!last) return;

    setBusy(true);
    setError("");

    const { state, commodity, variety, grade, district, market, observed_date } = last;

    try {
      const params = {
        state,
        commodity,
        variety,
        grade,
        ...(mode === "compare" ? { date: observed_date } : { district, market }),
      };

      if (mode === "compare") {
        const { data } = await backendApi.get<{ data: Prices }>("/intelligence/commodity/compare", {
          params,
        });

        setComparison(data.data.records ?? []);
      } else if (mode === "statistics") {
        const { data } = await backendApi.get<{ data: Statistics }>("/intelligence/commodity/statistics", {
          params,
        });

        setStatistics(data.data);
      } else {
        const { data } = await backendApi.get<{ data: Forecast }>("/intelligence/commodity/forecast", {
          params,
        });

        setForecast(data.data);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel>
      <h2 className="text-xl font-semibold">{t("marketWholesale")}</h2>

      <p>
        {text(
          "Reported wholesale modal prices use INR per quintal (100 kg). These are not guaranteed selling prices.",
          "பதிவான மொத்த விலைகள் 100 கிலோவுக்கான ரூபாயில் உள்ளன. விற்பனை விலைக்கு உத்தரவாதமில்லை.",
        )}
      </p>

      <form onSubmit={submit} className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <label>
            {t("marketState")}
            <input
              className={fieldClass}
              required
              maxLength={100}
              disabled={busy}
              value={query.state}
              onChange={(e) => updateQuery("state", e.target.value)}
            />
          </label>

          <label>
            {t("marketCommodity")}
            <input
              className={fieldClass}
              maxLength={100}
              disabled={busy}
              list="agrivision-commodity-catalogue"
              placeholder={t("marketSearch")}
              value={query.commodity}
              onChange={(e) => updateQuery("commodity", e.target.value)}
            />
            <datalist id="agrivision-commodity-catalogue">
              {catalogue.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>

          <label>
            {t("marketDistrict")}
            <input
              className={fieldClass}
              maxLength={100}
              disabled={busy}
              placeholder={t("marketAllDistricts")}
              value={query.district}
              onChange={(e) => updateQuery("district", e.target.value)}
            />
          </label>

          <label>
            {t("marketDate")}
            <input
              type="date"
              className={fieldClass}
              disabled={busy}
              max={new Date().toISOString().slice(0, 10)}
              value={query.date}
              onChange={(e) => updateQuery("date", e.target.value)}
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={quietActionClass}
            disabled={busy || !query.state.trim()}
            onClick={() => void discover()}
          >
            {t("marketDiscover")}
          </button>

          <button className={actionClass} disabled={busy || !query.state.trim()}>
            {t("marketHistory")}
          </button>

          <button
            type="button"
            className={quietActionClass}
            disabled={busy || !query.state.trim()}
            onClick={() => void retrieve("prices")}
          >
            {t("marketRetrieve")}
          </button>

          {result?.next_offset != null && (
            <button
              type="button"
              className={quietActionClass}
              disabled={busy}
              onClick={() => void retrieve("prices", result.next_offset ?? 0)}
            >
              {t("marketNextPage")}
            </button>
          )}
        </div>
      </form>

      <Message loading={busy} error={error} />

      {catalogueNotice && <p role="status">{catalogueNotice}</p>}

      {result?.source && (
        <p>
          {t("sciSource")}: {result.source}
        </p>
      )}

      {result?.mode === "saved" && (
        <p>{text("Showing stored observations.", "சேமித்த பதிவுகள் காட்டப்படுகின்றன.")}</p>
      )}

      {result?.warning && <p role="status">{result.warning}</p>}

      {result?.truncated && (
        <p role="status">
          {text(
            "Provider coverage is incomplete. Narrow the commodity or district filters.",
            "தரவு முழுமையாக இல்லை. விளைபொருள் அல்லது மாவட்ட வடிகட்டியைச் சுருக்கவும்.",
          )}
        </p>
      )}

      {result?.limitations && <p>{tr(result.limitations)}</p>}

      {result?.status === "unavailable" && (
        <p role="status">{tr(result.reason || "No matching wholesale observations.")}</p>
      )}

      {last && (
        <>
          <label>
            {t("marketSeries")}
            <select
              className={fieldClass}
              disabled={busy}
              value={selected || series[0]}
              onChange={(e) => {
                setSelected(e.target.value);
                setForecast(null);
                setStatistics(null);
                setComparison(null);
              }}
            >
              {series.map((key) => (
                <option key={key}>{key}</option>
              ))}
            </select>
          </label>

          <div className="space-y-1 text-sm">
            <p>
              {text("Observation source:", "பதிவின் ஆதாரம்:")} {last.source || "Source not recorded"}
            </p>
            {last.license && <p>License: {last.license}</p>}
            {last.attribution && <p>{last.attribution}</p>}
            {last.provider_retrieved_at && (
              <p>
                {text("Provider retrieval:", "மூலத்திலிருந்து பெற்ற நேரம்:")} {day(last.provider_retrieved_at)}
              </p>
            )}
          </div>

          <p>
            {text("Latest in this series:", "இந்தத் தொடரின் சமீபத்திய பதிவு:")} {last.observed_date}, INR{" "}
            {currency.format(last.modal_price)}/quintal or INR {currency.format(last.modal_inr_per_kg)}/kg.
          </p>
          {typeof last.min_price === "number" && typeof last.max_price === "number" && (
            <p className="text-sm">
              {text("Reported daily range", "பதிவான தினசரி விலை வரம்பு")}: INR{" "}
              {currency.format(last.min_price)} – {currency.format(last.max_price)} /{" "}
              {text("quintal", "குவிண்டால்")}.{" "}
              {text(
                "Provider minimum and maximum for this variety/grade, not a confidence interval or expected selling price.",
                "இந்த ரகம் மற்றும் தரத்திற்கான மூலத்தின் குறைந்தபட்ச, அதிகபட்ச விலைகள்; நம்பக இடைவெளியோ எதிர்பார்க்கப்படும் விற்பனை விலையோ அல்ல.",
              )}
            </p>
          )}

          {chart.length > 1 && (
            <div
              className="min-w-0"
              aria-label={text(
                "Reported AGMARKNET modal price in INR per quintal by market date",
                "சந்தைத் தேதி வாரியாகப் பதிவான AGMARKNET நடப்பு விலை, ரூபாய்/குவிண்டால்",
              )}
            >
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={chartPoints}>
                  <XAxis dataKey="observed_date" />
                  <YAxis width={65} />
                  <Tooltip />
                  <Line
                    dataKey="modal_price"
                    name="INR/quintal"
                    stroke="var(--data-1)"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    type="linear"
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <details>
            <summary>{text("Reported dates and prices", "பதிவான தேதிகளும் விலைகளும்")}</summary>
            <ul>
              {chart.map((row) => (
                <li key={row.observed_date}>
                  {row.observed_date}: INR {currency.format(row.modal_price)}/quintal
                </li>
              ))}
            </ul>
          </details>

          <div className="flex flex-wrap gap-2">
            <button className={quietActionClass} disabled={busy} onClick={() => void related("compare")}>
              {text("Compare same grade and variety on", "ஒரே தரம் மற்றும் ரகத்தை ஒப்பிடும் நாள்")}{" "}
              {last.observed_date}
            </button>

            <button className={quietActionClass} disabled={busy} onClick={() => void related("statistics")}>
              {t("marketAnalyse")}
            </button>

            <button className={actionClass} disabled={busy} onClick={() => void related("forecast")}>
              {t("marketForecast")}
            </button>
          </div>
        </>
      )}

      {comparison && (
        <ul aria-label="Comparable market prices">
          {comparison.length ? (
            comparison.map((row) => (
              <li key={seriesKey(row)}>
                {row.market}, {row.district}: INR {currency.format(row.modal_price)}/quintal
              </li>
            ))
          ) : (
            <li>{text("No comparable market reports.", "ஒப்பிடக்கூடிய சந்தை அறிக்கைகள் இல்லை.")}</li>
          )}
        </ul>
      )}

      {statistics && (
        <section className="space-y-3" aria-label={t("marketAnalytics")}>
          <h3 className="text-lg font-semibold">{t("marketAnalytics")}</h3>

          {statistics.status !== "available" ? (
            <p role="status">{tr(statistics.reason)}</p>
          ) : (
            <>
              <p className="text-sm">
                {statistics.first_reported_date} to {statistics.last_reported_date}
              </p>

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  [t("marketMinimum"), statistics.minimum_modal_price],
                  [t("marketMaximum"), statistics.maximum_modal_price],
                  [t("marketMean"), statistics.mean_modal_price],
                  [t("marketMedian"), statistics.median_modal_price],
                ].map(([label, value]) => (
                  <div key={String(label)} className="agri-insight">
                    <p className="text-sm">{label}</p>
                    <p className="text-lg font-semibold">
                      {typeof value === "number"
                        ? `INR ${currency.format(value / 100)}/kg`
                        : t("sciNotAvailable")}
                    </p>
                  </div>
                ))}

                <div className="agri-insight">
                  <p className="text-sm">{t("marketChange")}</p>
                  <p className="text-lg font-semibold">
                    {statistics.observed_change_percent == null
                      ? t("sciNotAvailable")
                      : `${currency.format(statistics.observed_change_percent)}%`}
                  </p>
                </div>

                <div className="agri-insight">
                  <p className="text-sm">{t("marketVolatility")}</p>
                  <p className="text-lg font-semibold">
                    {statistics.daily_change_volatility_percent == null
                      ? t("sciNotAvailable")
                      : `${currency.format(statistics.daily_change_volatility_percent)}%`}
                  </p>
                  <p className="text-xs">
                    {statistics.consecutive_change_samples}{" "}
                    {text("consecutive-day changes", "தொடர்ச்சியான நாள் மாற்றங்கள்")}
                  </p>
                </div>
              </div>

              <div className="agri-insight space-y-2">
                <h4 className="font-semibold">{t("marketCoverage")}</h4>
                <p>
                  {statistics.reported_dates} {text("reported dates across", "பதிவு நாட்கள், மொத்தம்")}{" "}
                  {statistics.calendar_span_days} {text("calendar days.", "நாட்கள்.")}
                </p>
                <progress
                  className="w-full"
                  max={100}
                  value={statistics.coverage_percent ?? 0}
                  aria-label={t("marketCoverage")}
                />
                <p>
                  {currency.format(statistics.coverage_percent ?? 0)}% coverage; {statistics.missing_dates}{" "}
                  {text("missing dates.", "பதிவில்லாத நாட்கள்.")}
                </p>
              </div>

              <div className="agri-insight space-y-2">
                <h4 className="font-semibold">{t("marketReadiness")}</h4>
                <progress
                  className="w-full"
                  max={statistics.minimum_forecast_dates ?? 30}
                  value={Math.min(statistics.reported_dates ?? 0, statistics.minimum_forecast_dates ?? 30)}
                  aria-label="Minimum forecast observation count"
                />
                <p>
                  {statistics.reported_dates} {text("reported dates;", "பதிவான நாட்கள்;")}{" "}
                  {statistics.minimum_forecast_dates} {text("minimum required.", "குறைந்தபட்சத் தேவை.")}
                </p>
                <p>
                  {statistics.forecast_ready
                    ? tr("Forecast evidence checks passed.")
                    : tr(statistics.forecast_reason)}
                </p>
                <p className="text-sm">
                  {text(
                    "Sample count alone does not establish forecast reliability.",
                    "பதிவுகளின் எண்ணிக்கை மட்டும் முன்னறிவிப்பின் நம்பகத்தன்மையை உறுதிப்படுத்தாது.",
                  )}
                </p>
              </div>

              {statistics.limit_reached && (
                <p>
                  {text(
                    "Statistics are limited to the latest 500 observations.",
                    "சமீபத்திய 500 பதிவுகள் மட்டுமே கணக்கில் உள்ளன.",
                  )}
                </p>
              )}

              <p className="text-sm">{tr(statistics.limitations)}</p>
            </>
          )}
        </section>
      )}

      {forecast && (
        <div role="status" className="space-y-1">
          {forecast.estimate === undefined ? (
            <p>{tr(forecast.reason || "Insufficient forecast evidence.")}</p>
          ) : (
            <>
              <p>
                {forecast.date} {forecast.calendar_timezone === "Asia/Kolkata" ? "IST" : ""}: INR{" "}
                {currency.format(forecast.estimate)}/quintal.
              </p>
              <p>
                {t("sciMethod")}: {tr(forecast.method)}
              </p>
              <p>
                {language === "ta" ? "மதிப்பீடு செய்த நாட்கள்" : "Evaluated days"}: {forecast.evaluation_samples}
              </p>
              {forecast.last_reported_date && (
                <p>
                  {language === "ta" ? "கடைசி விலை அறிக்கை" : "Last price report"}:{" "}
                  {forecast.last_reported_date}
                </p>
              )}
              {forecast.mae && (
                <p>
                  {language === "ta"
                    ? "சராசரி முழுப் பிழை (கடைசி விலை / இடைநிலை)"
                    : "Mean absolute error (last price / recent median)"}
                  :{currency.format(forecast.mae.persistence)} /{currency.format(forecast.mae.recent_median)}
                </p>
              )}
              {typeof forecast.mae?.weekly_naive === "number" && (
                <p>
                  {language === "ta"
                    ? "முந்தைய வாரத்தின் அதே நாளைப் பயன்படுத்தும் முறையின் சராசரி முழுப் பிழை"
                    : "Mean absolute error using the same weekday last week"}
                  : INR {currency.format(forecast.mae.weekly_naive)}/quintal.
                </p>
              )}
              {forecast.absolute_error_p90 !== undefined && (
                <p>
                  {text("90th percentile absolute error: INR", "முழுமைப் பிழையின் 90 ஆம் சதவீதப் புள்ளி: ரூ.")}{" "}
                  {currency.format(forecast.absolute_error_p90)}/quintal.{" "}
                  {text(
                    "This describes past tests. It is not a price range for this date.",
                    "இது முந்தைய சோதனைகளை விவரிக்கிறது. இந்தத் தேதிக்கான விலை வரம்பு அல்ல.",
                  )}
                </p>
              )}
              <p>
                {text(
                  "Historical model estimate, not a guaranteed future price.",
                  "வரலாற்று மாதிரி மதிப்பீடு. எதிர்கால விலைக்கு உத்தரவாதமில்லை.",
                )}
              </p>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}
