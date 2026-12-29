"use client";
import { cropInTamil } from "@/services/crops";
import { useRef, useState } from "react";
import Image from "next/image";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { useDay } from "@/components/FieldFindings";
import { useLanguage } from "./providers/Language";
import { actionClass, fieldClass } from "./ui/Workspace";
type Case = {
  _id: string;
  crop: string;
  revision: number;
  status: string;
  canManage: boolean;
  canReview: boolean;
  reviewConsent: boolean;
  reviewerId?: string;
  photoRef?: { seasonId: string; eventId: string };
  symptoms: {
    startedDate: string;
    parts: string[];
    signs: string[];
    distribution: string;
    description: string;
  };
  events: { id: string; kind: string; note?: string; at: string; disposition?: string; photoRef?: unknown }[];
};
export default function CropCases({ farmId }: { farmId?: string }) {
  const { text } = useLanguage(),
    day = useDay(),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [seasonId, setSeasonId] = useState("");
  const pending = useRef<Record<string, string>>({});
  const cases = useApi<Case[]>(open ? "/crop-cases" + (farmId ? "?farmId=" + farmId : "") : null);
  const seasons = useApi<{ seasons: { _id: string; name: string }[] }>(
    open && farmId ? `/farms/${farmId}/lifecycle` : null,
  );
  const records = useApi<{
    events: { _id: string; date: string; note: string; photoSha256?: string; voidedAt?: string }[];
  }>(seasonId && farmId ? `/farms/${farmId}/lifecycle/seasons/${seasonId}` : null);
  const token = (key: string) => pending.current[key] || (pending.current[key] = crypto.randomUUID());
  async function save(key: string, path: string, body: unknown, put = false) {
    setError("");
    setBusy(true);
    try {
      await (put ? backendApi.put(path, body) : backendApi.post(path, body));
      delete pending.current[key];
      cases.reload();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const kind = (value: string) =>
    ({
      open: text("Open", "திறந்தது"),
      opened: text("Owner-entered symptoms; not a diagnosis", "உரிமையாளர் பதிவு செய்த அறிகுறிகள்; நோயறிதல் அல்ல"),
      consent_granted: text("Sharing consent granted", "பகிர்வு ஒப்புதல் அளிக்கப்பட்டது"),
      consent_revoked: text("Sharing consent withdrawn", "பகிர்வு ஒப்புதல் நிறுத்தப்பட்டது"),
      follow_up: text("Follow-up observation", "தொடர் கவனிப்பு"),
      review: text("Staff review", "பணியாளர் மதிப்பாய்வு"),
      awaiting_farmer: text("More evidence requested", "மேலும் ஆதாரம் தேவை"),
      reviewed: text("Human review recorded", "மனித மதிப்பாய்வு பதிவானது"),
      closed: text("Closed", "முடிக்கப்பட்டது"),
      more_evidence: text("More evidence requested", "மேலும் ஆதாரம் தேவை"),
      field_visit: text("Field visit requested", "வயல் பார்வை கோரப்பட்டது"),
      laboratory_referral: text("Laboratory referral", "ஆய்வகப் பரிந்துரை"),
      observation_reviewed: text("Observation reviewed", "கவனிப்பு மதிப்பாய்வு செய்யப்பட்டது"),
    })[value] || value;
  return (
    <details className="vision-panel p-5" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">
        {farmId
          ? text("Crop symptoms and private review", "பயிர் அறிகுறிகளும் தனிப்பட்ட மதிப்பாய்வும்")
          : text("Assigned crop-health discussions", "ஒதுக்கப்பட்ட பயிர்நல கலந்துரையாடல்கள்")}
      </summary>
      <p>
        {text(
          "Record symptoms without assuming a diagnosis. Sharing is limited to a named existing application staff reviewer. Professional credentials, disease accuracy and treatment efficacy are not verified. Photos are not released for research.",
          "நோயறிதலை ஊகிக்காமல் அறிகுறிகளைப் பதிவு செய்யவும். குறிப்பிட்ட செயலிப் பணியாளருடன் மட்டுமே பகிரப்படும். தொழில்முறைத் தகுதி, நோயறிதல் துல்லியம், சிகிச்சைப் பலன் உறுதிப்படுத்தப்படவில்லை. படங்கள் ஆராய்ச்சிக்காக வெளியிடப்படாது.",
        )}
      </p>
      {(error || cases.error) && <p role="alert">{error || cases.error}</p>}
      {farmId && (
        <form
          data-writes=""
          className="mt-4 grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget,
              f = new FormData(form);
            const body = {
              requestId: token("create"),
              farmId,
              crop: f.get("crop"),
              symptoms: {
                startedDate: f.get("date"),
                parts: [f.get("part")],
                signs: [f.get("sign")],
                distribution: f.get("distribution"),
                description: f.get("description"),
              },
              ...(f.get("photo") ? { photoRef: { seasonId, eventId: f.get("photo") } } : {}),
            };
            if (await save("create", "/crop-cases", body)) form.reset();
          }}
        >
          <label>
            {text("Crop in this case", "இந்த நிகழ்வின் பயிர்")}
            <input name="crop" required maxLength={100} className={fieldClass} />
          </label>
          <label>
            {text("Symptoms first noticed", "அறிகுறிகள் முதலில் தெரிந்த தேதி")}
            <input name="date" type="date" required className={fieldClass} />
          </label>
          <label>
            {text("Affected part", "பாதிக்கப்பட்ட பகுதி")}
            <select aria-label={text("Affected part", "பாதிக்கப்பட்ட பகுதி")} name="part" className={fieldClass}>
              {[
                ["leaf", "Leaf", "இலை"],
                ["stem", "Stem", "தண்டு"],
                ["root", "Root", "வேர்"],
                ["flower", "Flower", "பூ"],
                ["fruit", "Fruit", "கனி"],
                ["whole_plant", "Whole plant", "முழுப் பயிர்"],
              ].map(([id, en, ta]) => (
                <option value={id} key={id}>
                  {text(en, ta)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("Visible sign", "தெரியும் அறிகுறி")}
            <select aria-label={text("Visible sign", "தெரியும் அறிகுறி")} name="sign" className={fieldClass}>
              {[
                ["wilting", "Wilting", "வாடுதல்"],
                ["spots", "Spots", "புள்ளிகள்"],
                ["discoloration", "Colour change", "நிற மாற்றம்"],
                ["lesions", "Lesions", "காயங்கள்"],
                ["stunting", "Stunting", "வளர்ச்சிக் குறைவு"],
                ["other", "Other", "மற்றவை"],
                ["unknown", "Uncertain", "உறுதியில்லை"],
              ].map(([id, en, ta]) => (
                <option value={id} key={id}>
                  {text(en, ta)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("Where is it visible?", "எங்கே தெரிகிறது?")}
            <select
              aria-label={text("Where is it visible?", "எங்கே தெரிகிறது?")}
              name="distribution"
              className={fieldClass}
            >
              {[
                ["unknown", "Not known", "தெரியவில்லை"],
                ["scattered", "Scattered plants", "சிதறிய பயிர்கள்"],
                ["edge", "Field edge", "வயல் ஓரம்"],
                ["whole_field", "Across field", "வயல் முழுவதும்"],
              ].map(([id, en, ta]) => (
                <option value={id} key={id}>
                  {text(en, ta)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("Describe what you observed", "கவனித்ததை விவரிக்கவும்")}
            <textarea name="description" required maxLength={1500} className={fieldClass} />
          </label>
          <label>
            {text("Season with an existing private photograph (optional)", "தனிப்பட்ட படம் உள்ள பருவம் (விருப்பம்)")}
            <select
              aria-label={text(
                "Season with an existing private photograph (optional)",
                "தனிப்பட்ட படம் உள்ள பருவம் (விருப்பம்)",
              )}
              className={fieldClass}
              value={seasonId}
              onChange={(e) => setSeasonId(e.target.value)}
            >
              <option value="">{text("No photograph", "படம் இல்லை")}</option>
              {seasons.data?.seasons.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {seasonId && (
            <label>
              {text("Photographed diary record", "படம் உள்ள குறிப்பேட்டுப் பதிவு")}
              <select
                aria-label={text("Photographed diary record", "படம் உள்ள குறிப்பேட்டுப் பதிவு")}
                name="photo"
                className={fieldClass}
              >
                <option value="">{text("Do not attach", "இணைக்க வேண்டாம்")}</option>
                {records.data?.events
                  .filter((e) => e.photoSha256 && !e.voidedAt)
                  .map((e) => (
                    <option value={e._id} key={e._id}>
                      {e.date} · {e.note}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button disabled={busy} className={actionClass}>
            {text("Open a private crop case", "தனிப்பட்ட பயிர் நிகழ்வைத் தொடங்கவும்")}
          </button>
        </form>
      )}
      <ol>
        {cases.data?.map((c) => (
          <li key={c._id} className="my-5">
            <details>
              <summary className="cursor-pointer font-semibold">
                {text(c.crop, cropInTamil(c.crop))} · {day(c.symptoms.startedDate)} · {kind(c.status)}
              </summary>
              <p>{c.symptoms.description}</p>
              {c.photoRef && (
                <Image
                  unoptimized
                  width={240}
                  height={160}
                  style={{ width: "auto", height: "auto", maxWidth: "100%", maxHeight: "16rem" }}
                  src={`/api/crop-cases/${c._id}/photo`}
                  alt={text(
                    "Consented private case photograph, not a diagnosis",
                    "ஒப்புதல் பெற்ற தனிப்பட்ட நிகழ்வுப் படம்; நோயறிதல் அல்ல",
                  )}
                />
              )}
              <ol>
                {c.events.map((e) => (
                  <li key={e.id} className="my-2">
                    <time dateTime={e.at}>{day(e.at)}</time>
                    <p>{e.kind === "opened" ? kind(e.kind) : e.note || kind(e.kind)}</p>
                    {e.disposition && <small>{kind(e.disposition)}</small>}
                  </li>
                ))}
              </ol>
              {c.canManage && (
                <form
                  data-writes=""
                  className="my-3 grid gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const f = new FormData(event.currentTarget);
                    await save(
                      "sharing" + c._id,
                      `/crop-cases/${c._id}/sharing`,
                      {
                        revision: c.revision,
                        consent: f.get("consent") === "on",
                        ...(f.get("reviewer") ? { reviewerId: f.get("reviewer") } : {}),
                      },
                      true,
                    );
                  }}
                >
                  <label>
                    {text("Agreed application staff reviewer ID", "ஒப்புக்கொண்ட செயலிப் பணியாளர் அடையாளம்")}
                    <input name="reviewer" defaultValue={c.reviewerId || ""} className={fieldClass} />
                  </label>
                  <label>
                    <input type="checkbox" name="consent" defaultChecked={c.reviewConsent} />
                    {text(
                      "I consent to share this case and its photographs with that staff reviewer, not for research.",
                      "இந்த நிகழ்வையும் படங்களையும் அந்தப் பணியாளருடன் பகிர ஒப்புக்கொள்கிறேன்; ஆராய்ச்சிக்கு அல்ல.",
                    )}
                  </label>
                  <button disabled={busy} className={actionClass}>
                    {text("Update or revoke sharing", "பகிர்வை மாற்றவும் அல்லது நிறுத்தவும்")}
                  </button>
                </form>
              )}
              {(c.canManage || c.canReview) && c.status !== "closed" && (
                <form
                  data-writes=""
                  className="grid gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const form = event.currentTarget,
                      f = new FormData(form);
                    if (
                      await save("event" + c._id, `/crop-cases/${c._id}/events`, {
                        requestId: token("event" + c._id),
                        revision: c.revision,
                        kind: c.canReview ? "review" : f.get("kind"),
                        note: f.get("note"),
                        ...(c.canReview ? { disposition: f.get("disposition") } : {}),
                      })
                    )
                      form.reset();
                  }}
                >
                  {c.canReview ? (
                    <label>
                      {text("Review next step", "மதிப்பாய்வின் அடுத்த படி")}
                      <select
                        name="disposition"
                        aria-label={text("Review next step", "மதிப்பாய்வின் அடுத்த படி")}
                        className={fieldClass}
                      >
                        {[
                          ["more_evidence", "Request more evidence", "மேலும் ஆதாரம் கேட்கவும்"],
                          ["field_visit", "Field visit", "வயல் பார்வை"],
                          ["laboratory_referral", "Laboratory referral", "ஆய்வகப் பரிந்துரை"],
                          ["observation_reviewed", "Observation reviewed", "கவனிப்பு மதிப்பாய்வு செய்யப்பட்டது"],
                        ].map(([id, en, ta]) => (
                          <option key={id} value={id}>
                            {text(en, ta)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label>
                      {text("Case update", "நிகழ்வுப் புதுப்பிப்பு")}
                      <select
                        name="kind"
                        aria-label={text("Case update", "நிகழ்வுப் புதுப்பிப்பு")}
                        className={fieldClass}
                      >
                        <option value="follow_up">{text("Follow-up observation", "தொடர் கவனிப்பு")}</option>
                        <option value="close">{text("Close this case", "இந்த நிகழ்வை முடிக்கவும்")}</option>
                      </select>
                    </label>
                  )}
                  <label>
                    {text("Review or follow-up note", "மதிப்பாய்வு அல்லது தொடர் கவனிப்புக் குறிப்பு")}
                    <textarea name="note" required maxLength={1500} className={fieldClass} />
                  </label>
                  <button disabled={busy} className={actionClass}>
                    {text("Save case update", "நிகழ்வுப் புதுப்பிப்பைச் சேமிக்கவும்")}
                  </button>
                </form>
              )}
            </details>
          </li>
        ))}
      </ol>
    </details>
  );
}
