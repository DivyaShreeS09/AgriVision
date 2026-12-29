"use client";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { useLanguage } from "./providers/Language";
import { actionClass, quietActionClass, fieldClass } from "./ui/Workspace";
type Device = { _id: string; name: string; quantity: string; unit: string; active: boolean; count: number };
type SensorView = {
  devices: Device[];
  evidence: {
    readings: {
      _id: string;
      quantity: string;
      value: number;
      unit: string;
      observedAt: string;
      receivedAt: string;
    }[];
  };
};
export default function FieldSensors({ farmId }: { farmId: string }) {
  const { text, language } = useLanguage(),
    time = (at: string) =>
      new Date(at).toLocaleString(language === "ta" ? "ta-IN" : "en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [secret, setSecret] = useState<{ id: string; key: string } | null>(null),
    [busy, setBusy] = useState(false);
  const data = useApi<SensorView>(open ? `/sensors/${farmId}` : null);
  const [cursor, setCursor] = useState("");
  const history = useApi<{ readings: SensorView["evidence"]["readings"]; nextCursor: string | null }>(
    open ? `/sensors/${farmId}/history` + (cursor ? "?before=" + cursor : "") : null,
  );
  const labels = [
    ["soil_moisture", "Soil moisture (m3/m3)", "மண் ஈரப்பதம் (m3/m3)"],
    ["rainfall", "Rainfall accumulation (mm)", "மழை அளவு (mm)"],
    ["temperature", "Temperature (degC)", "வெப்பநிலை (degC)"],
    ["humidity", "Humidity (%)", "ஈரப்பதம் (%)"],
    ["water_level", "Water level (m, declared datum)", "நீர் மட்டம் (m, குறிப்பு நிலை தேவை)"],
    ["irrigation_flow", "Irrigation flow (L/min)", "நீர்ப்பாசன ஓட்டம் (L/min)"],
  ];
  return (
    <details className="vision-panel p-5" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">
        {text("Private field sensor connections", "தனிப்பட்ட வயல் உணர்வி இணைப்புகள்")}
      </summary>
      <p>
        {text(
          "Authenticated device readings are not independently verified. Record the calibration, depth and reference. No hardware connection is claimed until an actual device sends measurements.",
          "சாதன அடையாளம் சரிபார்க்கப்பட்ட அளவீடுகளின் துல்லியம் தனியாக உறுதிப்படுத்தப்படவில்லை. அளவுத்திருத்தம், ஆழம், குறிப்பு விவரங்களைப் பதிவு செய்யவும். உண்மையான சாதனம் தரவை அனுப்பும் வரை வன்பொருள் இணைப்பு உறுதி செய்யப்படாது.",
        )}
      </p>
      {(error || data.error) && <p role="alert">{error || data.error}</p>}
      {secret && (
        <div className="my-4 break-all">
          <p>
            {text(
              "Copy this key securely now. It is shown only once; keep it out of Git, shared documents and logs.",
              "இந்த விசையை இப்போது பாதுகாப்பாக நகலெடுக்கவும். ஒருமுறை மட்டுமே காட்டப்படும்; Git, பகிரப்பட்ட ஆவணங்கள், பதிவுகளில் சேர்க்க வேண்டாம்.",
            )}
          </p>
          <p>
            {text("Device ID", "சாதன அடையாளம்")}: {secret.id}
          </p>
          <label>
            {text("Private device key", "தனிப்பட்ட சாதன விசை")}
            <input type="password" readOnly value={secret.key} className={fieldClass} />
          </label>
          <button
            type="button"
            className={actionClass}
            onClick={() =>
              void navigator.clipboard
                .writeText(secret.key)
                .catch(() =>
                  setError(
                    text(
                      "Clipboard unavailable; select and copy the key securely.",
                      "நகலெடுக்கும் வசதி கிடைக்கவில்லை; விசையைப் பாதுகாப்பாக நகலெடுக்கவும்.",
                    ),
                  ),
                )
            }
          >
            {text("Copy private key", "தனிப்பட்ட விசையை நகலெடுக்கவும்")}
          </button>
          <button type="button" className={actionClass} onClick={() => setSecret(null)}>
            {text("Hide key", "விசையை மறைக்கவும்")}
          </button>
        </div>
      )}
      <form
        data-writes=""
        className="mt-4 grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget,
            values = new FormData(form);
          setError("");
          setBusy(true);
          try {
            const response = await backendApi.post(`/sensors/${farmId}/devices`, {
              name: values.get("name"),
              quantity: values.get("quantity"),
              calibration: {
                method: values.get("method"),
                reference: values.get("reference"),
                calibratedAt: values.get("date"),
                ...(values.get("depth") ? { depthCm: Number(values.get("depth")) } : {}),
              },
            });
            setSecret({ id: response.data.data.device._id, key: response.data.data.key });
            data.reload();
            form.reset();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          {text("Device name", "சாதனப் பெயர்")}
          <input name="name" required maxLength={100} className={fieldClass} />
        </label>
        <label>
          {text("Measured quantity", "அளவிடும் அளவு")}
          <select
            aria-label={text("Measured quantity", "அளவிடும் அளவு")}
            name="quantity"
            className={fieldClass}
          >
            {labels.map(([id, en, ta]) => (
              <option value={id} key={id}>
                {text(en, ta)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text("Calibration method", "அளவுத்திருத்த முறை")}
          <input name="method" required maxLength={300} className={fieldClass} />
        </label>
        <label>
          {text("Calibration reference or instrument", "அளவுத்திருத்தக் குறிப்பு அல்லது கருவி")}
          <input name="reference" required maxLength={200} className={fieldClass} />
        </label>
        <label>
          {text("Calibration date", "அளவுத்திருத்த தேதி")}
          <input name="date" type="date" required className={fieldClass} />
        </label>
        <label>
          {text("Installation depth (cm, when relevant)", "பொருத்திய ஆழம் (cm, தேவைப்பட்டால்)")}
          <input name="depth" type="number" min={0} max={200} step="any" className={fieldClass} />
        </label>
        <button disabled={busy} className={actionClass}>
          {text("Register a sensor", "உணர்வியைப் பதிவு செய்யவும்")}
        </button>
      </form>
      <details className="mt-4">
        <summary>{text("For the person who installs the device", "கருவியை நிறுவுபவருக்கு")}</summary>
        {text(
          "Protocol: POST /api/sensors/measurements with X-Device-Key. Send deviceId and readings containing a unique sampleId, observedAt (ISO8601) and value. Rainfall also needs periodMinutes. Retry with identical IDs and values.",
          "நெறிமுறை: X-Device-Key உடன் POST /api/sensors/measurements. deviceId மற்றும் தனித்த sampleId, observedAt (ISO8601), value கொண்ட readings அனுப்பவும். மழைக்கு periodMinutes தேவை. மீண்டும் அனுப்பும்போது அதே அடையாளங்களையும் மதிப்புகளையும் பயன்படுத்தவும்.",
        )}
      </details>
      <ul>
        {data.data?.devices.map((device) => (
          <li key={device._id} className="my-4">
            <strong>{device.name}</strong> · {device.unit} ·{" "}
            {device.active ? text("Active", "செயலில்") : text("Revoked", "நிறுத்தப்பட்டது")}
            {(["rotate", "revoke"] as const).map((operation) => (
              <button
                data-writes=""
                type="button"
                disabled={busy}
                className={quietActionClass}
                key={operation}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    const response = await backendApi.post(
                      `/sensors/${farmId}/devices/${device._id}/${operation}`,
                      {},
                    );
                    if (response.data.data.key) setSecret({ id: device._id, key: response.data.data.key });
                    else setSecret(null);
                    data.reload();
                  } catch (e) {
                    setError(errorMessage(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {operation === "rotate"
                  ? text("Rotate key", "விசையை மாற்றவும்")
                  : text("Revoke device", "சாதனத்தை நிறுத்தவும்")}
              </button>
            ))}
          </li>
        ))}
      </ul>
      <h4>
        {text(
          "Received history, including offline observations",
          "இணையமின்றிப் பதிவான கவனிப்புகள் உட்பட பெற்ற வரலாறு",
        )}
      </h4>
      {history.error && <p role="alert">{history.error}</p>}
      <ul>
        {history.data?.readings.map((row) => (
          <li key={row._id}>
            {row.quantity}: {row.value} {row.unit} · {text("Observed", "கவனித்த நேரம்")}: {time(row.observedAt)}{" "}
            · {text("Received", "பெற்ற நேரம்")}: {time(row.receivedAt)}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {cursor && (
          <button className={actionClass} type="button" onClick={() => setCursor("")}>
            {text("Latest observations", "சமீபத்திய கவனிப்புகள்")}
          </button>
        )}
        {history.data?.nextCursor && (
          <button className={actionClass} type="button" onClick={() => setCursor(history.data!.nextCursor!)}>
            {text("Older received observations", "முன்பு பெற்ற கவனிப்புகள்")}
          </button>
        )}
      </div>
    </details>
  );
}
