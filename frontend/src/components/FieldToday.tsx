"use client";
import Link from "next/link";
import { useState } from "react";
import { Cloud, CloudRain, CloudSun, Sun } from "lucide-react";
import { backendApi, errorMessage } from "@/services/api";
import { translateScientific } from "@/services/scientificMessages";
import { useLanguage } from "@/components/providers/Language";
import { Message, actionClass, quietActionClass } from "@/components/ui/Workspace";
import { useDay } from "./FieldFindings";
import type { Brief, BriefDay, BriefPlan, PlanAction, PlanStatus } from "@/hooks/useBrief";

/** Seven forecast days. Rain is written out, so nothing depends on the icon. */
export function WeekAhead({ days, source, at }: { days: BriefDay[]; source?: string; at?: string }) {
  const { text, language } = useLanguage(),
    day = useDay();
  if (!days.length) return null;
  // Added before rounding, the same way the findings and the monitoring page add it.
  const total = days.reduce((sum, d) => sum + d.rain_mm, 0);
  const icon = (rain: number) => (rain >= 15 ? CloudRain : rain >= 2.5 ? Cloud : rain > 0.2 ? CloudSun : Sun);
  return (
    <section
      className="field-week"
      aria-label={text("Weather for the next seven days", "அடுத்த ஏழு நாட்களின் வானிலை")}
    >
      {/* The strip scrolls sideways on a phone, so the keyboard must be able to reach it. */}
      <ol tabIndex={0} aria-label={text("Daily forecast", "தினசரி முன்னறிவிப்பு")}>
        {days.map((d, i) => {
          const Icon = icon(d.rain_mm);
          return (
            <li key={d.date}>
              <span>
                {i
                  ? day(d.date, true)
                  : d.partial
                    ? text("Rest of today", "இன்று மீதி நேரம்")
                    : text("Today", "இன்று")}
              </span>
              <Icon size={24} strokeWidth={1.5} aria-hidden="true" />
              {d.high_c != null && (
                <strong>
                  {Math.round(d.high_c)}°<small>{d.low_c != null && <> / {Math.round(d.low_c)}°</>}</small>
                </strong>
              )}
              <span>
                {d.rain_mm < 0.05
                  ? text("No rain", "மழை இல்லை")
                  : text(`${d.rain_mm.toFixed(1)} mm rain`, `${d.rain_mm.toFixed(1)} மி.மீ. மழை`)}
              </span>
            </li>
          );
        })}
      </ol>
      <p>
        <strong>
          {text(
            `${total.toFixed(1)} mm of rain in total over these ${days.length} days.`,
            `இந்த ${days.length} நாட்களில் மொத்தம் ${total.toFixed(1)} மி.மீ. மழை.`,
          )}
        </strong>{" "}
        {days[0].partial &&
          text("Today counts only the hours that are left.", "இன்றைய அளவில் மீதமுள்ள நேரம் மட்டுமே சேரும்.") + " "}
        {text("Area weather model, not a gauge in your field", "பகுதிக்கான வானிலை மாதிரி; வயலில் அளந்தது அல்ல")}
        {source && <> · {translateScientific(language, source)}</>}
        {at && <> · {day(at)}</>}
      </p>
    </section>
  );
}

/** The saved field checks with the farmer's decision beside each one. */
const recordNames: Record<string, [string, string]> = {
  activity: ["Field work", "களப் பணி"],
  machinery: ["Machinery", "இயந்திரம்"],
  planting: ["Planting", "விதைப்பு"],
  transplanting: ["Transplanting", "நடவு"],
  growth_stage: ["Growth stage", "வளர்ச்சி நிலை"],
  irrigation: ["Irrigation", "நீர்ப்பாசனம்"],
  input: ["Input use", "இடுபொருள்"],
  labour: ["Labour", "கூலி வேலை"],
  expense: ["Expense", "செலவு"],
  harvest: ["Harvest", "அறுவடை"],
  sale: ["Sale", "விற்பனை"],
  receipt: ["Receipt", "வரவு"],
  observation: ["Observation", "கள அவதானிப்பு"],
  storage: ["Storage", "சேமிப்பு"],
  loss: ["Loss", "இழப்பு"],
  transport: ["Transport", "போக்குவரத்து"],
  scouting: ["Pest check", "பூச்சி ஆய்வு"],
};
/** The farmer's own latest entries, beside the checks they answer. */
export function RecentRecords({ brief }: { brief: Brief }) {
  const { text } = useLanguage(),
    day = useDay();
  const rows = (brief.lifecycle ?? [])
    .flatMap((season) => season.recent_records)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  return (
    <section>
      <h2>{text("What you did last", "கடைசியாகச் செய்தவை")}</h2>
      {rows.length ? (
        <ul>
          {rows.map((row) => (
            <li key={row.event_id}>
              <strong>{text(...(recordNames[row.kind] ?? [row.kind, row.kind]))}</strong> · {day(row.date)}
              {row.note && <> · {row.note.slice(0, 80)}</>}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {text(
            "Nothing recorded yet. Noting watering, inputs and harvest makes these findings fit your field.",
            "இன்னும் பதிவு இல்லை. நீர் பாய்ச்சல், இடுபொருள், அறுவடையைப் பதிவு செய்தால் இத்தகவல்கள் உங்கள் வயலுக்குப் பொருந்தும்.",
          )}
        </p>
      )}
      <Link data-writes="" href="/farms#field-diary" className="vision-text-action">
        {text("Record today's work", "இன்றைய வேலையைப் பதிவு செய்யவும்")}
      </Link>
    </section>
  );
}
export function TodayChecks({
  farmId,
  plan,
  preparing,
  onSaved,
}: {
  farmId: string;
  plan: BriefPlan | null;
  preparing: boolean;
  onSaved: () => void;
}) {
  const { text, language } = useLanguage(),
    day = useDay(),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [changed, setChanged] = useState<Record<string, PlanStatus>>({});
  const science = (value: string) => translateScientific(language, value);
  const status = (a: PlanAction) => changed[plan?.revision + a.id] ?? a.status;
  async function decide(action: PlanAction, next: PlanStatus) {
    setBusy(action.id);
    setError("");
    try {
      await backendApi.patch(`/intelligence/${farmId}/twin/actions`, {
        id: action.id,
        status: next,
        revision: plan!.revision,
      });
      setChanged((c) => ({ ...c, [plan!.revision + action.id]: next }));
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
      onSaved();
    } finally {
      setBusy("");
    }
  }
  const open = plan?.actions.filter((a) => ["proposed", "accepted", "in_progress"].includes(status(a))) ?? [],
    closed = plan?.actions.filter((a) => !open.includes(a)) ?? [];
  return (
    <section className="field-checks" aria-labelledby="field-checks-title">
      <h2 id="field-checks-title">{text("Checks for this field", "இந்த வயலுக்கான சோதனைகள்")}</h2>
      <Message error={error} />
      {!plan && (
        <p role="status">
          {preparing
            ? text("Preparing checks from today's evidence…", "இன்றைய தகவல்களிலிருந்து சோதனைகள் தயாராகின்றன…")
            : text("No checks have been prepared yet.", "சோதனைகள் இன்னும் தயாராகவில்லை.")}
        </p>
      )}
      {plan && !open.length && (
        <p>
          {text(
            "Nothing is waiting. New checks appear when the weather, images or prices change.",
            "நிலுவை எதுவும் இல்லை. வானிலை, படங்கள், விலை மாறும்போது புதிய சோதனைகள் வரும்.",
          )}
        </p>
      )}
      {[open.slice(0, 3), open.slice(3)].map((group, i) => {
        const list = (
          <ol>
            {group.map((a) => {
              const now = status(a);
              return (
                <li key={a.id} data-status={now}>
                  <h3>{science(a.title)}</h3>
                  <p>{science(a.suggestion)}</p>
                  {a.source && (
                    <small>
                      {science(a.source)}
                      {a.at && <> · {day(a.at)}</>}
                    </small>
                  )}
                  <div data-writes="">
                    {now === "proposed" ? (
                      <>
                        <button
                          type="button"
                          className={actionClass}
                          disabled={!!busy}
                          onClick={() => void decide(a, "accepted")}
                        >
                          {text("I will do this", "இதைச் செய்கிறேன்")}
                        </button>
                        <button
                          type="button"
                          className={quietActionClass}
                          disabled={!!busy}
                          onClick={() => void decide(a, "dismissed")}
                        >
                          {text("Not needed", "தேவையில்லை")}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={actionClass}
                        disabled={!!busy}
                        onClick={() => void decide(a, "completed")}
                      >
                        {text("Mark as done", "முடிந்தது")}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        );
        return !group.length ? null : i ? (
          <details key="more">
            <summary>{text(`${group.length} more to look at`, `பார்க்க மேலும் ${group.length}`)}</summary>
            {list}
          </details>
        ) : (
          <div key="first">{list}</div>
        );
      })}
      {!!closed.length && (
        <details>
          <summary>
            {text(`${closed.length} finished or set aside`, `முடிந்தவை அல்லது ஒதுக்கியவை: ${closed.length}`)}
          </summary>
          <ul>
            {closed.map((a) => (
              <li key={a.id}>
                {science(a.title)} ·{" "}
                {status(a) === "completed" ? text("Done", "முடிந்தது") : text("Not needed", "தேவையில்லை")}
              </li>
            ))}
          </ul>
        </details>
      )}
      {plan && (
        <Link
          data-writes=""
          className="vision-text-action"
          href={`/monitoring?farm=${encodeURIComponent(farmId)}#field-plan`}
        >
          {text("Record what you found", "கண்டதைப் பதிவு செய்யவும்")}
        </Link>
      )}
    </section>
  );
}

/** Where each reading came from, how old it is, and what did not arrive. */
export function EvidenceDates({ brief, checking }: { brief: Brief; checking: boolean }) {
  const { text, language } = useLanguage(),
    day = useDay(),
    s = brief.sources ?? {};
  const rows = [
    {
      key: "weather",
      name: text("Weather forecast", "வானிலைக் கணிப்பு"),
      source: s.weather,
      at: s.weather?.retrieved_at,
      verb: text("received", "பெறப்பட்டது"),
    },
    {
      key: "satellite",
      name: text("Satellite image", "செயற்கைக்கோள் படம்"),
      source: s.vegetation,
      at: s.vegetation?.latest_acquisition,
      verb: text("taken", "எடுக்கப்பட்டது"),
    },
    {
      key: "commodity",
      name: text("Market prices", "சந்தை விலைகள்"),
      source: s.market,
      at: s.market?.report_date,
      verb: text("reported", "அறிக்கை"),
    },
    {
      key: "soil",
      name: text("Soil map estimate", "மண் வரைபட மதிப்பீடு"),
      source: s.soil,
      at: s.soil?.retrieved_at,
      verb: text("read", "படிக்கப்பட்டது"),
    },
  ];
  return (
    <ul className="field-dates">
      {rows.map(({ key, name, source, at, verb }) => {
        const waiting = checking && (source?.status === "pending" || brief.pending.includes(key));
        const state = waiting
          ? "loading"
          : source?.status === "available"
            ? "ready"
            : source?.status === "stale"
              ? "old"
              : "missing";
        return (
          <li key={key} data-state={state}>
            <strong>{name}</strong>
            <span>
              {at && ["ready", "old"].includes(state) ? (
                <>
                  {verb} {day(at)}
                  {state === "old" && <> · {text("old", "பழையது")}</>}
                </>
              ) : state === "loading" ? (
                at ? (
                  <>
                    {verb} {day(at)} · {text("looking for newer", "புதியது தேடப்படுகிறது")}
                  </>
                ) : (
                  text("loading…", "ஏற்றப்படுகிறது…")
                )
              ) : source?.status === "pending" ? (
                text("no answer yet. Try again later.", "பதில் வரவில்லை. பிறகு முயலவும்.")
              ) : (
                text("not available", "கிடைக்கவில்லை")
              )}
              {state === "missing" && source?.reason && source.status !== "pending" && (
                <small>{translateScientific(language, source.reason)}</small>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
