"use client";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { useLanguage } from "./providers/Language";
import { actionClass, fieldClass } from "./ui/Workspace";
type Geography = {
  revision: number;
  boundaries: number[][];
  location: number[];
  district: string;
  editable: boolean;
  history_count: number;
  verification: { status: string; district?: string; version?: string; lgd_code?: string };
};
export default function FarmGeography({ farmId }: { farmId: string }) {
  const { text } = useLanguage(),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false);
  const base = `/farms/${farmId}/lifecycle`,
    geo = useApi<Geography>(open ? base + "/geography" : null);
  return (
    <details className="vision-panel p-5" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">
        {text("Field geography and boundary corrections", "வயலின் இருப்பிடமும் எல்லைத் திருத்தங்களும்")}
      </summary>
      {geo.loading && (
        <p role="status">{text("Checking saved geography", "சேமித்த இருப்பிட விவரங்களைச் சரிபார்க்கிறது")}</p>
      )}
      {(error || geo.error) && <p role="alert">{error || geo.error}</p>}
      {saved && (
        <p role="status">
          {text(
            "Boundary correction saved with its previous version.",
            "முந்தைய பதிப்புடன் எல்லைத் திருத்தம் சேமிக்கப்பட்டது.",
          )}
        </p>
      )}
      {geo.data && (
        <>
          <p>
            {geo.data.verification.status === "verified"
              ? text("Official district match", "அதிகாரப்பூர்வ மாவட்டப் பொருத்தம்") +
                `: ${geo.data.verification.district} · ${geo.data.verification.lgd_code} · ${geo.data.verification.version}`
              : geo.data.verification.status === "conflict"
                ? text(
                    "District and boundary conflict. Review before using regional intelligence.",
                    "மாவட்டமும் எல்லையும் முரண்படுகின்றன. வட்டாரத் தகவலைப் பயன்படுத்தும் முன் சரிபார்க்கவும்.",
                  )
                : text(
                    "Official polygons are not configured. The saved district remains user reported.",
                    "அதிகாரப்பூர்வ பலகோண எல்லைகள் அமைக்கப்படவில்லை. மாவட்டம் பயனர் பதிவாகவே உள்ளது.",
                  )}
          </p>
          <p>
            {text("Saved boundary revision", "சேமித்த எல்லைப் பதிப்பு")}: {geo.data.revision}
          </p>
          {!geo.data.editable ? (
            <p>
              {text(
                "This field has saved spatial or season evidence. Preserve its original boundary; register a corrected field separately to avoid changing the meaning of past measurements.",
                "இந்த வயலுக்குப் புவியியல் அல்லது பருவ ஆதாரங்கள் சேமிக்கப்பட்டுள்ளன. பழைய அளவீடுகளின் பொருள் மாறாமல் இருக்க அசல் எல்லையைப் பாதுகாக்கவும்; திருத்திய வயலைத் தனியாகப் பதிவு செய்யவும்.",
              )}
            </p>
          ) : (
            <form
              data-writes=""
              key={geo.data.revision}
              className="mt-4 grid gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                setError("");
                setSaved(false);
                setBusy(true);
                const fields = new FormData(event.currentTarget);
                try {
                  const lines = String(fields.get("boundary"))
                    .trim()
                    .split("\n")
                    .map((line) => line.split(",").map((s) => s.trim()));
                  if (
                    lines.some(
                      (line) => line.length !== 2 || line.some((s) => !s || !Number.isFinite(Number(s))),
                    )
                  )
                    throw new Error(
                      text(
                        "Enter longitude, latitude on each line.",
                        "ஒவ்வொரு வரியிலும் தீர்க்கரேகை, அட்சரேகை உள்ளிடவும்.",
                      ),
                    );
                  await backendApi.patch(base + "/boundary", {
                    revision: geo.data!.revision,
                    location: { lng: Number(fields.get("longitude")), lat: Number(fields.get("latitude")) },
                    boundaries: lines.map((line) => line.map(Number)),
                    ...(String(fields.get("district")).trim()
                      ? { district: String(fields.get("district")).trim() }
                      : {}),
                  });
                  setSaved(true);
                  geo.reload();
                } catch (e) {
                  setError(errorMessage(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                {text("Confirmed district", "உறுதிப்படுத்திய மாவட்டம்")}
                <input
                  name="district"
                  defaultValue={geo.data.district}
                  maxLength={80}
                  className={fieldClass}
                />
              </label>
              <label>
                {text("Field longitude", "வயலின் தீர்க்கரேகை")}
                <input
                  name="longitude"
                  type="number"
                  step="any"
                  required
                  defaultValue={geo.data.location[0]}
                  className={fieldClass}
                />
              </label>
              <label>
                {text("Field latitude", "வயலின் அட்சரேகை")}
                <input
                  name="latitude"
                  type="number"
                  step="any"
                  required
                  defaultValue={geo.data.location[1]}
                  className={fieldClass}
                />
              </label>
              <label>
                {text(
                  "Corrected boundary: longitude, latitude per line",
                  "திருத்திய எல்லை: ஒவ்வொரு வரியிலும் தீர்க்கரேகை, அட்சரேகை",
                )}
                <textarea
                  aria-label={text(
                    "Corrected boundary: longitude, latitude per line",
                    "திருத்திய எல்லை: ஒவ்வொரு வரியிலும் தீர்க்கரேகை, அட்சரேகை",
                  )}
                  name="boundary"
                  rows={5}
                  required
                  defaultValue={geo.data.boundaries.map((point) => point.join(",")).join("\n")}
                  className={fieldClass}
                />
              </label>
              <button disabled={busy} className={actionClass}>
                {text("Save boundary correction", "எல்லைத் திருத்தத்தைச் சேமிக்கவும்")}
              </button>
            </form>
          )}
        </>
      )}
    </details>
  );
}
