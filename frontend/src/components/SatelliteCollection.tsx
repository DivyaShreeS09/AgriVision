"use client";
import { useLanguage } from "@/components/providers/Language";
import { translateScientific } from "@/services/scientificMessages";

import { useState, useEffect } from "react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { actionClass, fieldClass, Message, Panel } from "@/components/ui/Workspace";

type Sensor = "sentinel-2" | "landsat";
type Collection = {
  enabled: boolean;
  sensor: Sensor;
  nextAt: string;
  active: boolean;
  pending: number;
  completed: number;
  skipped: number;
  historyStart?: string;
  historyCursor?: string;
  historyCompleted?: boolean;
  historicalWindows?: number;
  totalProcessed?: number;
  quality?: {
    storedScenes: number;
    usableNDVIDates: number;
    usableNDMIDates: number;
    historySpanDays: number;
    forecastHistoryReady: boolean;
    latestUsableDate: string | null;
    countLimited: boolean;
  };
  lastSuccess?: string;
  lastAttemptAt?: string | null;
  lastCatalogueAt?: string | null;
  failures?: number;
  lastError?: string;
};

export default function SatelliteCollection({ farmId, active = true }: { farmId: string; active?: boolean }) {
  const { language, text } = useLanguage();
  const tr = (value?: string | null) => translateScientific(language, value ?? "");
  const path = "/intelligence/" + farmId + "/satellite/collection";
  const request = useApi<Collection | null>(path);
  const [updated, setUpdated] = useState<Collection | null>(null);
  const [sensor, setSensor] = useState<Sensor>("sentinel-2");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const collection = updated ?? request.data;
  const enabled = collection?.enabled === true;

  useEffect(() => {
    if (!active || !enabled || saving) return;

    const controller = new AbortController();
    let pending = false;

    async function refresh() {
      if (pending || controller.signal.aborted || document.visibilityState !== "visible") return;

      pending = true;

      try {
        const { data } = await backendApi.get<{
          data: Collection;
        }>(path, { signal: controller.signal });

        if (!controller.signal.aborted) {
          setUpdated(data.data);
          setError("");
        }
      } catch {
        if (!controller.signal.aborted) {
          setError("Status refresh failed. Will retry automatically.");
        }
      } finally {
        pending = false;
      }
    }

    const timer = window.setInterval(() => {
      void refresh();
    }, 15000);

    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [path, active, enabled, saving]);
  async function configure(enabled: boolean) {
    setSaving(true);
    setError("");
    try {
      const { data } = await backendApi.put<{ data: Collection }>(path, {
        enabled,
        sensor: collection?.sensor ?? sensor,
      });
      setUpdated(data.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel>
      <h2 className="text-xl font-semibold">
        {text("Automatic satellite collection", "தானியங்கி செயற்கைக்கோள் தரவு சேகரிப்பு")}
      </h2>
      <Message
        loading={request.loading || saving}
        error={error || request.error ? tr(error || request.error) : undefined}
      />
      <p>
        {text(
          "When enabled, AgriVision uses the selected boundary to find and process public satellite scenes. It scans recent scenes first, then up to 180 days of history, and checks for newer scenes daily after that. Saved history uses scenes under 30% cloud. Newer, cloudier scenes are also checked for a clear view of your field.",
          "இயக்கப்பட்டால், தேர்ந்தெடுத்த எல்லையைக் கொண்டு AgriVision பொதுச் செயற்கைக்கோள் படங்களைத் தேடிச் செயலாக்கும். முதலில் சமீபத்திய படங்களையும், பின்னர் 180 நாட்கள் வரையிலான பழைய படங்களையும் தேடும். பின்னர் தினமும் புதிய படங்களைச் சரிபார்க்கும். பழைய பதிவுகளுக்கு 30%க்கும் குறைவான மேகம் உள்ள படங்கள் பயன்படும். புதிய படங்களில் மேகம் அதிகம் இருந்தாலும், உங்கள் வயல் தெளிவாகத் தெரிகிறதா என்று பார்க்கப்படும்.",
        )}
      </p>
      {!collection && !request.loading && !request.error && (
        <label>
          {text("Collection sensor", "செயற்கைக்கோள் உணரி")}
          <select
            className={fieldClass}
            value={sensor}
            onChange={(event) => setSensor(event.target.value as Sensor)}
          >
            <option value="sentinel-2">Sentinel-2</option>
            <option value="landsat">Landsat 8/9</option>
          </select>
        </label>
      )}
      {collection && (
        <div className="space-y-2">
          <p role="status">
            {collection.enabled && !collection.active && collection.lastError
              ? text("Scheduled after an issue", "சிக்கலுக்குப் பிறகு திட்டமிடப்பட்டது")
              : tr(collection.enabled ? (collection.active ? "Processing" : "Scheduled") : "Paused")}{" "}
            · {collection.sensor}
          </p>
          <p>
            {collection.completed} {text("processed in this scan", "இந்தத் தேடலில் செயலாக்கப்பட்டவை")} ·{" "}
            {collection.pending} {text("pending", "நிலுவையில்")}
            {collection.skipped > 0 && (
              <>
                {" "}
                · {collection.skipped} {text("skipped after retries", "மீண்டும் முயன்ற பின் தவிர்க்கப்பட்டவை")}
              </>
            )}
          </p>
          <p>
            {text("Last confirmed save", "கடைசியாகச் சேமிப்பு உறுதியான நேரம்")}{" "}
            {collection.lastSuccess ? (
              <time dateTime={collection.lastSuccess}>
                {new Date(collection.lastSuccess).toLocaleString()}
              </time>
            ) : (
              text("unavailable", "கிடைக்கவில்லை")
            )}
          </p>
          {collection.enabled && (
            <p>
              {text("Next eligible check", "அடுத்த சோதனைக்கான நேரம்")}{" "}
              <time dateTime={collection.nextAt}>{new Date(collection.nextAt).toLocaleString()}</time>
            </p>
          )}
          {collection.lastError && <p>{tr(collection.lastError)}</p>}
          {!!collection.failures && (
            <p>
              {text("Consecutive failed attempts", "தொடர்ந்து தோல்வியடைந்த முயற்சிகள்")}: {collection.failures}
            </p>
          )}
          {collection.lastAttemptAt && (
            <p>
              {text("Last worker attempt", "கடைசி செயலாக்க முயற்சி")}{" "}
              <time dateTime={collection.lastAttemptAt}>
                {new Date(collection.lastAttemptAt).toLocaleString()}
              </time>
            </p>
          )}
          {collection.lastCatalogueAt && (
            <p>
              {text("Last successful catalogue search", "கடைசியாக வெற்றிபெற்ற படப் பட்டியல் தேடல்")}{" "}
              <time dateTime={collection.lastCatalogueAt}>
                {new Date(collection.lastCatalogueAt).toLocaleString()}
              </time>
            </p>
          )}
          <section className="space-y-2 border-t border-border pt-3">
            <h3 className="font-semibold">{text("Historical collection", "வரலாற்றுத் தரவு சேகரிப்பு")}</h3>
            <p>
              {collection.historyCompleted
                ? text("Initial historical search completed", "ஆரம்ப வரலாற்றுத் தரவுத் தேடல் நிறைவடைந்தது")
                : text(
                    "Historical search pending or in progress",
                    "வரலாற்றுத் தரவுத் தேடல் நிலுவையில் உள்ளது அல்லது நடைபெறுகிறது",
                  )}
            </p>

            <progress
              className="w-full"
              max={13}
              value={Math.min(13, collection.historicalWindows ?? 0)}
              aria-label={text(
                "Historical discovery windows completed",
                "நிறைவடைந்த வரலாற்றுத் தேடல் காலப்பகுதிகள்",
              )}
            />

            <p>
              {Math.min(13, collection.historicalWindows ?? 0)}{" "}
              {text("of 13 historical windows completed", "/ 13 வரலாற்றுக் காலப்பகுதிகள் முடிந்தன")}
            </p>

            {collection.historyStart && (
              <p>
                {text("Target history begins:", "வரலாற்றுத் தேடல் தொடக்கம்:")}{" "}
                {new Date(collection.historyStart).toLocaleDateString()}
              </p>
            )}
          </section>

          {collection.quality && (
            <section className="space-y-2 border-t border-border pt-3">
              <h3 className="font-semibold">{text("Scientific data readiness", "அறிவியல் தரவின் தயார்நிலை")}</h3>

              <p>
                {text("Stored satellite scenes", "சேமிக்கப்பட்ட செயற்கைக்கோள் பதிவுகள்")}:{" "}
                {collection.quality.storedScenes}
              </p>
              <p>
                {text("Comparable vegetation dates", "ஒப்பிடத்தக்க தாவரப் பதிவுத் தேதிகள்")}:{" "}
                {collection.quality.usableNDVIDates}
              </p>
              <p>
                {text("Comparable moisture dates", "ஒப்பிடத்தக்க ஈரப்பதப் பதிவுத் தேதிகள்")}:{" "}
                {collection.quality.usableNDMIDates}
              </p>
              <p>
                {text("Vegetation history:", "தாவரப் பதிவுகளின் வரலாறு:")} {collection.quality.historySpanDays}{" "}
                days
              </p>

              <progress
                className="w-full"
                max={12}
                value={Math.min(12, collection.quality.usableNDVIDates)}
                aria-label={text("Minimum vegetation observation count", "குறைந்தபட்ச தாவரப் பதிவுகளின் எண்ணிக்கை")}
              />

              <p>
                {collection.quality.forecastHistoryReady
                  ? "Minimum historical requirements met. Forecast freshness and validation checks still apply."
                  : "Forecast requires at least 12 comparable vegetation dates spanning 60 days."}
              </p>

              {collection.quality.latestUsableDate && (
                <p>
                  {text("Latest usable observation:", "பயன்படுத்தக்கூடிய சமீபத்திய பதிவு:")}{" "}
                  {collection.quality.latestUsableDate}
                </p>
              )}

              {collection.quality.countLimited && (
                <p>
                  {text(
                    "Readiness calculation covers the latest 1000 stored scenes.",
                    "தயார்நிலைக் கணக்கில் சமீபத்திய 1000 சேமித்த படங்கள் சேர்க்கப்பட்டுள்ளன.",
                  )}
                </p>
              )}
            </section>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          data-writes=""
          type="button"
          className={actionClass}
          disabled={saving || request.loading || !!request.error}
          onClick={() => void configure(!collection?.enabled)}
        >
          {collection?.enabled
            ? text("Pause collection", "சேகரிப்பை இடைநிறுத்தவும்")
            : collection
              ? text("Resume collection", "சேகரிப்பைத் தொடரவும்")
              : text("Enable collection for this farm", "இந்த வயலுக்கான சேகரிப்பை இயக்கவும்")}
        </button>
        <button
          type="button"
          className="underline"
          disabled={saving}
          onClick={() => {
            setUpdated(null);
            setError("");
            request.reload();
          }}
        >
          {text("Refresh status", "நிலவரத்தைப் புதுப்பிக்கவும்")}
        </button>
      </div>
    </Panel>
  );
}
