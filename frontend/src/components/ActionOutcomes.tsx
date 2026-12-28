"use client";
import { useRef, useState } from "react";
import { useLanguage } from "./providers/Language";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { actionClass, fieldClass } from "./ui/Workspace";
export type RecordedOutcome = {
  requestId: string;
  kind: string;
  observation_date: string;
  note: string;
  metrics: { harvest_kg?: number; sale_income_paise?: number; sold_kg?: number };
  satelliteChange?: { before: number; after: number; difference: number; interpretation: string };
};
export default function ActionOutcomes({
  farmId,
  plan,
  outcomes,
  onSaved,
}: {
  farmId: string;
  plan?: { revision: string; actions: { id: string; title: string; status: string }[] };
  outcomes: RecordedOutcome[];
  onSaved: () => void;
}) {
  const { text } = useLanguage(),
    [open, setOpen] = useState(false),
    [seasonId, setSeasonId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    pending = useRef("");
  const seasons = useApi<{ seasons: { _id: string; name: string }[] }>(
      open ? `/farms/${farmId}/lifecycle` : null,
    ),
    events = useApi<{
      events: { _id: string; kind: string; date: string; note: string; voidedAt?: string }[];
    }>(open && seasonId ? `/farms/${farmId}/lifecycle/seasons/${seasonId}` : null);
  const actions =
    plan?.actions.filter((a) => ["accepted", "in_progress", "completed"].includes(a.status)) || [];
  return (
    <details data-writes="" className="mt-5" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">
        {text("Link a performed action and its outcome", "செய்த பணியையும் அதன் முடிவையும் இணைக்கவும்")}
      </summary>
      <p>
        {text(
          "Accept a plan action, perform the field check, then link its actual diary record. Reported harvest or sales are not evidence that a recommendation caused the outcome.",
          "திட்டப் பணியை ஏற்று வயலில் செய்து, உண்மையான குறிப்பேட்டுப் பதிவை இணைக்கவும். அறுவடை அல்லது விற்பனைப் பதிவு மட்டும் பரிந்துரையால் முடிவு ஏற்பட்டது என்பதற்கான ஆதாரம் அல்ல.",
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      {actions.length ? (
        <form
          className="my-4 grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const f = new FormData(event.currentTarget);
            setError("");
            setBusy(true);
            pending.current ||= crypto.randomUUID();
            try {
              await backendApi.post(`/intelligence/${farmId}/twin/outcomes`, {
                requestId: pending.current,
                revision: plan!.revision,
                actionId: f.get("action"),
                seasonId,
                eventId: f.get("record"),
                ...(f.get("before")
                  ? { beforeObservationId: f.get("before"), afterObservationId: f.get("after") }
                  : {}),
              });
              pending.current = "";
              onSaved();
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {text("Accepted field action", "ஏற்றுக்கொண்ட வயல் பணி")}
            <select
              aria-label={text("Accepted field action", "ஏற்றுக்கொண்ட வயல் பணி")}
              name="action"
              className={fieldClass}
            >
              {actions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("Season containing the actual record", "உண்மைப் பதிவு உள்ள பருவம்")}
            <select
              aria-label={text("Season containing the actual record", "உண்மைப் பதிவு உள்ள பருவம்")}
              value={seasonId}
              onChange={(e) => setSeasonId(e.target.value)}
              className={fieldClass}
              required
            >
              <option value="">{text("Choose a season", "பருவத்தைத் தேர்ந்தெடுக்கவும்")}</option>
              {seasons.data?.seasons.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("Actual diary record", "உண்மையான குறிப்பேட்டுப் பதிவு")}
            <select
              aria-label={text("Actual diary record", "உண்மையான குறிப்பேட்டுப் பதிவு")}
              name="record"
              required
              className={fieldClass}
            >
              <option value="">{text("Choose a record", "பதிவைத் தேர்ந்தெடுக்கவும்")}</option>
              {events.data?.events
                .filter((e) => !e.voidedAt)
                .map((e) => (
                  <option key={e._id} value={e._id}>
                    {e.date} · {e.kind} · {e.note}
                  </option>
                ))}
            </select>
          </label>
          <details>
            <summary>
              {text("Optional scientific before/after comparison", "விருப்பமான அறிவியல் முன்/பின் ஒப்பீடு")}
            </summary>
            <p>
              {text(
                "Use stored observation IDs from the same plot, sensor and processing. Observations must fall before and after the full recorded action date. Changes are descriptive, not causal validation.",
                "அதே பகுதி, உணர்வி, செயலாக்கத்தின் சேமித்த கவனிப்பு அடையாளங்களைப் பயன்படுத்தவும். பணித் தேதிக்கு முழுமையாக முன்பும் பின்பும் கவனிப்புகள் இருக்க வேண்டும். மாற்றம் விவரிப்பு மட்டுமே; காரண உறுதி அல்ல.",
              )}
            </p>
            <label>
              {text("Before observation ID", "முந்தைய கவனிப்பு அடையாளம்")}
              <input name="before" className={fieldClass} />
            </label>
            <label>
              {text("After observation ID", "பிந்தைய கவனிப்பு அடையாளம்")}
              <input name="after" className={fieldClass} />
            </label>
          </details>
          <button disabled={busy} className={actionClass}>
            {text("Link stored evidence", "சேமித்த ஆதாரத்தை இணைக்கவும்")}
          </button>
        </form>
      ) : (
        <p>
          {text(
            "Accept a current action before recording its implementation.",
            "செயல்படுத்தியதைப் பதிவு செய்வதற்கு முன் தற்போதைய பணியை ஏற்கவும்.",
          )}
        </p>
      )}
      <ol>
        {outcomes.map((row) => (
          <li key={row.requestId} className="my-3">
            <p>
              {row.observation_date} · {row.note}
            </p>
            {row.metrics.harvest_kg !== undefined && (
              <p>
                {text("Recorded harvest", "பதிவான அறுவடை")}: {row.metrics.harvest_kg} kg
              </p>
            )}
            {row.metrics.sale_income_paise !== undefined && (
              <p>
                {text("Recorded sale income", "பதிவான விற்பனை வரவு")}: INR{" "}
                {(row.metrics.sale_income_paise / 100).toFixed(2)}
              </p>
            )}
            {row.satelliteChange && (
              <p>
                NDVI: {row.satelliteChange.before.toFixed(3)} → {row.satelliteChange.after.toFixed(3)} ·{" "}
                {text("Descriptive change only", "விவரிப்பு மாற்றம் மட்டுமே")}
              </p>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
