"use client";

import ScienceDisplay from "@/components/ScienceDisplay";
import FarmAssessment from "@/components/FarmAssessment";
import FarmTwin from "@/components/FarmTwin";
import CropPhotoCheck from "@/components/CropPhotoCheck";
import YieldEstimate from "@/components/YieldEstimate";
import CropCalendar from "@/components/CropCalendar";
import CropWaterPlanner from "@/components/CropWaterPlanner";
import SatelliteCollection from "@/components/SatelliteCollection";
import { useExperience } from "@/components/providers/Experience";
import RadarCatalogue from "@/components/RadarCatalogue";
import FieldPlate from "@/components/maps/FieldPlate";
import SatelliteWorkspace from "@/components/maps/SatelliteWorkspace";
import FieldFindings, { useDay } from "@/components/FieldFindings";
import { EvidenceDates, WeekAhead } from "@/components/FieldToday";
import { useBrief } from "@/hooks/useBrief";
import { useState, useEffect, useRef } from "react";
import { useLanguage } from "@/components/providers/Language";
import { backendApi, errorMessage } from "@/services/api";
import type { Farm, ScienceResult, Acquisition } from "@/services/types";
import { Panel, Message, fieldClass, actionClass, quietActionClass } from "@/components/ui/Workspace";

type ResultState = {
  data?: ScienceResult;
  loading?: boolean;
  error?: string;
};

const sections: [string, string, string][] = [
  ["weather", "Current and forecast weather", "தற்போதைய மற்றும் வரும் நாட்களின் வானிலை"],
  ["soil", "Soil estimates", "மண் மதிப்பீடுகள்"],
  ["observations", "Observation history", "பதிவுகளின் வரலாறு"],
  ["vegetation", "Monthly vegetation and moisture", "மாதாந்திரப் பசுமையும் ஈரப்பதமும்"],
  ["forecast", "Vegetation forecast", "பசுமைக் கணிப்பு"],
  ["historical-weather", "Historical weather", "கடந்தகால வானிலை"],
  ["climate-comparison", "Climate comparison", "காலநிலை ஒப்பீடு"],
  ["satellite/process", "Processed satellite observation", "செயலாக்கிய செயற்கைக்கோள் பதிவு"],
];

function dateAgo(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function normalize(data: unknown): ScienceResult {
  if (Array.isArray(data)) {
    return {
      status: data.length ? "available" : "unavailable",
      observations: data,
      reason: data.length ? undefined : "No processed observations stored",
    };
  }
  return data as ScienceResult;
}

async function retrieve(
  farmId: string,
  kind: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<ScienceResult> {
  const path = "/intelligence/" + farmId + "/";
  const response =
    kind === "vegetation" || kind === "observations"
      ? await backendApi.get(path + kind, { params: payload, signal })
      : await backendApi.post(path + (kind === "historical-weather" ? "weather" : kind), payload, { signal });
  const normalized = normalize(response.data.data);
  return kind === "observations" ? { ...normalized, next_cursor: response.data.next_cursor } : normalized;
}

export default function FarmIntelligence({
  farmId,
  crop,
  district,
  farm,
}: {
  farmId: string;
  crop: string;
  district: string;
  farm?: Farm;
}) {
  const [showSpatial, setShowSpatial] = useState(false);
  const [spatialRevision, setSpatialRevision] = useState(0);
  const { brief, checking, error: briefError, reload } = useBrief(farmId);
  const vegetation = brief?.items.filter((item) => item.category === "vegetation") ?? [];
  const others = brief?.items.filter((item) => item.category !== "vegetation") ?? [];
  const day = useDay();
  const { text } = useLanguage(),
    mode = useExperience();
  const [openRecords, setOpenRecords] = useState(false),
    records = mode === "professional" || openRecords;
  const [sensor, setSensor] = useState("sentinel-2");
  const [tab, setActiveTab] = useState("overview");
  const [visitedTabs, setVisitedTabs] = useState<string[]>(["overview"]);

  function setTab(next: string) {
    setVisitedTabs((previous) => (previous.includes(next) ? previous : [...previous, next]));
    setActiveTab(next);
  }
  const [overviewRequested, setOverviewRequested] = useState(false);
  const loadedEnvironment = useRef(new Set<string>());

  const tabs = [
    ["overview", text("Overview", "கண்ணோட்டம்")],
    ["environment", text("Weather & soil", "வானிலை மற்றும் மண்")],
    ["satellite", text("Satellite intelligence", "செயற்கைக்கோள் ஆய்வு")],
    ["planning", text("Crop planning", "பயிர்த் திட்டமிடல்")],
  ];
  const [start, setStart] = useState(() => dateAgo(14));
  const [end, setEnd] = useState(() => dateAgo(1));
  const [cloud, setCloud] = useState(100);
  const [baseline, setBaseline] = useState(() => new Date().getUTCFullYear() - 1);

  const [results, setResults] = useState<Record<string, ResultState>>({
    weather: {},
    soil: {},
    observations: {},
  });

  const [acquisitions, setAcquisitions] = useState<Acquisition[]>([]);
  const [searchStatus, setSearchStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const nextAcquisition = acquisitions.find((item) => !item.stored);

  const validDates = Boolean(
    start &&
    end &&
    start <= end &&
    end <= dateAgo(0) &&
    (Date.parse(end) - Date.parse(start)) / 86400000 <= 365,
  );
  const span = (Date.parse(end) - Date.parse(start)) / 86400000;
  const validHistory = validDates && end < dateAgo(0) && span <= 365;
  const validClimate =
    validHistory &&
    start.slice(0, 4) === end.slice(0, 4) &&
    Number.isInteger(baseline) &&
    baseline >= 1940 &&
    baseline < Number(start.slice(0, 4));

  useEffect(() => {
    const controller = new AbortController();

    const kinds = tab === "environment" ? ["weather", "soil"] : tab === "satellite" ? ["observations"] : [];

    for (const kind of kinds) {
      if (loadedEnvironment.current.has(kind)) continue;
      queueMicrotask(() => {
        if (controller.signal.aborted) return;
        setResults((previous) => ({
          ...previous,
          [kind]: { ...previous[kind], loading: true, error: undefined },
        }));
        void retrieve(farmId, kind, {}, controller.signal)
          .then((data) => {
            if (!controller.signal.aborted) {
              if (tab === "environment" && data.status === "available") loadedEnvironment.current.add(kind);
              setResults((previous) => ({
                ...previous,
                [kind]: { data, loading: false },
              }));
            }
          })
          .catch((err) => {
            if (!controller.signal.aborted) {
              setResults((previous) => ({
                ...previous,
                [kind]: {
                  loading: false,
                  error: errorMessage(err),
                },
              }));
            }
          });
      });
    }

    return () => controller.abort();
  }, [farmId, tab]);

  async function request(kind: string, item?: string, period?: { start_date: string; end_date: string }) {
    setBusy(true);

    setResults((previous) => ({
      ...previous,
      [kind]: { ...previous[kind], loading: true, error: undefined },
    }));

    if (kind === "satellite/search") {
      setSearchStatus(text("Searching satellite catalogues…", "செயற்கைக்கோள் பட்டியல்கள் தேடப்படுகின்றன…"));
      setAcquisitions([]);
    }

    try {
      const payload = kind.startsWith("satellite")
        ? { sensor, start_date: start, end_date: end, max_cloud: cloud, ...(item ? { item_id: item } : {}) }
        : kind === "historical-weather"
          ? { start_date: start, end_date: end }
          : kind === "climate-comparison"
            ? { start_date: start, end_date: end, baseline_year: baseline }
            : kind === "forecast" || kind === "vegetation"
              ? { sensor }
              : kind === "observations" && item
                ? { cursor: item }
                : {};

      const data = await retrieve(farmId, kind, period ?? payload);

      if (kind === "satellite/search") {
        const rows = Array.isArray(data.observations) ? (data.observations as Acquisition[]) : [];
        setAcquisitions(rows);
        setSearchStatus(
          rows.length
            ? text(`${rows.length} acquisitions found`, `${rows.length} பதிவுகள் கிடைத்தன`)
            : data.reason || text("No matching acquisitions found", "பொருந்தும் பதிவுகள் இல்லை"),
        );
      }

      if (kind === "satellite/process" && data.indices) {
        setSpatialRevision((value) => value + 1);
        reload();
        setAcquisitions((items) => items.map((a) => (a.item_id === item ? { ...a, stored: true } : a)));

        const history = await retrieve(farmId, "observations");
        setResults((previous) => ({
          ...previous,
          observations: { data: history },
        }));
      }

      setResults((previous) => {
        const older = kind === "observations" && item ? previous[kind]?.data?.observations : undefined;
        return {
          ...previous,
          [kind]: {
            data:
              Array.isArray(older) && Array.isArray(data.observations)
                ? {
                    ...data,
                    status: "available",
                    reason: undefined,
                    observations: [...older, ...data.observations],
                  }
                : data,
            loading: false,
          },
        };
      });
    } catch (err) {
      const message = errorMessage(err);

      if (kind === "satellite/search") setSearchStatus(message);

      setResults((previous) => ({
        ...previous,
        [kind]: {
          ...previous[kind],
          loading: false,
          error: message,
        },
      }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <nav aria-label={text("Monitoring sections", "கண்காணிப்புப் பிரிவுகள்")} className="vision-tabs">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={(event) => {
              setTab(id);
              event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      {farm && (tab === "overview" || (tab === "satellite" && !showSpatial)) && (
        <section
          className="vision-observatory"
          aria-label={text("Newest clear image of this field", "இந்த வயலின் சமீபத்திய தெளிவான படம்")}
        >
          <FieldPlate farm={farm} image={brief?.image} loading={checking} height="clamp(280px,48vh,560px)" />
          <div>
            <h2 className="vision-display">{text("What the satellite saw", "செயற்கைக்கோள் கண்டது")}</h2>
            {!brief && <Message loading={checking} error={briefError} />}
            <FieldFindings items={vegetation} />
            {brief && !vegetation.length && (
              <p>
                {checking
                  ? text("Looking for the newest clear image…", "சமீபத்திய தெளிவான படம் தேடப்படுகிறது…")
                  : text(
                      "No image evidence is available for this field yet.",
                      "இந்த வயலுக்குப் படத் தகவல் இன்னும் இல்லை.",
                    )}
              </p>
            )}
            <button
              className={tab === "satellite" ? actionClass : quietActionClass}
              type="button"
              onClick={() => {
                setTab("satellite");
                setShowSpatial(true);
              }}
            >
              {text("Open satellite imagery", "செயற்கைக்கோள் படங்களைத் திறக்கவும்")}
            </button>
          </div>
        </section>
      )}

      {tab === "overview" && brief && (
        <>
          <WeekAhead
            days={brief.days}
            source={brief.sources?.weather?.source}
            at={brief.sources?.weather?.retrieved_at}
          />
          <div className="field-day-body">
            <section className="field-day-main">
              <h2>{text("Weather, water, soil and prices", "வானிலை, நீர், மண், விலை")}</h2>
              <FieldFindings items={others} />
            </section>
            <section className="field-day-side">
              <div>
                <h2>{text("How fresh this is", "இத்தகவல் எவ்வளவு புதியது")}</h2>
                <EvidenceDates brief={brief} checking={checking} />
                {briefError && <Message error={briefError} />}
              </div>
              {!overviewRequested && (
                <div>
                  <h2>{text("Your field outlook", "உங்கள் வயலின் நிலவரம்")}</h2>
                  <p>
                    {text(
                      "Open every measurement, method and limit behind these findings.",
                      "இக்குறிப்புகளுக்கான எல்லா அளவீடுகள், முறைகள், வரம்புகளைத் திறக்கவும்.",
                    )}
                  </p>
                  <button type="button" className={actionClass} onClick={() => setOverviewRequested(true)}>
                    {text("Load field outlook", "வயல் நிலவரத்தைப் பார்க்கவும்")}
                  </button>
                </div>
              )}
            </section>
          </div>
        </>
      )}
      {tab === "overview" && !brief && !overviewRequested && (
        <button type="button" className={quietActionClass} onClick={() => setOverviewRequested(true)}>
          {text("Load field outlook", "வயல் நிலவரத்தைப் பார்க்கவும்")}
        </button>
      )}

      <div hidden={tab !== "overview"} className="space-y-5">
        {overviewRequested && (
          <FarmAssessment key={farmId} farmId={farmId} rainfall={results["rainfall-context"]?.data} />
        )}
        {overviewRequested && (
          <Panel>
            <h2 className="text-xl font-semibold">
              {text("Historical rainfall context", "மழைப்பொழிவு வரலாற்று ஒப்பீடு")}
            </h2>
            <button
              type="button"
              className={actionClass}
              disabled={busy}
              onClick={() => void request("rainfall-context")}
            >
              {text("Compare rainfall with 1991–2020", "மழைப்பொழிவை 1991–2020 காலத்துடன் ஒப்பிடு")}
            </button>
            {results["rainfall-context"]?.loading && (
              <p role="status">{text("Loading rainfall history…", "மழைப்பொழிவு வரலாறு ஏற்றப்படுகிறது…")}</p>
            )}
            {results["rainfall-context"]?.error && <p role="alert">{results["rainfall-context"].error}</p>}
            {results["rainfall-context"]?.data && <ScienceDisplay data={results["rainfall-context"].data} />}
          </Panel>
        )}
        {tab === "overview" && farmId && <FarmTwin farmId={farmId} />}
        {tab === "overview" && farmId && <CropPhotoCheck farmId={farmId} />}
      </div>

      {tab === "satellite" && farm && showSpatial && (
        <SatelliteWorkspace key={farmId + ":" + spatialRevision} farm={farm} />
      )}

      {tab === "satellite" && farm && !records && (
        <button type="button" className={quietActionClass} onClick={() => setOpenRecords(true)}>
          {text(
            "Show all records, image search and automatic collection",
            "எல்லாப் பதிவுகள், படத் தேடல், தானியங்கிச் சேகரிப்பைக் காட்டு",
          )}
        </button>
      )}

      {sections.slice(0, 5).map(([kind, en, ta]) => {
        const title = text(en, ta);
        const state = results[kind];
        const active =
          tab ===
          (kind === "weather" || kind === "soil"
            ? "environment"
            : kind === "forecast"
              ? "planning"
              : "satellite");

        return (
          <div key={kind} hidden={!active || (tab === "satellite" && !records)}>
            <Panel>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{title}</h2>
                <button
                  className={state?.data ? quietActionClass : actionClass}
                  aria-label={title}
                  disabled={busy || state?.loading}
                  onClick={() => void request(kind)}
                >
                  {state?.data ? text("Refresh", "புதுப்பிக்கவும்") : title}
                </button>
              </div>

              {(kind === "vegetation" || kind === "forecast") && (
                <p className="text-sm">
                  {text("Selected sensor", "தேர்ந்தெடுத்த உணரி")} · {sensor}.{" "}
                  {kind === "vegetation"
                    ? text(
                        "This summary uses up to 400 recent records. Open Observation history to browse earlier records.",
                        "இந்தச் சுருக்கம் சமீபத்திய 400 பதிவுகள் வரை பயன்படுத்துகிறது. பழைய பதிவுகளைக் காண பதிவுகள் வரலாற்றைத் திறக்கவும்.",
                      )
                    : text(
                        "The forecast considers up to 1,000 recent records and appears only when validation supports it.",
                        "இந்தக் கணிப்பு சமீபத்திய 1,000 பதிவுகள் வரை பரிசீலிக்கிறது. சரிபார்ப்பு ஆதரித்தால் மட்டுமே கணிப்பு காட்டப்படும்.",
                      )}
                </p>
              )}

              <Message loading={state?.loading} error={state?.error} />

              {state?.data
                ? active && <ScienceDisplay data={state.data} />
                : !state?.loading &&
                  !state?.error && <p>{text("No analysis requested yet.", "இன்னும் ஆய்வு கோரப்படவில்லை.")}</p>}
              {active && kind === "observations" && typeof state?.data?.next_cursor === "string" && (
                <button
                  type="button"
                  className={quietActionClass}
                  disabled={busy}
                  onClick={() => void request(kind, String(state.data?.next_cursor))}
                >
                  {text("Load earlier observations", "முந்தைய பதிவுகளை ஏற்றவும்")}
                </button>
              )}
            </Panel>
          </div>
        );
      })}

      <div hidden={tab !== "satellite" || !records} className="space-y-5">
        <details className="rounded-xl border border-border bg-card p-4">
          <summary className="cursor-pointer font-semibold">
            {text("How to read satellite results", "செயற்கைக்கோள் முடிவுகளைப் புரிந்துகொள்வது எப்படி")}
          </summary>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              {text(
                "NDVI describes greenness. Compare dates from the same sensor and processing method.",
                "NDVI தாவரப் பசுமையைக் குறிக்கிறது. ஒரே உணரி மற்றும் செயலாக்க முறையிலிருந்து கிடைத்த தேதிகளை ஒப்பிடுங்கள்.",
              )}
            </li>
            <li>
              {text(
                "NDMI responds to vegetation moisture. Confirm changes by inspecting the field.",
                "NDMI தாவர ஈரப்பத மாற்றங்களைப் பிரதிபலிக்கிறது. மாற்றங்களை வயலில் நேரடியாகச் சரிபார்க்கவும்.",
              )}
            </li>
            <li>
              {text(
                "Valid coverage is the share of field pixels usable for that observation. Clouds and shadows reduce coverage.",
                "பயன்படக்கூடிய பரப்பு என்பது தரமான படப்புள்ளிகள் உள்ள வயலின் பங்கு. மேகமும் நிழலும் இந்தப் பரப்பைக் குறைக்கும்.",
              )}
            </li>
          </ul>
        </details>
        <Panel>
          <h2 className="vision-display">{text("Satellite acquisitions", "செயற்கைக்கோள் பதிவுகள்")}</h2>

          <div className="grid sm:grid-cols-4 gap-4">
            <label>
              {text("Sensor", "உணரி")}
              <select
                className={fieldClass}
                disabled={busy}
                value={sensor}
                onChange={(e) => {
                  setSensor(e.target.value);
                  setAcquisitions([]);
                  setSearchStatus("");
                  setResults((previous) => ({
                    ...previous,
                    vegetation: {},
                    forecast: {},
                  }));
                }}
              >
                <option value="sentinel-2">Sentinel-2</option>
                <option value="landsat">Landsat 8/9</option>
              </select>
            </label>

            <label>
              {text("Start date", "தொடக்க தேதி")}
              <input
                type="date"
                className={fieldClass}
                max={end}
                disabled={busy}
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  setAcquisitions([]);
                  setSearchStatus("");
                }}
              />
            </label>

            <label>
              {text("End date", "முடிவு தேதி")}
              <input
                type="date"
                className={fieldClass}
                min={start}
                max={dateAgo(0)}
                disabled={busy}
                value={end}
                onChange={(e) => {
                  setEnd(e.target.value);
                  setAcquisitions([]);
                  setSearchStatus("");
                }}
              />
            </label>

            <label>
              {text("Max scene cloud %", "படத்தின் அதிகபட்ச மேக மூட்டம் (%)")}
              <input
                type="number"
                min={0}
                max={100}
                className={fieldClass}
                disabled={busy}
                value={cloud}
                onChange={(e) => {
                  setCloud(Number(e.target.value));
                  setAcquisitions([]);
                  setSearchStatus("");
                }}
              />
            </label>
          </div>

          {!validDates && (
            <p role="alert">
              {text(
                "Select a valid date range that does not end in the future.",
                "எதிர்காலத்தில் முடியாத செல்லுபடியான தேதிகளைத் தேர்ந்தெடுக்கவும்.",
              )}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              className={actionClass}
              disabled={busy || !validDates || cloud < 0 || cloud > 100}
              onClick={() => void request("satellite/search")}
            >
              {text("Search acquisitions", "செயற்கைக்கோள் பதிவுகளைத் தேடவும்")}
            </button>

            <button
              className={quietActionClass}
              disabled={busy || !validHistory}
              onClick={() => void request("historical-weather")}
            >
              {text(
                "Retrieve historical weather for these dates",
                "இந்தத் தேதிகளுக்கான வரலாற்று வானிலையைப் பெறவும்",
              )}
            </button>
          </div>

          {!validHistory && (
            <p className="text-sm">
              {text(
                "Historical weather requires completed dates covering no more than 366 calendar days.",
                "முடிந்த தேதிகளைத் தேர்ந்தெடுக்கவும். காலம் 366 நாட்களுக்கு மிகாமல் இருக்க வேண்டும்.",
              )}
            </p>
          )}

          <label>
            {text("Earlier comparison year", "ஒப்பிடுவதற்கான முந்தைய ஆண்டு")}
            <input
              type="number"
              min={1940}
              max={Number(start.slice(0, 4)) - 1}
              disabled={busy}
              className={fieldClass}
              value={baseline}
              onChange={(e) => setBaseline(Number(e.target.value))}
            />
          </label>

          <button
            className={quietActionClass}
            disabled={busy || !validClimate}
            onClick={() => void request("climate-comparison")}
          >
            {text("Compare rainfall and reference ET", "மழையையும் குறிப்பு ஆவியீர்ப்பையும் ஒப்பிடவும்")}
          </button>

          {!validClimate && (
            <p className="text-sm">
              {text(
                "Climate comparison requires dates within one calendar year and an earlier comparison year.",
                "ஒரே நாட்காட்டி ஆண்டுக்குள் தேதிகளையும் அதற்கு முந்தைய ஒப்பீட்டு ஆண்டையும் தேர்ந்தெடுக்கவும்.",
              )}
            </p>
          )}

          <p role="status">{searchStatus}</p>

          <p className="text-sm">
            {text(
              "Processing computes NDVI, NDWI, NDMI, NDBI, EVI and SAVI. Cloudy or small farms may have no valid pixels.",
              "செயலாக்கம் ஆறு குறியீடுகளைக் கணக்கிடுகிறது. மேகமுள்ள அல்லது சிறிய வயல்களில் பயன்படுத்தக்கூடிய படப்புள்ளிகள் இல்லாமல் இருக்கலாம்.",
            )}
          </p>

          {nextAcquisition && (
            <button
              className={actionClass}
              disabled={busy}
              onClick={() => void request("satellite/process", nextAcquisition.item_id)}
            >
              {text("Process next unsaved acquisition", "சேமிக்காத அடுத்த படத்தைச் செயலாக்கவும்")}
            </button>
          )}

          {acquisitions.map((a) => (
            <article
              key={a.item_id}
              className="border-t border-border pt-3 flex flex-wrap justify-between gap-3"
            >
              <div>
                <p>
                  <time dateTime={a.acquired_at}>{day(a.acquired_at)}</time> / {a.sensor}
                </p>
                <p className="text-xs">
                  {a.item_id} {text("/ Scene cloud", "/ படத்தின் மேக மூட்டம்")} {a.scene_cloud_percent}%
                  {typeof a.farm_footprint_overlap === "number"
                    ? " / Farm footprint overlap " + (a.farm_footprint_overlap * 100).toFixed(1) + "%"
                    : ""}
                </p>
              </div>
              <button
                className={a.stored ? quietActionClass : actionClass}
                disabled={busy}
                onClick={() => void request("satellite/process", a.item_id)}
              >
                {a.stored
                  ? text("Reprocess observation", "மீண்டும் செயலாக்கு")
                  : text("Process observation", "பதிவைச் செயலாக்கு")}
              </button>
            </article>
          ))}
        </Panel>
      </div>

      {sections.slice(5).map(([kind, en, ta]) => {
        const title = text(en, ta);
        const state = results[kind];
        if (!state || tab !== (kind === "historical-weather" ? "environment" : "satellite")) return null;

        return (
          <div key={kind}>
            <Panel>
              <h2 className="text-xl font-semibold">{title}</h2>
              <Message loading={state.loading} error={state.error} />
              {state.data && <ScienceDisplay data={state.data} />}
            </Panel>
          </div>
        );
      })}

      <div hidden={tab !== "planning"} className="space-y-5">
        {tab === "planning" && <CropWaterPlanner key={farmId} farmId={farmId} />}
        {visitedTabs.includes("planning") && (
          <YieldEstimate farmId={farmId} crop={crop} district={district} />
        )}
      </div>
      <div hidden={tab !== "satellite" || !records} className="space-y-5">
        {visitedTabs.includes("satellite") && (
          <SatelliteCollection farmId={farmId} active={tab === "satellite"} />
        )}
        {tab === "satellite" && records && <RadarCatalogue key={"radar-" + farmId} farmId={farmId} />}
      </div>
      <div hidden={tab !== "planning"} className="space-y-5">
        {visitedTabs.includes("planning") && (
          <CropCalendar
            crop={crop}
            district={district}
            canLoadWeather={!busy}
            loadWeather={(start_date, end_date) => {
              setTab("environment");
              void request("historical-weather", undefined, { start_date, end_date });
            }}
          />
        )}
      </div>
    </>
  );
}
