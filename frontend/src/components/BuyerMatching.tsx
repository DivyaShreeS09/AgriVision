"use client";
import { cropInTamil } from "@/services/crops";
import { districtLabel } from "@/services/districts";
import { useState, type FormEvent } from "react";
import { backendApi, errorMessage } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { Panel, Message, fieldClass, actionClass, quietActionClass } from "@/components/ui/Workspace";
import { useLanguage } from "@/components/providers/Language";

type Preference = {
  enabled: boolean;
  businessName?: string;
  crop?: string;
  district?: string;
  minimumKg?: number;
  grade?: "A" | "B" | "C";
};
export function BuyerPreference() {
  const { text } = useLanguage();
  const preference = useApi<Preference>("/buyer-matching/preferences");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function save(value: Preference) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await backendApi.put("/buyer-matching/preferences", value);
      setNotice(
        value.enabled
          ? text("Business matching preference saved.", "வணிகப் பொருத்த விருப்பம் சேமிக்கப்பட்டது.")
          : text("Opt-in removed.", "ஒப்புதல் நீக்கப்பட்டது."),
      );
      preference.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const grade = fields.get("grade");
    void save({
      enabled: true,
      businessName: String(fields.get("businessName")),
      crop: String(fields.get("crop")),
      district: String(fields.get("district")),
      minimumKg: Number(fields.get("minimumKg")),
      ...(grade === "A" || grade === "B" || grade === "C" ? { grade } : {}),
    });
  }
  const saved = preference.data;
  return (
    <Panel>
      <h2 className="text-xl font-semibold">{text("Opt-in buyer matching", "ஒப்புதலுடன் வாங்குபவர் பொருத்தம்")}</h2>
      <p>
        {text(
          "Matching farmers can see the business label, crop, district, grade and minimum quantity. Your email and phone are private.",
          "பொருந்தும் விவசாயிகள் வணிகப் பெயர், பயிர், மாவட்டம், தரம், குறைந்தபட்ச அளவு ஆகியவற்றைப் பார்க்கலாம். மின்னஞ்சலும் தொலைபேசி எண்ணும் தனிப்பட்டவை.",
        )}
      </p>
      <Message loading={preference.loading} error={error || preference.error} />
      {notice && <p role="status">{notice}</p>}
      {saved && (
        <form
          data-writes=""
          className="grid gap-3 sm:grid-cols-2"
          key={JSON.stringify(saved)}
          onSubmit={submit}
        >
          <label>
            {text("Public business label", "பொது வணிகப் பெயர்")}
            <input
              name="businessName"
              className={fieldClass}
              required
              maxLength={80}
              defaultValue={saved.businessName}
            />
          </label>
          <label>
            {text("Preferred commodity", "விரும்பும் பயிர்")}
            <input name="crop" className={fieldClass} required maxLength={80} defaultValue={saved.crop} />
          </label>
          <label>
            {text("Preferred district", "விரும்பும் மாவட்டம்")}
            <input
              name="district"
              className={fieldClass}
              required
              maxLength={80}
              defaultValue={saved.district}
            />
          </label>
          <label>
            {text("Minimum quantity (kg)", "குறைந்தபட்ச அளவு (கிலோ)")}
            <input
              name="minimumKg"
              type="number"
              min={1}
              max={1000000}
              className={fieldClass}
              required
              defaultValue={saved.minimumKg}
            />
          </label>
          <label>
            {text("Preferred seller-declared grade", "விற்பனையாளர் அறிவித்த தர விருப்பம்")}
            <select name="grade" className={fieldClass} defaultValue={saved.grade ?? ""}>
              <option value="">{text("Any grade", "எந்தத் தரமும்")}</option>
              {["A", "B", "C"].map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
            </select>
          </label>
          <button className={actionClass} disabled={busy}>
            {text("Save opt-in", "ஒப்புதலைச் சேமி")}
          </button>
          {saved.enabled && (
            <button
              type="button"
              className={quietActionClass}
              disabled={busy}
              onClick={() => void save({ enabled: false })}
            >
              {text("Remove opt-in", "ஒப்புதலை நீக்கு")}
            </button>
          )}
        </form>
      )}
    </Panel>
  );
}

export function BuyerMatches({ listingId }: { listingId: string }) {
  const { language, text } = useLanguage();
  const [result, setResult] = useState<{
    data: { businessName: string; crop: string; district: string; minimumKg: number; grade: string | null }[];
    reason?: string;
    availableQuantityKg?: number;
  } | null>(null);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  async function lookup() {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      setResult((await backendApi.get("/buyer-matching/listings/" + listingId)).data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="space-y-2">
      <button className={quietActionClass} disabled={loading} onClick={() => void lookup()}>
        {text("Find opted-in buyers", "ஒப்புதல் அளித்த வாங்குபவர்களைக் கண்டறி")}
      </button>
      <Message loading={loading} error={error} />
      {result && (
        <div aria-live="polite">
          {result.data.length ? (
            <>
              <p className="text-sm">
                {text(
                  "Matches use the reported district, available stock and seller-declared grade. Exact grade preferences appear first.",
                  "பதிவுசெய்த மாவட்டம், கையிருப்பு, விற்பனையாளர் அறிவித்த தரம் ஆகியவை பொருத்தத்தில் பயன்படுத்தப்படுகின்றன. குறிப்பிட்ட தரத்தை விரும்புவோர் முதலில் காட்டப்படுகின்றனர்.",
                )}
              </p>
              <ul>
                {result.data.map((match, index) => (
                  <li key={index}>
                    {match.businessName} · {text(match.crop, cropInTamil(match.crop))} ·{" "}
                    {districtLabel(language, match.district)} · {text("minimum", "குறைந்தபட்சம்")}{" "}
                    {match.minimumKg} / {result.availableQuantityKg} kg ·{" "}
                    {match.grade
                      ? text("Preferred grade", "விரும்பும் தரம்") + " " + match.grade
                      : text("Any grade", "எந்தத் தரமும்")}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>
              {result.reason
                ? text(
                    "Enter the farm district to find compatible buyers.",
                    "பொருந்தும் வாங்குபவர்களைக் கண்டறிய வயலின் மாவட்டத்தை உள்ளிடவும்.",
                  )
                : text(
                    "No opted-in matches for this listing.",
                    "இந்தப் பட்டியலுக்குப் பொருந்தும் ஒப்புதல் அளித்த வாங்குபவர்கள் இல்லை.",
                  )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
