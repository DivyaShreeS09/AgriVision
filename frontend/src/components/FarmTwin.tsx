"use client";

import { useEffect, useState } from "react";
import { backendApi, errorMessage } from "@/services/api";
import { translateScientific } from "@/services/scientificMessages";
import { useLanguage } from "@/components/providers/Language";
import { Panel, Message, actionClass, quietActionClass, fieldClass } from "@/components/ui/Workspace";
import { useDay } from "@/components/FieldFindings";
import ActionOutcomes, { type RecordedOutcome } from "./ActionOutcomes";

type Source = {
  status: string;
  source?: string;
  retrieved_at?: string;
  latest_acquisition?: string;
  report_date?: string;
};
type Decision = "proposed" | "accepted" | "dismissed" | "completed" | "in_progress";
type Action = {
  id: string;
  category: string;
  title: string;
  suggestion: string;
  status: Decision;
  timing: "next_field_visit" | "before_inputs" | "before_sale";
  evidence: {
    source: string;
    timestamp: string;
    threshold_mm?: number;
    days?: { date: string; amount_mm: number }[];
  };
  outcome?: "superseded" | "no_longer_applicable";
};
type Plan = { revision: string; publishedAt: string; actions: Action[] };
type Run = { id: string; status: "queued" | "observing" | "planning" | "complete" | "failed" };
type Twin = {
  outcomes?: RecordedOutcome[];
  monitoring: boolean;
  planAlerts?: boolean;
  planAlertEmail?: boolean;
  nextRunAt?: string;
  eventDueAt?: string;
  run?: Run;
  plan?: Plan;
  history: Plan[];
  staleSignals?: string[];
  snapshot?: { generatedAt: string; assessmentStatus: string; evidence: Record<string, Source> };
  timeline: {
    at: string;
    assessmentStatus: string;
    cropStage?: string | null;
    changed?: boolean;
    rainfall?: { end: string; percentile: number } | null;
    changes?: {
      kind: string;
      from: HistoricalValue;
      to: HistoricalValue;
    }[];
  }[];
  notes: { id: string; kind: "field" | "irrigation" | "planning"; text: string; at: string }[];
};
type HistoricalValue = {
  status?: string;
  value?: number | string;
  source?: string;
  at?: string;
  unit?: string;
};

export default function FarmTwin({ farmId }: { farmId: string }) {
  const { text } = useLanguage();
  const [open, setOpen] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#field-plan",
  );
  return (
    <details
      id="field-plan"
      open={open}
      className="agri-panel p-5 md:p-7"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-xl font-semibold">
        {text("Farm evidence and action plan", "வயல் ஆதாரங்களும் செயல் திட்டமும்")}
      </summary>
      {open && <FarmTwinContent farmId={farmId} />}
    </details>
  );
}

function FarmTwinContent({ farmId }: { farmId: string }) {
  const { language, text } = useLanguage();
  const day = useDay();
  const path = "/intelligence/" + farmId + "/twin";
  const [twin, setTwin] = useState<Twin | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [summary, setSummary] = useState<{
    mode: "rules" | "local";
    actionId: string | null;
    revision: string;
  }>();
  const [summarizing, setSummarizing] = useState(false);
  const [kind, setKind] = useState<"field" | "irrigation">("field");
  const run = twin?.run;
  const active = run && ["queued", "observing", "planning"].includes(run.status);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let timer: number | undefined;
    async function load() {
      try {
        const { data } = await backendApi.get(path, { signal: controller.signal });
        if (cancelled) return;
        setTwin(data.data);
        const state = data.data?.run?.status;
        if (["queued", "observing", "planning"].includes(state)) timer = window.setTimeout(load, 8500);
      } catch (cause) {
        if (!cancelled) setError(errorMessage(cause));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, run?.id]);

  async function save(request: () => Promise<{ data: { data: Twin } }>) {
    setBusy(true);
    setError("");
    try {
      const { data } = await request();
      setTwin(data.data);
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const date = (value?: string) => {
    if (!value) return "—";
    const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const localTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value);
    return new Date(localTime ? value + "+05:30" : value).toLocaleString(
      language === "ta" ? "ta-IN" : "en-IN",
      { dateStyle: "medium", timeStyle: dayOnly ? undefined : "short", timeZone: "Asia/Kolkata" },
    );
  };
  const science = (value: string) => translateScientific(language, value);
  const status = (value: string) =>
    ({
      queued: text("Queued", "வரிசையில் உள்ளது"),
      observing: text("Collecting evidence", "ஆதாரங்கள் சேகரிக்கப்படுகின்றன"),
      planning: text("Preparing plan", "திட்டம் தயாராகிறது"),
      complete: text("Assessment saved", "மதிப்பீடு சேமிக்கப்பட்டது"),
      failed: text("Assessment failed. You can request it again.", "மதிப்பீடு தோல்வியடைந்தது. மீண்டும் கோரலாம்."),
      available: text("Available", "கிடைக்கிறது"),
      partial: text("Partial evidence", "பகுதி ஆதாரம்"),
      unavailable: text("Unavailable", "கிடைக்கவில்லை"),
      proposed: text("For review", "மதிப்பாய்வுக்கு"),
      stale: text("Stale", "காலாவதியானது"),
      accepted: text("Accepted", "ஏற்கப்பட்டது"),
      dismissed: text("Dismissed", "நிராகரிக்கப்பட்டது"),
      completed: text("Completed", "நிறைவடைந்தது"),
      in_progress: text("In progress", "நடைபெறுகிறது"),
      superseded: text("Superseded", "புதிய சோதனையால் மாற்றப்பட்டது"),
      no_longer_applicable: text("No longer applicable", "இப்போது பொருந்தாது"),
    })[value] ?? value;
  const timing = (value: Action["timing"]) =>
    ({
      next_field_visit: text("At the next field visit", "அடுத்த வயல் பார்வையில்"),
      before_inputs: text("Before changing inputs", "இடுபொருட்களை மாற்றும் முன்"),
      before_sale: text("Before planning a sale", "விற்பனையைத் திட்டமிடும் முன்"),
    })[value];
  const names: Record<string, string> = {
    weather: text("Modeled weather", "மாதிரி வானிலை"),
    soil: text("Estimated soil properties", "மதிப்பிடப்பட்ட மண் பண்புகள்"),
    vegetation: text("Satellite observations", "செயற்கைக்கோள் அவதானிப்புகள்"),
    market: text("Reported market prices", "அறிக்கையிடப்பட்ட சந்தை விலைகள்"),
    rainfall: text("Historical rainfall rank", "வரலாற்று மழைப்பொழிவுத் தரவரிசை"),
    water: text("Modeled crop-water balance", "மாதிரி பயிர் நீர் சமநிலை"),
    crop: text("Estimated growth stage", "மதிப்பிடப்பட்ட வளர்ச்சி நிலை"),
    note: text("Farmer observation", "விவசாயி அவதானிப்பு"),
  };
  const historicalValue = (entry: HistoricalValue) =>
    entry.value == null
      ? status(entry.status || "unavailable")
      : /^\d{4}-\d\d-\d\d$/.test(String(entry.value))
        ? day(entry.value)
        : [science(String(entry.value)), entry.unit].filter(Boolean).join(" ");
  return (
    <Panel>
      <p className="text-sm text-muted-foreground">
        {text(
          "Save an assessment for this farm and review suggested checks. Accepting a check records your choice.",
          "இந்த வயலின் மதிப்பீட்டைச் சேமித்து பரிந்துரைக்கப்பட்ட சோதனைகளைப் பாருங்கள். ஏற்றுக்கொள்ளும் சோதனை உங்கள் தேர்வாகச் சேமிக்கப்படும்.",
        )}
      </p>
      <div data-writes="" className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={actionClass}
          disabled={loading || busy || !!active}
          onClick={() => void save(() => backendApi.post(path + "/runs", { requestId: crypto.randomUUID() }))}
        >
          {text("Request assessment", "மதிப்பீட்டைக் கோரவும்")}
        </button>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!twin?.monitoring}
            disabled={loading || busy}
            onChange={(event) => {
              const enabled = event.target.checked;
              void save(() => backendApi.put(path + "/monitoring", { enabled }));
            }}
          />
          {text(
            "Reassess daily and when new evidence is saved",
            "தினமும் புதிய ஆதாரம் சேமிக்கப்படும்போதும் மறுமதிப்பீடு செய்யவும்",
          )}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!twin?.planAlertEmail}
            disabled={loading || busy || !twin?.planAlerts}
            onChange={(event) => {
              const enabled = event.target.checked;
              void save(() => backendApi.put(path + "/plan-alerts", { enabled, channel: "email" }));
            }}
          />
          {text(
            "Also email plan changes when mail is enabled",
            "மின்னஞ்சல் இயக்கப்பட்டால் திட்ட மாற்றங்களையும் அனுப்பவும்",
          )}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!twin?.planAlerts}
            disabled={loading || busy}
            onChange={(event) => {
              const enabled = event.target.checked;
              void save(() => backendApi.put(path + "/plan-alerts", { enabled }));
            }}
          />
          {text("In-app plan change alerts", "செயலியில் திட்ட மாற்ற அறிவிப்புகள்")}
        </label>
      </div>
      <Message
        error={
          error === "Wait at least one minute between assessment requests."
            ? text(error, "மதிப்பீட்டுக் கோரிக்கைகளுக்கு இடையே குறைந்தது ஒரு நிமிடம் காத்திருங்கள்.")
            : error
        }
        loading={loading}
      />
      {run && <p role="status">{status(run.status)}</p>}
      {twin?.monitoring && (
        <p>
          {text("Next scheduled review", "அடுத்த திட்டமிட்ட ஆய்வு")} · {date(twin.nextRunAt)} IST
        </p>
      )}
      {twin?.eventDueAt && (
        <p>
          {text("New evidence queued for review", "புதிய ஆதாரம் மறுஆய்வுக்கு வரிசையில் உள்ளது")} ·{" "}
          {date(twin.eventDueAt)} IST
        </p>
      )}
      {!!twin?.staleSignals?.length && (
        <p role="status">
          {text("Evidence needs a fresh check", "ஆதாரத்தைப் புதிதாகச் சரிபார்க்க வேண்டும்")} ·{" "}
          {twin.staleSignals.map((kind) => names[kind] || kind).join(" · ")}
        </p>
      )}
      {twin?.snapshot && (
        <details className="border-t border-border pt-4">
          <summary className="cursor-pointer font-semibold">
            {text("Evidence and recent assessments", "ஆதாரங்களும் அண்மைய மதிப்பீடுகளும்")}
          </summary>
          <p>
            {status(twin.snapshot.assessmentStatus)} · {date(twin.snapshot.generatedAt)} IST
          </p>
          <ul className="space-y-1">
            {Object.entries(twin.snapshot.evidence).map(([key, evidence]) => (
              <li key={key}>
                {names[key]} · {status(twin.staleSignals?.includes(key) ? "stale" : evidence.status)}{" "}
                {evidence.source && <> · {evidence.source}</>}
                {(evidence.latest_acquisition || evidence.report_date || evidence.retrieved_at) && (
                  <>
                    {" "}
                    · {date(evidence.latest_acquisition || evidence.report_date || evidence.retrieved_at)} IST
                  </>
                )}
              </li>
            ))}
          </ul>
          <ol className="mt-3 text-sm">
            {[...twin.timeline].reverse().map((item, index) => (
              <li key={item.at + index}>
                {date(item.at)} IST · {status(item.assessmentStatus)}{" "}
                {item.cropStage && <> · {science(item.cropStage)}</>}
                {item.changed && <> · {text("Plan updated", "திட்டம் புதுப்பிக்கப்பட்டது")}</>}
                {item.rainfall && (
                  <>
                    {" "}
                    · {text("Modeled rainfall percentile", "மாதிரி மழைப்பொழிவு சதவீதத் தரவரிசை")}{" "}
                    {item.rainfall.percentile} ({item.rainfall.end} UTC)
                  </>
                )}
                {!!item.changes?.length && (
                  <ul className="ml-4 list-disc">
                    {item.changes.map((change) => (
                      <li key={change.kind}>
                        {names[change.kind] || change.kind} · {historicalValue(change.from)} →{" "}
                        {historicalValue(change.to)}
                        {change.to.source && <> · {science(change.to.source)}</>}
                        {change.to.at && <> · {date(change.to.at)}</>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
      {twin?.plan && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">
            {text("Suggested field checks", "பரிந்துரைக்கப்படும் வயல் சோதனைகள்")}
          </h3>
          {twin.plan.actions.some((action) => action.status === "proposed") && (
            <button
              type="button"
              className={actionClass}
              disabled={busy}
              onClick={async () => {
                const revision = twin.plan!.revision;
                setError("");
                setBusy(true);
                setSummarizing(true);
                try {
                  const { data } = await backendApi.post(path + "/summary", {});
                  setSummary({ ...data.data, revision });
                } catch (cause) {
                  setError(errorMessage(cause));
                } finally {
                  setSummarizing(false);
                  setBusy(false);
                }
              }}
            >
              {text("Summarize the next field check", "அடுத்த வயல் சோதனையைச் சுருக்கமாகக் காட்டு")}
            </button>
          )}
          {summarizing && (
            <p role="status">{text("Preparing the check summary…", "சோதனைச் சுருக்கம் தயாராகிறது…")}</p>
          )}
          {summary?.revision === twin.plan.revision &&
            twin.plan.actions
              .filter((action) => action.id === summary.actionId && action.status === "proposed")
              .map((action) => (
                <p key={action.id} role="status">
                  {summary.mode === "local"
                    ? text("Selected by local assistant", "உள்ளூர் உதவியாளர் தேர்வு செய்தது")
                    : text("Selected by plan rules", "திட்ட விதிகளின் தேர்வு")}
                  {" · "}
                  {science(action.title)}. {science(action.suggestion)}
                </p>
              ))}
          {!twin.plan.actions.length && (
            <p>
              {text(
                "No supported checks from the available evidence.",
                "கிடைத்த ஆதாரங்களிலிருந்து சோதனைகளைப் பரிந்துரைக்க முடியவில்லை.",
              )}
            </p>
          )}
          {twin.plan.actions.map((action) => (
            <article key={action.id} className="space-y-2 border-t border-border pt-3">
              <h4 className="font-semibold">{science(action.title)}</h4>
              <p>{science(action.suggestion)}</p>
              <p className="text-sm">
                {timing(action.timing)} · {status(action.status)}
              </p>
              <p className="text-sm text-muted-foreground">
                {science(action.evidence.source)} · {date(action.evidence.timestamp)} IST
              </p>
              {!!action.evidence.days?.length && (
                <div className="text-sm">
                  <p>
                    {text("Modeled calendar-day rain", "மாதிரி நாள்காட்டி நாள் மழை")} ·{" "}
                    {action.evidence.days.map((day) => day.date + " " + day.amount_mm + " mm").join(" · ")}
                  </p>
                  <a
                    className="underline"
                    href="https://mausam.imd.gov.in/imd_latest/contents/pdf/forecasting_sop.pdf#page=25"
                  >
                    {text("IMD rainfall reference", "IMD மழைப்பொழிவு குறிப்பு")} ·{" "}
                    {action.evidence.threshold_mm} mm
                  </a>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                {text(
                  "Review this check again if field conditions or the supporting evidence change.",
                  "வயல் நிலை அல்லது ஆதாரம் மாறினால் இந்தச் சோதனையை மீண்டும் பரிசீலிக்கவும்.",
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {(action.status === "proposed"
                  ? (["accepted", "dismissed"] as const)
                  : action.status === "accepted"
                    ? (["in_progress", "completed"] as const)
                    : action.status === "in_progress"
                      ? (["completed"] as const)
                      : []
                ).map((decision) => (
                  <button
                    data-writes=""
                    key={decision}
                    type="button"
                    className={
                      decision === "dismissed" || decision === "in_progress" ? quietActionClass : actionClass
                    }
                    disabled={busy}
                    onClick={() =>
                      void save(() =>
                        backendApi.patch(path + "/actions", {
                          id: action.id,
                          status: decision,
                          revision: twin.plan?.revision,
                        }),
                      )
                    }
                  >
                    {decision === "accepted"
                      ? text("Accept check", "சோதனையை ஏற்கவும்")
                      : decision === "dismissed"
                        ? text("Dismiss check", "சோதனையை நிராகரிக்கவும்")
                        : decision === "in_progress"
                          ? text("Start check", "சோதனையைத் தொடங்கவும்")
                          : text("Mark complete", "நிறைவாகக் குறிக்கவும்")}
                  </button>
                ))}
              </div>
            </article>
          ))}
          {!!twin.history.length && (
            <details>
              <summary className="cursor-pointer font-semibold">
                {text("Previous plans", "முந்தைய திட்டங்கள்")}
              </summary>
              <ol>
                {[...twin.history].reverse().map((plan) => (
                  <li key={plan.revision} className="mt-2">
                    {date(plan.publishedAt)} IST
                    <ul>
                      {plan.actions.map((action) => (
                        <li key={action.id}>
                          {science(action.title)} · {status(action.status)}
                          {action.outcome && <> · {status(action.outcome)}</>}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
      <form
        data-writes=""
        className="space-y-3 border-t border-border pt-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (
            await save(() => backendApi.post(path + "/notes", { id: crypto.randomUUID(), kind, text: note }))
          )
            setNote("");
        }}
      >
        <h3 className="text-lg font-semibold">{text("Farmer observations", "விவசாயியின் அவதானிப்புகள்")}</h3>
        <label className="block">
          {text("Observation type", "அவதானிப்பு வகை")}
          <select
            className={fieldClass}
            value={kind}
            onChange={(event) => setKind(event.target.value === "irrigation" ? "irrigation" : "field")}
          >
            <option value="field">{text("Field note", "வயல் குறிப்பு")}</option>
            <option value="irrigation">{text("Irrigation note", "பாசனக் குறிப்பு")}</option>
          </select>
        </label>
        <label className="block">
          {text("What did you observe?", "நீங்கள் என்ன கவனித்தீர்கள்?")}
          <textarea
            className={fieldClass}
            required
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <button type="submit" className={actionClass} disabled={busy || !note.trim()}>
          {text("Save observation", "அவதானிப்பைச் சேமிக்கவும்")}
        </button>
      </form>
      {!!twin?.notes.length && (
        <ol className="space-y-2">
          {[...twin.notes].reverse().map((item) => (
            <li key={item.id} className="break-words">
              <p className="text-sm text-muted-foreground">
                {item.kind === "planning"
                  ? text("Planning note", "திட்டமிடல் குறிப்பு")
                  : item.kind === "irrigation"
                    ? text("Irrigation note", "பாசனக் குறிப்பு")
                    : text("Field note", "வயல் குறிப்பு")}{" "}
                · {date(item.at)} IST
              </p>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      )}
      <ActionOutcomes
        farmId={farmId}
        plan={twin?.plan}
        outcomes={twin?.outcomes || []}
        onSaved={() => void save(() => backendApi.get(path))}
      />
    </Panel>
  );
}
