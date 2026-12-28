"use client";
import { useState } from "react";
import { useLanguage } from "./providers/Language";
import { useDay } from "@/components/FieldFindings";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { actionClass, fieldClass } from "./ui/Workspace";
import { translateScientific } from "@/services/scientificMessages";
import Image from "next/image";
import type { Acquisition } from "@/services/types";
import { StageAlignedChart, type StageSeries } from "./ScienceCharts";
type Assessment = {
  status: string;
  reason?: string;
  findings?: { title: string; explanation: string; evidence: { source: string; timestamp: string } }[];
};
type Evidence = {
  action_outcomes?: {
    action_id: string;
    event_id: string;
    linked_at: string;
    observation_date: string | null;
    record_state: string;
    recorded_amount_paise: number | null;
    recorded_quantity: number | null;
    unit: string | null;
  }[];
  assessment: Assessment;
  crop_assessments?: { crop: string; assessment: Assessment }[];
  satellite_reference: {
    scope: string;
    observations: { _id: string; acquiredAt: string; provider: string; validCoverage: number }[];
  };
  actions: { id: string; suggestion: string; evidence: { source: string; timestamp: string } }[];
};
export default function SeasonEvidence({
  farmId,
  seasonId,
  plotId,
  startDate,
  endDate,
  revision,
  open,
  reload,
}: {
  farmId: string;
  seasonId: string;
  plotId: string | null;
  startDate: string;
  endDate?: string;
  revision: number;
  open: boolean;
  reload: () => void;
}) {
  const { text, language } = useLanguage();
  const day = useDay();
  const [requested, setRequested] = useState(false),
    [error, setError] = useState("");
  const base = `/farms/${farmId}/lifecycle/seasons/${seasonId}`;
  const evidence = useApi<Evidence>(requested ? base + "/intelligence" : null);
  const [compare, setCompare] = useState(false);
  const aligned = useApi<{ series: StageSeries[]; truncated: boolean }>(
    compare ? `/farms/${farmId}/lifecycle/stage-comparison` : null,
  );
  const [items, setItems] = useState<Acquisition[]>([]),
    [range, setRange] = useState<{ start_date: string; end_date: string } | null>(null),
    [processing, setProcessing] = useState(false);
  async function satellite(
    operation: "search" | "process",
    dates: { start_date: string; end_date: string },
    item?: string,
  ) {
    setProcessing(true);
    setError("");
    try {
      const result = await backendApi.post(
        `/farms/${farmId}/lifecycle/plots/${plotId}/satellite/${operation}`,
        { ...dates, sensor: "sentinel-2", max_cloud: 30, ...(item ? { item_id: item } : {}) },
      );
      if (operation === "search") {
        setItems(result.data.data.observations || []);
        setRange(dates);
        if (result.data.data.reason) setError(translateScientific(language, result.data.data.reason));
      } else {
        if (!requested) setRequested(true);
        else evidence.reload();
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setProcessing(false);
    }
  }
  return (
    <details className="mt-5">
      <summary className="cursor-pointer font-semibold">
        {text("Connect this season to field evidence", "இந்தப் பருவத்திற்கான வயல் ஆதாரங்கள்")}
      </summary>
      <p>
        {text(
          "Only observations within this season are included. Farmer records remain separate from modeled and satellite evidence.",
          "இந்தப் பருவத்தின் தேதிகளுக்குள் உள்ள கவனிப்புகள் மட்டுமே சேர்க்கப்படும். விவசாயியின் பதிவுகள் மாதிரி மற்றும் செயற்கைக்கோள் ஆதாரங்களிலிருந்து தனியாக இருக்கும்.",
        )}
      </p>
      {open && (
        <form
          data-writes=""
          className="mt-4 grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setError("");
            try {
              await backendApi.put(base + "/crop-context", {
                revision,
                cropIndex: Number(form.get("cropIndex")) - 1,
                plantingDate: form.get("plantingDate"),
                stageDurations: String(form.get("durations")).split(",").map(Number),
                floodedRiceReference: form.get("rice") === "on",
              });
              reload();
              if (requested) evidence.reload();
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        >
          <label>
            {text(
              "Crop position in the saved season (first crop = 1)",
              "பருவத்தில் பதிவுசெய்த பயிரின் வரிசை (முதல் பயிர் = 1)",
            )}
            <input name="cropIndex" type="number" defaultValue={1} min={1} max={8} className={fieldClass} />
          </label>
          <label>
            {text("Actual planting date", "உண்மையான விதைப்புத் தேதி")}
            <input name="plantingDate" type="date" required className={fieldClass} />
          </label>
          <label>
            {text(
              "Confirmed stage lengths: initial, development, mid, late (days)",
              "உறுதிப்படுத்திய நிலைக் காலங்கள்: தொடக்கம், வளர்ச்சி, நடு, இறுதி (நாட்கள்)",
            )}
            <input name="durations" required placeholder="20,30,40,30" className={fieldClass} />
          </label>
          <label>
            <input name="rice" type="checkbox" />{" "}
            {text(
              "Use flooded-rice reference only for a flooded rice crop",
              "நீரில் மூழ்கிய நெற்பயிருக்கு மட்டும் அதற்கான குறிப்பைப் பயன்படுத்தவும்",
            )}
          </label>
          <button className={actionClass}>
            {text("Save season crop context", "பருவத்தின் பயிர் விவரங்களைச் சேமிக்கவும்")}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {plotId && (
        <form
          data-writes=""
          className="mt-4 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            void satellite("search", {
              start_date: String(values.get("start")),
              end_date: String(values.get("end")),
            });
          }}
        >
          <label>
            {text(
              "Imagery start date (within this season, up to 180 days)",
              "படத்தின் தொடக்கத் தேதி (இந்தப் பருவத்திற்குள், அதிகபட்சம் 180 நாட்கள்)",
            )}
            <input
              name="start"
              type="date"
              min={startDate}
              defaultValue={startDate}
              required
              className={fieldClass}
            />
          </label>
          <label>
            {text("Imagery end date", "படத்தின் முடிவுத் தேதி")}
            <input name="end" type="date" min={startDate} max={endDate} required className={fieldClass} />
          </label>
          <button disabled={processing} className={actionClass}>
            {text("Find genuine imagery for this plot", "இந்தப் பகுதிக்கான உண்மையான படங்களைத் தேடவும்")}
          </button>
        </form>
      )}
      {range && items.length === 0 && (
        <p role="status">
          {text("No acquisitions returned for this search.", "இந்தத் தேடலுக்கான படங்கள் கிடைக்கவில்லை.")}
        </p>
      )}
      <ul>
        {items.map((item) => (
          <li key={item.item_id}>
            <time dateTime={item.acquired_at}>{day(item.acquired_at)}</time> · {item.provider}{" "}
            <button
              data-writes=""
              type="button"
              disabled={processing}
              className={actionClass}
              onClick={() => range && void satellite("process", range, item.item_id)}
            >
              {text("Process this plot", "இந்தப் பகுதியைப் பதப்படுத்தவும்")}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={actionClass + " mt-4"}
        onClick={() => {
          if (requested) evidence.reload();
          else setRequested(true);
        }}
      >
        {text("Review current season evidence", "பருவ ஆதாரங்களைப் பார்க்கவும்")}
      </button>
      {evidence.loading && (
        <p role="status">
          {text(
            "Loading evidence; free services may need time to wake up.",
            "ஆதாரங்கள் ஏற்றப்படுகின்றன; இலவசச் சேவைகள் தொடங்க நேரம் ஆகலாம்.",
          )}
        </p>
      )}
      {evidence.error && <p role="alert">{evidence.error}</p>}
      <details onToggle={(e) => setCompare(e.currentTarget.open)}>
        <summary>
          {text("Compare seasons at the same planting age", "ஒரே விதைப்பு வயதில் பருவங்களை ஒப்பிடவும்")}
        </summary>
        {aligned.error && <p role="alert">{aligned.error}</p>}
        {compare && aligned.data?.series.length ? (
          <StageAlignedChart series={aligned.data.series} />
        ) : (
          <p>
            {text(
              "Confirmed planting dates and comparable saved observations are required.",
              "உறுதிப்படுத்திய விதைப்புத் தேதிகளும் ஒப்பிடக்கூடிய சேமித்த கவனிப்புகளும் தேவை.",
            )}
          </p>
        )}
        {aligned.data?.truncated && (
          <p>
            {text(
              "Only the latest saved observations are shown.",
              "சமீபத்திய சேமித்த கவனிப்புகள் மட்டும் காட்டப்படுகின்றன.",
            )}
          </p>
        )}
      </details>
      {evidence.data?.action_outcomes && (
        <section aria-label={text("Accepted actions and season accounts", "ஏற்ற பணிகளும் பருவக் கணக்குகளும்")}>
          <h4 className="font-semibold">
            {text("Action evidence in this season", "இந்தப் பருவத்தின் பணி ஆதாரங்கள்")}
          </h4>
          <p>
            {text(
              "Linked entries are already included once in the diary totals. These associations do not prove that an action caused the recorded outcome. Corrected or missing records contribute no linked amounts.",
              "இணைத்த பதிவுகள் ஏற்கெனவே குறிப்பேட்டின் மொத்தத்தில் ஒருமுறை சேர்க்கப்பட்டுள்ளன. பணி காரணமாகவே முடிவு ஏற்பட்டது என்பதை இந்த இணைப்பு நிரூபிக்காது. திருத்தப்பட்ட அல்லது விடுபட்ட பதிவுகளின் தொகை காட்டப்படாது.",
            )}
          </p>
          {!evidence.data.action_outcomes.length && (
            <p>
              {text(
                "No accepted action has been linked to a record in this season.",
                "இந்தப் பருவத்தின் பதிவுடன் ஏற்ற பணி எதுவும் இணைக்கப்படவில்லை.",
              )}
            </p>
          )}
          <ul>
            {evidence.data.action_outcomes.map((row, i) => (
              <li key={row.event_id + row.action_id + i}>
                {row.observation_date} ·{" "}
                {row.record_state === "active"
                  ? text("Current diary entry", "தற்போதைய குறிப்பேட்டுப் பதிவு")
                  : row.record_state === "voided"
                    ? text("Corrected entry; amount withheld", "திருத்திய பதிவு; தொகை காட்டப்படவில்லை")
                    : text("Missing entry; amount withheld", "விடுபட்ட பதிவு; தொகை காட்டப்படவில்லை")}
                {row.recorded_quantity !== null && " · " + row.recorded_quantity + " " + row.unit}
                {row.recorded_amount_paise !== null &&
                  " · " +
                    new Intl.NumberFormat(language === "ta" ? "ta-IN" : "en-IN", {
                      style: "currency",
                      currency: "INR",
                    }).format(row.recorded_amount_paise / 100)}
              </li>
            ))}
          </ul>
          <a href={"/monitoring?farm=" + farmId} className="underline">
            {text("Review linked actions and original evidence", "இணைத்த பணிகளையும் அசல் ஆதாரங்களையும் பார்க்கவும்")}
          </a>
        </section>
      )}
      {evidence.data && (
        <div className="mt-4 space-y-3">
          <p>
            {translateScientific(
              language,
              evidence.data.assessment.reason || evidence.data.assessment.status,
            )}
          </p>
          <h4>{text("Dated satellite evidence", "தேதியிட்ட செயற்கைக்கோள் ஆதாரங்கள்")}</h4>
          {evidence.data.satellite_reference.observations.length === 0 ? (
            <p>
              {text(
                "No processed imagery for this geometry and season.",
                "இந்த எல்லை மற்றும் பருவத்திற்குப் பதப்படுத்திய படம் இல்லை.",
              )}
            </p>
          ) : (
            <ul>
              {evidence.data.satellite_reference.observations.map((row) => (
                <li key={row._id}>
                  <time dateTime={row.acquiredAt}>{day(row.acquiredAt)}</time> · {row.provider} ·{" "}
                  {text("Valid pixel coverage", "செல்லுபடியான பிக்சல் பரப்பு")}:{" "}
                  {(row.validCoverage * 100).toFixed(1)}%
                  {plotId && (
                    <Image
                      unoptimized
                      src={`/api/farms/${farmId}/lifecycle/plots/${plotId}/satellite/${row._id}/NDVI`}
                      width={192}
                      height={192}
                      alt={text(
                        "Private plot NDVI preview; missing pixels are transparent",
                        "தனிப்பட்ட பகுதியின் NDVI முன்னோட்டம்; தரவில்லாத பிக்சல்கள் வெளிப்படையாக உள்ளன",
                      )}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {evidence.data.assessment.findings?.map((finding, index) => (
            <details key={index}>
              <summary>{translateScientific(language, finding.title)}</summary>
              <p>{translateScientific(language, finding.explanation)}</p>
              <p>
                {finding.evidence.source} · {finding.evidence.timestamp}
              </p>
            </details>
          ))}
          {evidence.data.crop_assessments?.slice(1).map((row, index) => (
            <details key={index}>
              <summary>
                {text("Additional crop evidence", "மற்ற பயிருக்கான ஆதாரங்கள்")}: {row.crop}
              </summary>
              <p>{translateScientific(language, row.assessment.reason || row.assessment.status)}</p>
              {row.assessment.findings?.map((finding, i) => (
                <div key={i}>
                  <p>{translateScientific(language, finding.explanation)}</p>
                  <small>
                    {finding.evidence.source} · {finding.evidence.timestamp}
                  </small>
                </div>
              ))}
            </details>
          ))}
          <h4>{text("Evidence-backed field checks", "ஆதாரங்களின் அடிப்படையிலான வயல் சரிபார்ப்புகள்")}</h4>
          <ul>
            {evidence.data.actions.map((action) => (
              <li key={action.id}>
                {translateScientific(language, action.suggestion)}{" "}
                <small>
                  {action.evidence.source} · {action.evidence.timestamp}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
