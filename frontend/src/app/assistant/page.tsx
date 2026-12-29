"use client";
import { translateScientific } from "@/services/scientificMessages";
import { districtLabel } from "@/services/districts";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowUp,
  CloudRain,
  FlaskConical,
  ListChecks,
  ReceiptIndianRupee,
  Sprout,
  Store,
} from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import type { Farm } from "@/services/types";
import { cropInTamil } from "@/services/crops";
import { useLanguage } from "@/components/providers/Language";
import { useSession } from "@/components/providers/Session";
import { Message, Workspace, actionClass, fieldClass } from "@/components/ui/Workspace";
import FieldFindings, { useDay } from "@/components/FieldFindings";
import type { BriefItem } from "@/hooks/useBrief";
import FieldPicker from "@/components/ui/FieldPicker";
import { ReadAloud, VoiceInput } from "@/components/Voice";
type Fact = { en: string; ta: string; source: string; time: string | null; url?: string; direct?: boolean };
type Answer = {
  mode: string;
  notice: string | null;
  facts: Fact[];
  findings?: BriefItem[];
  unavailable: { tool: string; reason: string }[];
  draft: { kind: string; date: string; note: string } | null;
  farm: { id: string; name: string } | null;
  context?: string;
  limited?: boolean;
};
type Turn = { id: string; question: string; answer?: Answer; error?: string };
type Season = { _id: string; name: string; status: string; startDate: string };
const ownSources: Record<string, string> = {
  "Your farm record": "உங்கள் வயல் பதிவு",
  "Your farm accounts": "உங்கள் பண்ணைக் கணக்கு",
  "Your farm diary": "உங்கள் நாட்குறிப்பு",
  "Your soil report": "உங்கள் மண் அறிக்கை",
  "Your field sensor": "உங்கள் வயல் உணரி",
  "Your crop health cases": "உங்கள் பயிர்நலப் பதிவு",
  "Your field plan": "உங்கள் வயல் திட்டம்",
  "Your action rooms": "உங்கள் குழுப் பணி",
  "Calculated from your question": "உங்கள் கேள்வியிலிருந்து கணக்கிடப்பட்டது",
};
const tools: Record<string, [string, string]> = {
  weather: ["weather", "வானிலை"],
  satellite: ["satellite records", "செயற்கைக்கோள் பதிவுகள்"],
  radar: ["radar records", "ரேடார் பதிவுகள்"],
  water: ["crop water estimate", "பயிர் நீர் மதிப்பீடு"],
  soil: ["soil information", "மண் தகவல்"],
  accounts: ["farm accounts", "பண்ணைக் கணக்குகள்"],
  stage: ["planting date and crop stage", "நடவுத் தேதி, பயிர் நிலை"],
  storage: ["storage guide", "சேமிப்பு வழிகாட்டி"],
  diary: ["diary entries", "நாட்குறிப்புப் பதிவுகள்"],
  seasons: ["past seasons", "முந்தைய பருவங்கள்"],
  sensors: ["sensor readings", "உணரி அளவீடுகள்"],
  cases: ["crop health cases", "பயிர்நலப் பதிவுகள்"],
  checks: ["suggested field checks", "பரிந்துரைத்த வயல் சோதனைகள்"],
  tasks: ["assigned tasks", "ஒதுக்கிய பணிகள்"],
  meetings: ["planned meetings", "திட்டமிட்ட கூட்டங்கள்"],
  market: ["market reports for this crop", "இப்பயிருக்கான சந்தை அறிக்கைகள்"],
  suitability: ["crop comparison", "பயிர் ஒப்பீடு"],
  pests: ["pest guide", "பூச்சி வழிகாட்டி"],
  schemes: ["schemes", "திட்டங்கள்"],
  alerts: ["official alerts", "அதிகாரப்பூர்வ எச்சரிக்கைகள்"],
  farm: ["field record", "வயல் பதிவு"],
};

function Draft({ draft, farmId }: { draft: NonNullable<Answer["draft"]>; farmId: string }) {
  const { text } = useLanguage(),
    session = useSession(),
    diary = useApi<{ seasons: Season[] }>(`/farms/${farmId}/lifecycle`),
    [state, setState] = useState(""),
    [error, setError] = useState(""),
    [requestId] = useState(() => crypto.randomUUID());
  const open = diary.data?.seasons.filter((s) => s.status === "open") || [];
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    setState("busy");
    setError("");
    try {
      await backendApi.post(`/farms/${farmId}/lifecycle/seasons/${f.get("season")}/events`, {
        requestId,
        kind: draft.kind,
        date: draft.date,
        note: f.get("note"),
      });
      setState("saved");
    } catch (e) {
      setError(errorMessage(e));
      setState("");
    }
  }
  if (session.data?.demo)
    return (
      <p>
        {text(
          "The demo cannot save diary notes. Create an account to keep your own.",
          "மாதிரியில் குறிப்புகளைச் சேமிக்க முடியாது. உங்கள் குறிப்புகளை வைத்திருக்க ஒரு கணக்கை உருவாக்குங்கள்.",
        )}
      </p>
    );
  if (state === "saved")
    return <p role="status">{text("Saved in your farm diary.", "பண்ணை நாட்குறிப்பில் சேமிக்கப்பட்டது.")}</p>;
  return (
    <div className="space-y-3">
      <p>
        {text(
          "Check this diary note. Nothing is saved until you confirm.",
          "இந்தக் குறிப்பைச் சரிபார்க்கவும். நீங்கள் உறுதி செய்யும் வரை எதுவும் சேமிக்கப்படாது.",
        )}
      </p>
      <Message error={error || diary.error} loading={diary.loading} />
      {diary.data &&
        (open.length ? (
          <form onSubmit={save} className="grid gap-3">
            <label>
              {text("Season", "பருவம்")}
              <select name="season" className={fieldClass}>
                {open.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {text("Field observation for", "கள அவதானிப்பு:")} {draft.date}
              <textarea
                name="note"
                defaultValue={draft.note}
                maxLength={500}
                rows={3}
                required
                className={fieldClass}
              />
            </label>
            <button className={actionClass} disabled={state === "busy"}>
              {text("Confirm and save", "உறுதி செய்து சேமிக்கவும்")}
            </button>
          </form>
        ) : (
          <p>
            {text(
              "Start a crop season in the farm diary first.",
              "முதலில் நாட்குறிப்பில் ஒரு பயிர்ப் பருவத்தைத் தொடங்கவும்.",
            )}
          </p>
        ))}
    </div>
  );
}
export default function Assistant() {
  const day = useDay();
  const { text, language } = useLanguage(),
    farms = useApi<Farm[]>("/farms"),
    [selected, setSelected] = useState(""),
    [turns, setTurns] = useState<Turn[]>([]),
    [question, setQuestion] = useState(""),
    [busy, setBusy] = useState(false),
    [listening, setListening] = useState(false);
  const farm = farms.data?.find((f) => f._id === selected) ?? farms.data?.[0];
  const icons = [Sprout, ListChecks, CloudRain, Store, ReceiptIndianRupee, FlaskConical];
  const starters = [
    text("How is my field doing?", "என் வயல் எப்படி இருக்கிறது?"),
    text("What should I check in the field today?", "இன்று வயலில் எதைச் சரிபார்க்க வேண்டும்?"),
    text("Will it rain this week?", "இந்த வாரம் மழை வருமா?"),
    text("What price is my crop getting?", "என் பயிருக்கு என்ன விலை கிடைக்கிறது?"),
    text("How much have I spent this season?", "இந்தப் பருவத்தில் எவ்வளவு செலவு செய்தேன்?"),
    text("What does my soil information say?", "என் மண் தகவல் என்ன சொல்கிறது?"),
  ];
  async function ask(value: string) {
    const q = value.trim();
    // Without the field list, the answer would wrongly say that there is no field.
    if (q.length < 2 || busy || farms.loading) return;
    const id = crypto.randomUUID(),
      last = turns.at(-1),
      previous = last?.answer?.context ?? last?.question;
    setTurns((t) => [...t, { id, question: q }]);
    setQuestion("");
    setBusy(true);
    try {
      const r = await backendApi.post<{ data: Answer }>(
        "/assistant/ask",
        { question: q, language, ...(previous ? { previous } : {}), ...(farm ? { farmId: farm._id } : {}) },
        { timeout: 120000 },
      );
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, answer: r.data.data } : x)));
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: errorMessage(e) } : x)));
    } finally {
      setBusy(false);
    }
  }
  const empty: Record<string, string> = {
    needs_farm: text(
      "Add a field first. I need its records to answer this.",
      "முதலில் ஒரு வயலைச் சேர்க்கவும். இதற்குப் பதிலளிக்க அதன் பதிவுகள் தேவை.",
    ),
    no_records: text("There are no records to answer this yet.", "இதற்குப் பதிலளிக்கப் பதிவுகள் இன்னும் இல்லை."),
    out_of_scope: text(
      "I can only look up your field records, weather, market reports, schemes and alerts. Try asking about one of those.",
      "உங்கள் வயல் பதிவுகள், வானிலை, சந்தை அறிக்கைகள், திட்டங்கள், எச்சரிக்கைகளை மட்டுமே என்னால் தேட முடியும். அவற்றில் ஒன்றைப் பற்றிக் கேளுங்கள்.",
    ),
  };
  return (
    <Workspace
      title={text("Ask about your farm", "உங்கள் பண்ணையைப் பற்றிக் கேளுங்கள்")}
      description={text(
        "Answers use your records and named sources. It can misread a question, so check the field, date and source shown. Nothing is saved without your confirmation.",
        "பதில்கள் உங்கள் பதிவுகளையும் பெயர் குறிப்பிட்ட மூலங்களையும் பயன்படுத்துகின்றன. கேள்வி தவறாகப் புரிந்துகொள்ளப்படலாம்; காட்டப்படும் வயல், தேதி, மூலத்தைச் சரிபாருங்கள். உங்கள் உறுதியின்றி எதுவும் சேமிக்கப்படாது.",
      )}
    >
      <Message error={farms.error} loading={farms.loading} />
      <div className="vision-assistant">
        <div>
          <div className="vision-chat" aria-live="polite">
            {!turns.length && (
              <section className="vision-ask">
                <h2>
                  {farm
                    ? text(
                        `What would you like to know about ${farm.farmName}?`,
                        `${farm.farmName} பற்றி என்ன தெரிந்துகொள்ள வேண்டும்?`,
                      )
                    : text("What would you like to know?", "என்ன தெரிந்துகொள்ள வேண்டும்?")}
                </h2>
                <div>
                  {starters.map((s, i) => {
                    const Icon = icons[i];
                    return (
                      <button key={s} type="button" onClick={() => void ask(s)}>
                        <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                        {s}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            {turns.map(({ id, question: q, answer: a, error }) => (
              <article key={id} id={"question-" + id}>
                <h2>{q}</h2>
                {!a && !error && (
                  <p role="status">
                    {text(
                      "Looking up your records. The first question can take up to a minute.",
                      "உங்கள் பதிவுகளைத் தேடுகிறது. முதல் கேள்விக்கு ஒரு நிமிடம் வரை ஆகலாம்.",
                    )}
                  </p>
                )}
                <Message error={error} />
                {a && (
                  <div className="space-y-3" id={"answer-" + id}>
                    {a.limited && (
                      <p className="text-sm text-muted-foreground">
                        {text(
                          "Limited mode: the AI service that reads questions is not available now. Fixed rules matched this question, so it may be misunderstood. Short, direct questions work best.",
                          "வரையறுக்கப்பட்ட நிலை: கேள்விகளைப் புரிந்துகொள்ளும் AI சேவை இப்போது கிடைக்கவில்லை. நிலையான விதிகளால் இக்கேள்வி பொருத்தப்பட்டது; தவறாகப் புரிந்துகொள்ளப்பட்டிருக்கலாம். சுருக்கமான, நேரடியான கேள்விகள் நல்லது.",
                        )}
                      </p>
                    )}
                    {a.notice && <p className="vision-chat-notice">{a.notice}</p>}
                    {a.draft &&
                      (farm ? <Draft draft={a.draft} farmId={farm._id} /> : <p>{empty.needs_farm}</p>)}
                    {!a.notice && empty[a.mode] && <p>{empty[a.mode]}</p>}
                    {(() => {
                      const best = a.facts.filter((f) => f.direct),
                        lead = best.length ? best : a.facts,
                        rest = best.length ? a.facts.filter((f) => !f.direct) : [];
                      const list = (rows: Fact[]) => (
                        <ul>
                          {rows.map((f, i) => (
                            <li key={i}>
                              <p>{f[language].replace(/\d{4}-\d{2}-\d{2}/g, (date) => day(date))}</p>
                              <small>
                                {f.url ? (
                                  <a href={f.url} target="_blank" rel="noopener noreferrer">
                                    {f.source}
                                  </a>
                                ) : (
                                  text(f.source, ownSources[f.source] || f.source)
                                )}
                                {f.time ? " · " + day(f.time) : ""}
                              </small>
                            </li>
                          ))}
                        </ul>
                      );
                      const told = a.findings ?? [];
                      if (told.length && !best.length)
                        return (
                          <>
                            <FieldFindings items={told} />
                            {!!lead.length && (
                              <details>
                                <summary>
                                  {text("Records behind this answer", "இந்தப் பதிலுக்கான பதிவுகள்")}
                                </summary>
                                {list(lead)}
                              </details>
                            )}
                          </>
                        );
                      return (
                        <>
                          {list(lead)}
                          {!!told.length && <FieldFindings items={told} />}
                          {!!rest.length && (
                            <details>
                              <summary>
                                {text(
                                  `${rest.length} more related records`,
                                  `தொடர்புடைய மேலும் ${rest.length} பதிவுகள்`,
                                )}
                              </summary>
                              {list(rest)}
                            </details>
                          )}
                        </>
                      );
                    })()}
                    {a.unavailable.map((u) => (
                      <p key={u.tool} className="text-sm text-muted-foreground">
                        {u.reason === "no_records"
                          ? text(`No ${tools[u.tool][0]} found.`, `${tools[u.tool][1]} இல்லை.`)
                          : text(
                              `Could not reach: ${tools[u.tool][0]}.`,
                              `பெற முடியவில்லை: ${tools[u.tool][1]}.`,
                            )}
                      </p>
                    ))}
                  </div>
                )}
                {a && <ReadAloud answer={() => document.getElementById("answer-" + id)?.innerText ?? ""} />}
              </article>
            ))}
          </div>
          <form
            className="vision-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(question);
            }}
          >
            <label className="sr-only" htmlFor="assistant-question">
              {text("Your question", "உங்கள் கேள்வி")}
            </label>
            <textarea
              id="assistant-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              readOnly={listening}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!listening) void ask(question);
                }
              }}
              maxLength={500}
              rows={2}
              className={fieldClass}
              placeholder={text("Ask, or type “Record that …”", "கேள்வி, அல்லது “பதிவு செய்: …”")}
            />
            <button
              className={actionClass}
              disabled={busy || listening || farms.loading || question.trim().length < 2}
              aria-label={text("Send question", "கேள்வியை அனுப்பவும்")}
            >
              <ArrowUp size={20} aria-hidden="true" />
            </button>
            <VoiceInput value={question} onText={setQuestion} onBusy={setListening} disabled={busy} />
          </form>
          <p className="mt-2 text-sm text-muted-foreground">
            {text(
              "To understand it, your question is sent to an AI service with the question before it, your crop and district. Your records, field location and account name are not sent. Phone numbers and similar details are removed when recognised, so please do not type private details.",
              "உங்கள் கேள்வியைப் புரிந்துகொள்ள, அதுவும் முந்தைய கேள்வியும் பயிர், மாவட்டத்துடன் ஒரு AI சேவைக்கு அனுப்பப்படும். உங்கள் பதிவுகள், வயலின் இருப்பிடம், கணக்குப் பெயர் அனுப்பப்படாது. தொலைபேசி எண் போன்ற விவரங்கள் கண்டறியப்பட்டால் நீக்கப்படும்; தனிப்பட்ட விவரங்களை எழுத வேண்டாம்.",
            )}{" "}
            {text(
              "When you speak, your browser's own speech service (Google, Apple or Microsoft, depending on the browser) turns the sound into text. AgriVision never receives or keeps the recording.",
              "நீங்கள் பேசும்போது, உலாவியின் பேச்சுச் சேவை (உலாவியைப் பொறுத்து Google, Apple அல்லது Microsoft) ஒலியை எழுத்தாக மாற்றுகிறது. ஒலிப்பதிவு AgriVision-க்கு வருவதில்லை; சேமிக்கப்படுவதும் இல்லை.",
            )}
          </p>
        </div>
        <aside
          className="vision-assistant-context"
          aria-label={text("What answers draw on", "பதில்களின் அடிப்படை")}
        >
          {farms.data && farms.data.length > 0 && (
            <FieldPicker
              farms={farms.data}
              value={farm?._id || ""}
              onChange={(id) => {
                setSelected(id);
                setTurns([]);
              }}
            />
          )}
          {farm && (
            <dl>
              <div>
                <dt>{text("Crop", "பயிர்")}</dt>
                <dd>{text(farm.cropType || "—", cropInTamil(farm.cropType || "—"))}</dd>
              </div>
              <div>
                <dt>{text("District", "மாவட்டம்")}</dt>
                <dd>
                  {districtLabel(language, farm.district ?? "") || text("Not entered", "பதிவு செய்யப்படவில்லை")}
                </dd>
              </div>
              <div>
                <dt>{text("Soil type", "மண் வகை")}</dt>
                <dd>
                  {translateScientific(language, farm.soilType ?? "") ||
                    text("Not entered", "பதிவு செய்யப்படவில்லை")}
                </dd>
              </div>
            </dl>
          )}
          {!!turns.length && (
            <nav aria-label={text("Questions in this visit", "இந்த வருகையின் கேள்விகள்")}>
              <h2>{text("Questions in this visit", "இந்த வருகையின் கேள்விகள்")}</h2>
              <ol>
                {turns.map((turn) => (
                  <li key={turn.id}>
                    <a href={"#question-" + turn.id}>{turn.question}</a>
                  </li>
                ))}
              </ol>
              <p>
                {text(
                  "This list clears when you leave the page or change the field.",
                  "பக்கத்தை விட்டு வெளியேறினால் அல்லது வயலை மாற்றினால் இப்பட்டியல் நீங்கும்.",
                )}
              </p>
            </nav>
          )}
          <details>
            <summary>{text("Records it can look up", "தேடக்கூடிய பதிவுகள்")}</summary>
            <ul>
              {Object.entries(tools).map(([key, [en, ta]]) => (
                <li key={key}>{text(en, ta)}</li>
              ))}
            </ul>
          </details>
        </aside>
      </div>
    </Workspace>
  );
}
