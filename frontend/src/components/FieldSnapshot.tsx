"use client";
import { cropInTamil } from "@/services/crops";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import type { Brief } from "@/hooks/useBrief";
import { useLanguage } from "@/components/providers/Language";
import { useExperience } from "@/components/providers/Experience";
import { useDay } from "@/components/FieldFindings";
import { Message, fieldClass } from "@/components/ui/Workspace";
import { translateScientific } from "@/services/scientificMessages";
import type { Farm } from "@/services/types";

export type Assessment = Pick<
  Brief,
  "findings" | "crop_development" | "crop_water" | "uncertainty" | "sources"
>;

/** Weather and crop stage beside the map; the reasoning behind them is in FieldSnapshot below it. */
export function FieldReadings({ farm, data }: { farm: Farm; data: Assessment }) {
  const { text, language } = useLanguage();
  const weather = data.sources?.weather;
  const hasTemperature = typeof weather?.current?.temperature_2m === "number";
  return (
    <>
      <dl className="vision-evidence-band">
        <div>
          <dt>{text("Modeled temperature", "மாதிரி வெப்பநிலை")}</dt>
          <dd>
            {hasTemperature ? weather?.current?.temperature_2m + " °C" : text("Unavailable", "கிடைக்கவில்லை")}
          </dd>
        </div>
        <div>
          <dt>{text("Modeled rainfall", "மாதிரி மழைப்பொழிவு")}</dt>
          <dd>
            {typeof weather?.rainfall_mm === "number"
              ? weather.rainfall_mm + " mm"
              : text("Unavailable", "கிடைக்கவில்லை")}
          </dd>
        </div>
        <div>
          <dt>{text("Estimated crop stage", "மதிப்பிடப்பட்ட பயிர் நிலை")}</dt>
          <dd>
            {!data.uncertainty?.crop_context_withheld && data.crop_development?.stage
              ? translateScientific(language, data.crop_development.stage)
              : text("Not determined", "தீர்மானிக்கப்படவில்லை")}
          </dd>
        </div>
      </dl>
      <Link href={`/monitoring?farm=${encodeURIComponent(farm._id)}`} className="vision-text-action">
        {text("Open field assessment", "வயல் மதிப்பீட்டைத் திறக்கவும்")}
        <ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </>
  );
}

export function FieldSnapshot({ farm, data }: { farm: Farm; data: Assessment | null }) {
  const { text, language } = useLanguage();
  const mode = useExperience();
  const day = useDay();
  const [seasonId, setSeasonId] = useState("");
  const diary = useApi<{
    seasons: {
      _id: string;
      name: string;
      startDate: string;
      status: string;
      crops: { crop: string; variety: string }[];
      summary: {
        expensePaise: number;
        receiptPaise: number;
        netMarginPaise: number | null;
        completeness: { expenses: boolean; receipts: boolean };
      };
    }[];
    nextCursor: string | null;
  }>(`/farms/${farm._id}/lifecycle`);
  const selectedSeason = diary.data?.seasons.find((season) => season._id === seasonId);
  const money = (amount: number) =>
    new Intl.NumberFormat(language === "ta" ? "ta-IN" : "en-IN", {
      style: "currency",
      currency: "INR",
    }).format(amount / 100);
  const weather = data?.sources?.weather;
  const satellite = data?.sources?.vegetation;
  const hasTemperature = typeof weather?.current?.temperature_2m === "number";
  return (
    <div className="vision-field-snapshot" aria-live="polite">
      {!!data?.findings?.length && (
        <section className="vision-snapshot-checks">
          <h3 className="font-semibold">{text("Field assessment findings", "வயல் மதிப்பீட்டுக் குறிப்புகள்")}</h3>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
            {data.findings.map((finding, index) => (
              <li key={finding.category + index}>{translateScientific(language, finding.title)}</li>
            ))}
          </ul>
        </section>
      )}
      {data && (
        <section>
          {weather?.period_start && (
            <p className="text-xs text-muted-foreground">
              {text("Weather window", "வானிலைக் கால அளவு")}: {weather.period_start} – {weather.period_end} ·{" "}
              {weather.source}
            </p>
          )}
          {typeof weather?.rainfall_mm === "number" &&
            typeof weather.reference_et_mm === "number" &&
            weather.rainfall_mm >= 0 &&
            weather.reference_et_mm >= 0 && (
              <div className="vision-water-comparison">
                <p className="font-semibold">
                  {text("Rainfall and reference water loss", "மழையும் குறிப்பு நீர் இழப்பும்")}
                </p>
                {[
                  { label: text("Modeled rain", "மாதிரி மழை"), value: weather.rainfall_mm },
                  { label: text("Reference ET₀", "குறிப்பு ET₀"), value: weather.reference_et_mm },
                ].map((row) => (
                  <div key={row.label}>
                    <span>{row.label}</span>
                    <strong>{row.value} mm</strong>
                    <div aria-hidden="true">
                      <i
                        style={{
                          width:
                            (100 * row.value) / Math.max(1, weather.rainfall_mm!, weather.reference_et_mm!) +
                            "%",
                        }}
                      />
                    </div>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">
                  {text(
                    "A reference comparison, not measured soil water or an irrigation instruction. Check rainfall dates and actual field conditions.",
                    "இது குறிப்பு ஒப்பீடு; அளவிட்ட மண் நீரோ பாசன வழிமுறையோ அல்ல. மழைத் தேதிகளையும் உண்மையான வயல் நிலையையும் சரிபார்க்கவும்.",
                  )}
                </p>
              </div>
            )}
          {data.crop_water?.status === "available" &&
            typeof data.crop_water.rainfall_minus_crop_et_mm === "number" && (
              <p className="text-sm">
                {text("Modeled rain minus crop ET", "மாதிரி மழை கழித்த பயிர் ET")}:{" "}
                <strong>{data.crop_water.rainfall_minus_crop_et_mm} mm</strong>
              </p>
            )}
        </section>
      )}
      {data && (
        <details open={mode === "professional"}>
          <summary className="font-medium">
            {text("Weather and satellite source details", "வானிலை மற்றும் செயற்கைக்கோள் ஆதார விவரங்கள்")}
          </summary>
          <dl className="space-y-3">
            <div>
              <dt className="font-semibold">{text("Current modeled weather", "தற்போதைய வானிலை மதிப்பீடு")}</dt>
              <dd>
                {hasTemperature
                  ? `${weather?.current?.temperature_2m} °C`
                  : text("Unavailable", "கிடைக்கவில்லை")}
              </dd>
              {hasTemperature && (
                <dd className="text-sm text-muted-foreground">
                  {weather?.current?.time} IST · {weather?.source}
                </dd>
              )}
            </div>
            <div>
              <dt className="font-semibold">
                {text("Latest usable satellite acquisition", "சமீபத்திய பயன்படக்கூடிய செயற்கைக்கோள் பதிவு")}
              </dt>
              <dd>
                {satellite?.latest_acquisition
                  ? `${satellite.latest_acquisition} UTC`
                  : text("Unavailable", "கிடைக்கவில்லை")}
              </dd>
              {satellite?.latest_acquisition && (
                <dd className="text-sm text-muted-foreground">
                  {satellite.source}
                  {satellite.status === "stale" && <> · {text("Historical observation", "பழைய பதிவு")}</>}
                </dd>
              )}
            </div>
          </dl>
        </details>
      )}
      <Message error={diary.error} />
      {!!diary.data?.seasons.length && (
        <section className="vision-season-snapshot">
          <label>
            {text("Choose a recorded season", "பதிவு செய்த பருவத்தைத் தேர்ந்தெடுக்கவும்")}
            <select
              value={seasonId}
              className={fieldClass}
              onChange={(event) => setSeasonId(event.target.value)}
            >
              <option value="">{text("Select a season record", "பருவப் பதிவைத் தேர்ந்தெடுக்கவும்")}</option>
              {diary.data.seasons.map((season) => (
                <option key={season._id} value={season._id}>
                  {season.name} · {day(season.startDate)}
                </option>
              ))}
            </select>
          </label>
          {selectedSeason && (
            <div className="mt-3 space-y-3">
              <p>
                {selectedSeason.crops
                  .map(
                    (crop) =>
                      text(crop.crop, cropInTamil(crop.crop)) + (crop.variety ? " / " + crop.variety : ""),
                  )
                  .join(" · ")}{" "}
                · {day(selectedSeason.startDate)}
              </p>
              <dl className="vision-evidence-band">
                <div>
                  <dt>{text("Recorded expenses", "பதிவு செய்த செலவுகள்")}</dt>
                  <dd>{money(selectedSeason.summary.expensePaise)}</dd>
                </div>
                <div>
                  <dt>{text("Recorded receipts", "பதிவு செய்த வரவுகள்")}</dt>
                  <dd>{money(selectedSeason.summary.receiptPaise)}</dd>
                </div>
                <div>
                  <dt>{text("Net margin", "நிகர வரவு மீதி")}</dt>
                  <dd>
                    {selectedSeason.summary.completeness.expenses &&
                    selectedSeason.summary.completeness.receipts &&
                    selectedSeason.summary.netMarginPaise != null
                      ? money(selectedSeason.summary.netMarginPaise)
                      : text("Withheld: incomplete records", "நிறுத்தப்பட்டுள்ளது: முழுமையற்ற பதிவுகள்")}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-muted-foreground">
                {text(
                  "Farmer-entered accounts, not verified transactions. This season selection does not change the scientific planting profile.",
                  "இவை விவசாயி உள்ளிட்ட கணக்குகள்; உறுதிப்படுத்திய பரிவர்த்தனைகள் அல்ல. இப்பருவத் தேர்வு அறிவியல் விதைப்புப் பதிவை மாற்றாது.",
                )}
              </p>
            </div>
          )}
          {diary.data.nextCursor && (
            <p className="text-xs">
              {text(
                "More season records are available in the diary.",
                "மேலும் பருவப் பதிவுகள் நாட்குறிப்பில் உள்ளன.",
              )}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
