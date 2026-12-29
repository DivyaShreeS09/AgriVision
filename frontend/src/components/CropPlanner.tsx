"use client";
import { useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { useDay } from "@/components/FieldFindings";
import { useLanguage } from "@/components/providers/Language";
import { cropInTamil } from "@/services/crops";
import { Message, Panel, actionClass, fieldClass } from "@/components/ui/Workspace";
import DataTableRegion from "@/components/ui/DataTableRegion";

type Factor = { score: number | null; range: number[] };
type Crop = {
  key: string;
  tamil: string;
  scientific_name: string;
  growth_days: number;
  score: number;
  score_range: [number, number];
  rain_only_score: number;
  verdict: "good" | "marginal" | "poor" | "conditional" | "incomplete";
  water: { minimum_mm: number; need_mm: number; rain_mm: number; gap_mm: number; supplied_mm: number | null };
  limiting: string[];
  water_gap_mm: number;
  factors: {
    temperature: Factor & { coolest_month_c: number; warmest_month_c: number };
    rainfall: Factor & { season_mm: number };
    ph: Factor & { value: number | null; basis: string };
  };
  rotation: { status: string; previous?: string };
};
type Result = {
  status: string;
  previous_crop: string | null;
  irrigated: boolean;
  water_mm: number | null;
  area_ha: number | null;
  sowing_month: number;
  soil_ph: { value: number | null; basis: string; sample_date: string | null };
  crops: Crop[];
  climate: { source: string; source_url: string; period: string };
  reference: { source: string; source_url: string };
};
type Soil = {
  tests: SoilTest[];
  modeled: { status: string; properties?: { property: string; mean: number | null }[] };
  rating_source: { name: string; url: string };
  valid_days: number;
};
type SoilTest = {
  _id: string;
  sampleDate: string;
  laboratory: string;
  reportNumber?: string;
  depthCm: number[];
  age_days: number;
  voidedAt?: string;
  voidReason?: string;
  ratings: Record<string, string>;
} & Partial<Record<Key, number>>;
type Resource = {
  season_id: string;
  name: string;
  start_date: string;
  crops: string[];
  area_ha: number;
  irrigation: {
    events: number;
    measured_events: number;
    recorded_m3: number | null;
    m3_per_ha: number | null;
  };
  water_productivity_kg_m3: number | null;
  harvest_kg: number;
  yield_kg_ha: number | null;
  post_harvest_loss: { kg: number; percent: number | null };
  input_records: number;
  scouting_records: number;
};
const measures = [
  ["ph", "pH", "pH", ""],
  ["ecDsM", "Salinity (EC)", "உப்புத்தன்மை (EC)", "dS/m"],
  ["organicCarbonPct", "Organic carbon", "அங்கக கார்பன்", "%"],
  ["nitrogenKgHa", "Nitrogen", "தழைச்சத்து", "kg/ha"],
  ["phosphorusKgHa", "Phosphorus", "மணிச்சத்து", "kg/ha"],
  ["potassiumKgHa", "Potassium", "சாம்பல் சத்து", "kg/ha"],
] as const;
type Key = (typeof measures)[number][0];
const ratingNames: Record<string, [string, string]> = {
  low: ["Low", "குறைவு"],
  medium: ["Medium", "நடுத்தரம்"],
  high: ["High", "அதிகம்"],
  acid: ["Acidic", "அமிலத்தன்மை"],
  normal: ["Normal", "இயல்பு"],
  tending_alkaline: ["Becoming alkaline", "காரத்தன்மை நோக்கி"],
  alkaline: ["Alkaline", "காரத்தன்மை"],
  unrated: ["Not classed in the chart", "அட்டவணையில் வகைப்படுத்தப்படவில்லை"],
  critical_germination: ["Can affect germination", "முளைப்பைப் பாதிக்கலாம்"],
  critical_sensitive_crops: ["Can affect sensitive crops", "உணர்திறன் பயிர்களைப் பாதிக்கலாம்"],
  injurious: ["Harmful to most crops", "பெரும்பாலான பயிர்களுக்குத் தீங்கு"],
};
const verdicts: Record<Crop["verdict"], [string, string]> = {
  good: ["Good match", "நல்ல பொருத்தம்"],
  marginal: ["Partial match", "ஓரளவு பொருத்தம்"],
  poor: ["Poor match", "குறைந்த பொருத்தம்"],
  conditional: ["Only with enough water", "போதிய நீர் இருந்தால் மட்டும்"],
  incomplete: ["Soil not checked", "மண் சரிபார்க்கப்படவில்லை"],
};
const thisMonth = () =>
  Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", month: "numeric" }).format(new Date()));

/** The soil map and variety lengths leave room for a poor match. */
const unsure = (c: { score_range: number[] }) => c.score_range[0] < 40;

export function CropSuitability({ farmId, crop }: { farmId: string; crop?: string }) {
  const { text, language } = useLanguage(),
    [result, setResult] = useState<Result | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [all, setAll] = useState(false),
    [water, setWater] = useState("rain");
  const day = useDay();
  const months = Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", { month: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, i, 1)),
    ),
  );
  const name = (c: Crop) => text(c.key[0].toUpperCase() + c.key.slice(1), c.tamil);
  const previous = (c: Crop) => {
    const row = result?.crops.find((x) => x.key === c.rotation.previous);
    return row ? name(row) : "";
  };
  const limits: Record<string, string> = {
    temperature: text("temperature", "வெப்பநிலை"),
    rainfall: text("rainfall", "மழை"),
    ph: text("soil pH", "மண் pH"),
  };
  const rotation = (c: Crop) =>
    (
      ({
        repeat: text("Same crop as last season", "சென்ற பருவத்தின் அதே பயிர்"),
        same_family: text(
          `Same plant family as ${previous(c)}; pests and diseases may carry over`,
          `${previous(c)} பயிரின் அதே குடும்பம்; பூச்சி, நோய் தொடரலாம்`,
        ),
        legume_break: text(`Legume after ${previous(c)}`, `${previous(c)} பயிருக்குப் பின் பயறு வகை`),
        different_family: text(
          `Different plant family from ${previous(c)}`,
          `${previous(c)} பயிரிலிருந்து வேறுபட்ட குடும்பம்`,
        ),
      }) as Record<string, string>
    )[c.rotation.status];
  const grown = crop
    ?.trim()
    .toLowerCase()
    .replace(/^(paddy|நெல்)$/, "rice")
    .replace(/\s+/g, "");
  const own = result?.crops.find(
      (c) => grown && (c.key.replace(/[\s_]+/g, "").toLowerCase() === grown || c.tamil === crop?.trim()),
    ),
    top = result?.crops[0];
  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const r = await backendApi.post<{ data: Result & { reason?: string } }>(
        `/planning/farms/${farmId}/suitability`,
        {
          sowingMonth: Number(f.get("month")),
          irrigated: water !== "rain",
          ...(water === "amount" ? { waterMm: Number(f.get("waterMm")) } : {}),
        },
      );
      if (r.data.data.status !== "available") {
        setResult(null);
        setError(
          text(
            "Climate averages could not be reached. Try again later.",
            "காலநிலைச் சராசரியைப் பெற முடியவில்லை. பின்னர் முயற்சிக்கவும்.",
          ),
        );
      } else setResult(r.data.data);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel id="suitability">
      <div>
        <h2 className="vision-display">
          {text("Which crops suit this field?", "இந்த வயலுக்கு எந்தப் பயிர்கள் பொருந்தும்?")}
        </h2>
        <p className="text-muted-foreground">
          {text(
            "Compares climate averages and soil pH with published crop limits. It does not predict yield or profit.",
            "காலநிலைச் சராசரியையும் மண் pH அளவையும் வெளியிடப்பட்ட பயிர் வரம்புகளுடன் ஒப்பிடுகிறது. விளைச்சலையோ லாபத்தையோ கணிக்காது.",
          )}
        </p>
      </div>
      <form onSubmit={run} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          {text("Sowing month", "விதைப்பு மாதம்")}
          <select name="month" defaultValue={thisMonth()} className={fieldClass}>
            {months.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text("Water for the season", "பருவத்துக்கான நீர்")}
          <select value={water} onChange={(e) => setWater(e.target.value)} className={fieldClass}>
            <option value="rain">{text("Rain only", "மழை மட்டும்")}</option>
            <option value="unknown">
              {text("I can irrigate, amount not known", "பாசனம் உண்டு, அளவு தெரியாது")}
            </option>
            <option value="amount">{text("I know how much I can give", "தர முடிந்த அளவு தெரியும்")}</option>
          </select>
        </label>
        {water === "amount" && (
          <label>
            {text("Irrigation in the season (mm)", "பருவத்தில் பாசன நீர் (மி.மீ.)")}
            <input
              name="waterMm"
              type="number"
              inputMode="decimal"
              min={1}
              max={5000}
              required
              aria-describedby="water-help"
              className={fieldClass}
            />
            <small id="water-help">
              {text(
                "Depth over the whole field. 100 mm is about 4 lakh litres per acre.",
                "வயல் முழுவதும் நிற்கும் நீரின் உயரம். 100 மி.மீ. = ஏக்கருக்குச் சுமார் 4 லட்சம் லிட்டர்.",
              )}
            </small>
          </label>
        )}
        <button className={actionClass} disabled={busy}>
          {text("Compare crops", "பயிர்களை ஒப்பிடவும்")}
        </button>
      </form>
      <Message error={error} loading={busy} />
      {result && !busy && (
        <div aria-live="polite" className="space-y-4">
          {top && (
            <p className="vision-fit-lead">
              {top.verdict === "poor"
                ? text(
                    `No listed crop is a good match with this water when sown in ${months[result.sowing_month - 1]}. Try another month${result.irrigated ? "" : ", or choose irrigation if you have it"}.`,
                    `${months[result.sowing_month - 1]} மாத விதைப்புக்கு இந்த நீர் அளவில் பட்டியலில் உள்ள எந்தப் பயிரும் நன்கு பொருந்தவில்லை. வேறு மாதத்தைப் பார்க்கவும்${result.irrigated ? "" : "; பாசனம் இருந்தால் அதைத் தேர்ந்தெடுக்கவும்"}.`,
                  )
                : top.verdict === "conditional"
                  ? text(
                      `${name(top)} suits the climate in ${months[result.sowing_month - 1]}, but only if you can give about ${top.water.gap_mm} mm of water beyond average rain.`,
                      `${months[result.sowing_month - 1]} மாதக் காலநிலைக்கு ${name(top)} பொருந்தும்; ஆனால் சராசரி மழைக்கு மேல் சுமார் ${top.water.gap_mm} மி.மீ. நீர் தர முடிந்தால் மட்டுமே.`,
                    )
                  : text(
                      `${name(top)} is the closest match for ${months[result.sowing_month - 1]} among the factors checked.`,
                      `சரிபார்த்த காரணிகளில் ${months[result.sowing_month - 1]} மாதத்துக்கு ${name(top)} அதிகம் பொருந்துகிறது.`,
                    )}{" "}
              {own &&
                own !== top &&
                text(
                  `Your crop, ${name(own)}: ${verdicts[own.verdict][0].toLowerCase()}${own.limiting.length ? `, held back by ${own.limiting.map((k) => limits[k]).join(" and ")}` : ""}.`,
                  `உங்கள் பயிர் ${name(own)}: ${verdicts[own.verdict][1]}${own.limiting.length ? `; கட்டுப்படுத்துவது ${own.limiting.map((k) => limits[k]).join(", ")}` : ""}.`,
                )}
            </p>
          )}
          <p className="text-sm">
            {result.soil_ph.value === null
              ? text(
                  "Soil pH is not known, so it is left out of the score.",
                  "மண் pH தெரியாததால் மதிப்பெண்ணில் சேர்க்கப்படவில்லை.",
                )
              : result.soil_ph.basis === "laboratory_report"
                ? text(
                    `Uses pH ${result.soil_ph.value} from your soil test of ${day(result.soil_ph.sample_date)}.`,
                    `${day(result.soil_ph.sample_date)} மண் பரிசோதனையின் pH ${result.soil_ph.value} பயன்படுத்தப்பட்டது.`,
                  )
                : text(
                    `Uses a map estimate of pH ${result.soil_ph.value.toFixed(1)}. Add a soil test for a better comparison.`,
                    `வரைபட மதிப்பீட்டு pH ${result.soil_ph.value.toFixed(1)} பயன்படுத்தப்பட்டது. துல்லியமான ஒப்பீட்டுக்கு மண் பரிசோதனையைச் சேர்க்கவும்.`,
                  )}
          </p>
          <ol className="vision-fit">
            {(all ? result.crops : result.crops.slice(0, 6)).map((c) => (
              <li key={c.key} data-band={c.verdict}>
                <div className="vision-fit-head">
                  <strong>{name(c)}</strong>
                  <span
                    className="vision-tag"
                    data-tone={
                      c.verdict === "good" && !unsure(c) ? "live" : c.verdict === "poor" ? undefined : "soon"
                    }
                  >
                    {c.verdict === "good" && unsure(c)
                      ? text("Possible match", "பொருந்தலாம்")
                      : text(...verdicts[c.verdict])}
                  </span>
                  {c.verdict === "conditional" ? (
                    <b>
                      {c.water.gap_mm}
                      <small> {text("mm needed", "மி.மீ. தேவை")}</small>
                    </b>
                  ) : (
                    <b>
                      {c.score}
                      <small>/100</small>
                    </b>
                  )}
                </div>
                <div className="vision-fit-track" aria-hidden="true">
                  <i style={{ width: (c.verdict === "conditional" ? c.rain_only_score : c.score) + "%" }} />
                </div>
                <ul className="vision-fit-reasons">
                  {[
                    c.verdict !== "conditional" &&
                      c.score_range[0] !== c.score_range[1] &&
                      text(
                        `Could be ${c.score_range.join(" to ")}, depending on the variety's length and the soil`,
                        `ரகத்தின் காலத்தையும் மண்ணையும் பொறுத்து ${c.score_range.join(" முதல் ")} வரை மாறலாம்`,
                      ),
                    c.limiting.length
                      ? text("Limited by ", "கட்டுப்படுத்துவது: ") + c.limiting.map((k) => limits[k]).join(", ")
                      : c.factors.ph.value !== null &&
                        text(
                          "Temperature and soil pH are in the best range",
                          "வெப்பநிலையும் மண் pH அளவும் சிறந்த வரம்பில் உள்ளன",
                        ),
                    (c.verdict === "good" || c.verdict === "marginal") &&
                      unsure(c) &&
                      text(
                        "Not certain: your real soil or variety could make this a poor match",
                        "உறுதியில்லை: உண்மையான மண் அல்லது ரகத்தைப் பொறுத்து பொருந்தாமலும் போகலாம்",
                      ),
                    c.factors.ph.value === null && text("Soil not checked", "மண் சரிபார்க்கப்படவில்லை"),
                    rotation(c),
                    c.water.gap_mm > 0 &&
                      text(
                        `Does best with ${c.water.need_mm} mm in the season; average rain gives ${c.water.rain_mm} mm`,
                        `பருவத்தில் ${c.water.need_mm} மி.மீ. நீர் சிறந்தது; சராசரி மழை தருவது ${c.water.rain_mm} மி.மீ.`,
                      ),
                    c.verdict === "conditional" &&
                      (c.rain_only_score < 40
                        ? text("Poor match on rain alone", "மழையை மட்டும் நம்பினால் பொருந்தாது")
                        : text(
                            `${c.rain_only_score}/100 on rain alone`,
                            `மழை மட்டும் என்றால் ${c.rain_only_score}/100`,
                          )),
                  ]
                    .filter(Boolean)
                    .map((reason) => (
                      <li key={String(reason)}>{reason}</li>
                    ))}
                </ul>
                <details>
                  <summary>{text("Compare values", "மதிப்புகளை ஒப்பிடவும்")}</summary>
                  <dl>
                    <div>
                      <dt>{text("Monthly mean temperature", "மாதச் சராசரி வெப்பநிலை")}</dt>
                      <dd>
                        {c.factors.temperature.coolest_month_c}–{c.factors.temperature.warmest_month_c} °C ·{" "}
                        {text("best", "சிறந்தது")} {c.factors.temperature.range[1]}–
                        {c.factors.temperature.range[2]} °C
                      </dd>
                    </div>
                    <div>
                      <dt>{text(`Rain in ${c.growth_days} days`, `${c.growth_days} நாட்களில் மழை`)}</dt>
                      <dd>
                        {c.factors.rainfall.season_mm} mm · {text("best", "சிறந்தது")}{" "}
                        {c.factors.rainfall.range[1]}–{c.factors.rainfall.range[2]} mm
                      </dd>
                    </div>
                    <div>
                      <dt>{text("Extra water needed", "கூடுதல் நீர்த் தேவை")}</dt>
                      <dd>
                        {c.water.gap_mm} mm
                        {result.area_ha
                          ? ` · ${Math.round(c.water.gap_mm * 10 * result.area_ha).toLocaleString("en-IN")} ${text("m³ for this field", "கன மீட்டர் (இந்த வயலுக்கு)")}`
                          : ""}
                        {" · "}
                        {text(
                          `can survive on ${c.water.minimum_mm} mm`,
                          `குறைந்தபட்சம் ${c.water.minimum_mm} மி.மீ. தேவை`,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{text("Soil pH", "மண் pH")}</dt>
                      <dd>
                        {c.factors.ph.value === null
                          ? text("Not known", "தெரியவில்லை")
                          : c.factors.ph.value.toFixed(1)}{" "}
                        · {text("best", "சிறந்தது")} {c.factors.ph.range[1]}–{c.factors.ph.range[2]}
                      </dd>
                    </div>
                  </dl>
                </details>
              </li>
            ))}
          </ol>
          <button type="button" className="min-h-11 font-semibold underline" onClick={() => setAll(!all)}>
            {all
              ? text("Show fewer crops", "குறைவான பயிர்களைக் காட்டவும்")
              : text(
                  `Show all ${result.crops.length} crops`,
                  `அனைத்து ${result.crops.length} பயிர்களையும் காட்டவும்`,
                )}
          </button>
          <p className="text-xs text-muted-foreground">
            {text(
              "The weakest factor sets the score. A range covers short and long varieties and the soil map's uncertainty. Water lost in channels and seepage is extra. Drainage, salinity, pests, prices and water rights are not included. Check with your agriculture officer before changing crops.",
              "மிகக் குறைந்த காரணியே மதிப்பெண்ணைத் தீர்மானிக்கிறது. வரம்பு என்பது குறுகிய, நீண்ட கால ரகங்களையும் மண் வரைபடத்தின் நிச்சயமின்மையையும் குறிக்கும். வாய்க்காலிலும் கசிவிலும் இழக்கும் நீர் தனி. வடிகால், உப்புத்தன்மை, பூச்சி, விலை, நீர் உரிமை சேர்க்கப்படவில்லை. பயிரை மாற்றும் முன் வேளாண் அலுவலரிடம் கேட்கவும்.",
            )}{" "}
            <a
              className="underline"
              href={result.reference.source_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              FAO EcoCrop
            </a>{" "}
            ·{" "}
            <a
              className="underline"
              href={result.climate.source_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              NASA POWER
            </a>
          </p>
        </div>
      )}
    </Panel>
  );
}

export function SoilTests({ farmId }: { farmId: string }) {
  const { text } = useLanguage(),
    day = useDay(),
    soil = useApi<Soil>(`/planning/farms/${farmId}/soil`),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const modeledPh = soil.data?.modeled.properties?.find((p) => p.property === "phh2o")?.mean;
  async function act(work: () => Promise<unknown>, done?: () => void) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await work();
      done?.();
      setSaved(true);
      soil.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      f = new FormData(form);
    const values = Object.fromEntries(
      measures.filter(([k]) => String(f.get(k) || "")).map(([k]) => [k, Number(f.get(k))]),
    );
    if (!Object.keys(values).length) {
      setError(
        text("Enter at least one value from the report.", "அறிக்கையிலிருந்து ஒரு மதிப்பையாவது உள்ளிடவும்."),
      );
      return;
    }
    void act(
      () =>
        backendApi.post(`/planning/farms/${farmId}/soil-tests`, {
          requestId,
          sampleDate: f.get("sampleDate"),
          laboratory: f.get("laboratory"),
          reportNumber: f.get("reportNumber") || "",
          depthCm: [Number(f.get("from")), Number(f.get("to"))],
          ...values,
        }),
      () => {
        form.reset();
        setRequestId(crypto.randomUUID());
      },
    );
  }
  return (
    <Panel id="soil">
      <div>
        <h2 className="vision-display">{text("Soil test records", "மண் பரிசோதனைப் பதிவுகள்")}</h2>
        <p className="text-muted-foreground">
          {text(
            "Copy the numbers from your laboratory report or Soil Health Card.",
            "ஆய்வக அறிக்கை அல்லது மண் வள அட்டையில் உள்ள எண்களை உள்ளிடவும்.",
          )}
        </p>
      </div>
      <Message error={error || soil.error} loading={soil.loading} />
      {saved && <p role="status">{text("Saved.", "சேமிக்கப்பட்டது.")}</p>}
      {soil.data && (
        <>
          {!soil.data.tests.length && (
            <p>{text("No soil test is saved for this field.", "இந்த வயலுக்கு மண் பரிசோதனைப் பதிவு இல்லை.")}</p>
          )}
          {soil.data.tests.map((t, i) => (
            <article key={t._id} className="vision-soil-test" data-void={!!t.voidedAt}>
              <h3>
                {day(t.sampleDate)} · {t.laboratory}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t.depthCm.join("–")} cm{t.reportNumber ? " · " + t.reportNumber : ""}
                {t.voidedAt
                  ? " · " + text("Withdrawn: ", "நீக்கப்பட்டது: ") + t.voidReason
                  : t.age_days > soil.data!.valid_days
                    ? " · " +
                      text(
                        "More than 3 years old; test again before using it.",
                        "3 ஆண்டுகளுக்கு மேல் பழையது; பயன்படுத்தும் முன் மீண்டும் பரிசோதிக்கவும்.",
                      )
                    : ""}
              </p>
              <dl>
                {measures
                  .filter(([k]) => t[k] !== undefined)
                  .map(([k, en, ta, unit]) => (
                    <div key={k}>
                      <dt>{text(en, ta)}</dt>
                      <dd>
                        <strong>
                          {t[k]} {unit}
                        </strong>{" "}
                        {ratingNames[t.ratings[k]] && text(...ratingNames[t.ratings[k]])}
                      </dd>
                    </div>
                  ))}
              </dl>
              {i === 0 && t.ph !== undefined && typeof modeledPh === "number" && (
                <p className="text-sm">
                  {text(
                    `Map estimate for this area: pH ${modeledPh.toFixed(1)}. Your laboratory value is used first.`,
                    `இப்பகுதிக்கான வரைபட மதிப்பீடு: pH ${modeledPh.toFixed(1)}. உங்கள் ஆய்வக மதிப்பே முதலில் பயன்படுத்தப்படும்.`,
                  )}
                </p>
              )}
              {!t.voidedAt && (
                <details data-writes="">
                  <summary>{text("Withdraw this record", "இப்பதிவை நீக்கவும்")}</summary>
                  <form
                    className="mt-2 flex flex-wrap items-end gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const reason = new FormData(e.currentTarget).get("reason");
                      void act(() =>
                        backendApi.post(`/planning/farms/${farmId}/soil-tests/${t._id}/void`, { reason }),
                      );
                    }}
                  >
                    <label>
                      {text("Reason", "காரணம்")}
                      <input name="reason" required maxLength={200} className={fieldClass} />
                    </label>
                    <button className={actionClass} disabled={busy}>
                      {text("Withdraw", "நீக்கவும்")}
                    </button>
                  </form>
                </details>
              )}
            </article>
          ))}
          <details data-writes="" open={!soil.data.tests.length}>
            <summary className="min-h-11 cursor-pointer font-semibold">
              {text("Add a soil test", "மண் பரிசோதனையைச் சேர்க்கவும்")}
            </summary>
            <form onSubmit={save} className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                {text("Sample date", "மாதிரி எடுத்த தேதி")}
                <input name="sampleDate" type="date" max={today} required className={fieldClass} />
              </label>
              <label>
                {text("Laboratory", "ஆய்வகம்")}
                <input name="laboratory" required maxLength={160} className={fieldClass} />
              </label>
              <label>
                {text("Report number (optional)", "அறிக்கை எண் (விருப்பம்)")}
                <input name="reportNumber" maxLength={80} className={fieldClass} />
              </label>
              <label>
                {text("Depth from (cm)", "ஆழம் தொடக்கம் (செ.மீ.)")}
                <input
                  name="from"
                  type="number"
                  min={0}
                  max={199}
                  defaultValue={0}
                  required
                  className={fieldClass}
                />
              </label>
              <label>
                {text("Depth to (cm)", "ஆழம் முடிவு (செ.மீ.)")}
                <input
                  name="to"
                  type="number"
                  min={1}
                  max={200}
                  defaultValue={15}
                  required
                  className={fieldClass}
                />
              </label>
              {measures.map(([k, en, ta, unit]) => (
                <label key={k}>
                  {text(en, ta)}
                  {unit && ` (${unit})`}
                  <input
                    name={k}
                    type="number"
                    step="any"
                    min={k === "ph" ? 2 : 0}
                    max={k === "ph" ? 12 : undefined}
                    className={fieldClass}
                  />
                </label>
              ))}
              <button className={actionClass} disabled={busy}>
                {text("Save soil test", "மண் பரிசோதனையைச் சேமிக்கவும்")}
              </button>
            </form>
          </details>
          <p className="text-xs text-muted-foreground">
            {text("Classes follow the ", "வகைகள் பின்பற்றும் அட்டவணை: ")}
            <a
              className="underline"
              href={soil.data.rating_source.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {text("TNAU soil test rating chart", "TNAU மண் பரிசோதனை அட்டவணை")}
            </a>
            . {text("They are not a fertilizer dose.", "இவை உர அளவு அல்ல.")}
          </p>
        </>
      )}
    </Panel>
  );
}

export function ResourceRecords({ farmId }: { farmId: string }) {
  const day = useDay();
  const { text, language } = useLanguage(),
    resources = useApi<{ seasons: Resource[] }>(`/planning/farms/${farmId}/resources`);
  const n = (v: number | null, unit: string, digits = 0) =>
    v === null
      ? text("Not enough records", "போதிய பதிவுகள் இல்லை")
      : new Intl.NumberFormat(language === "ta" ? "ta-IN" : "en-IN", {
          maximumFractionDigits: digits,
        }).format(v) +
        " " +
        unit;
  return (
    <Panel id="resources">
      <div>
        <h2 className="vision-display">{text("Water, harvest and losses", "நீர், அறுவடை, இழப்பு")}</h2>
        <p className="text-muted-foreground">
          {text(
            "Calculated only from your diary. No carbon or environmental benefit is claimed.",
            "உங்கள் நாட்குறிப்பிலிருந்து மட்டும் கணக்கிடப்பட்டது. கார்பன் அல்லது சுற்றுச்சூழல் பயன் கூறப்படவில்லை.",
          )}
        </p>
      </div>
      <Message error={resources.error} loading={resources.loading} />
      {resources.data &&
        (resources.data.seasons.length ? (
          <DataTableRegion label={text("Resource records by season", "பருவ வாரியான வளப் பதிவுகள்")}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {[
                    text("Season", "பருவம்"),
                    text("Irrigation recorded", "பதிவான பாசன நீர்"),
                    text(
                      "Harvest per m³ of irrigation, rain not counted",
                      "ஒரு கன மீட்டர் பாசன நீருக்கான அறுவடை (மழை சேராது)",
                    ),
                    text("Harvest", "அறுவடை"),
                    text("Yield", "விளைச்சல்"),
                    text("Loss after harvest", "அறுவடைக்குப் பின் இழப்பு"),
                    text("Field scouting", "வயல் ஆய்வு"),
                  ].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {resources.data.seasons.map((s) => (
                  <tr key={s.season_id}>
                    <th scope="row">
                      {s.name}
                      <br />
                      <span className="font-normal text-muted-foreground">
                        {day(s.start_date)} ·{" "}
                        {s.crops.map((c) => (language === "ta" ? cropInTamil(c) : c)).join(", ")}
                      </span>
                    </th>
                    <td>
                      {n(s.irrigation.recorded_m3, "m³")}
                      {s.irrigation.measured_events < s.irrigation.events && (
                        <>
                          <br />
                          <span className="text-muted-foreground">
                            {text(
                              `${s.irrigation.measured_events} of ${s.irrigation.events} irrigations have an amount`,
                              `${s.irrigation.events} பாசனங்களில் ${s.irrigation.measured_events}க்கு அளவு உள்ளது`,
                            )}
                          </span>
                        </>
                      )}
                    </td>
                    <td>{n(s.water_productivity_kg_m3, "kg/m³", 2)}</td>
                    <td>{n(s.harvest_kg, "kg")}</td>
                    <td>{n(s.yield_kg_ha, "kg/ha")}</td>
                    <td>
                      {s.post_harvest_loss.percent === null
                        ? text("No loss recorded", "இழப்புப் பதிவு இல்லை")
                        : n(s.post_harvest_loss.kg, "kg") +
                          " (" +
                          s.post_harvest_loss.percent.toFixed(1) +
                          "%)"}
                    </td>
                    <td>{s.scouting_records}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableRegion>
        ) : (
          <p>
            {text(
              "No season is recorded yet. Add irrigation, harvest and loss entries in the farm diary.",
              "பருவப் பதிவு இல்லை. பண்ணை நாட்குறிப்பில் பாசனம், அறுவடை, இழப்பு ஆகியவற்றைச் சேர்க்கவும்.",
            )}
          </p>
        ))}
    </Panel>
  );
}
