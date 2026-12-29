"use client";

import { useId, useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { fieldClass } from "@/components/ui/Workspace";
import { useDay } from "@/components/FieldFindings";

export default function WeatherHourTable({
  hourly,
  units,
  calendar,
}: {
  hourly: Record<string, unknown>;
  units: Record<string, unknown>;
  calendar: string;
}) {
  const { t, text } = useLanguage();
  const friendly = useDay();
  const [selected, setSelected] = useState("");
  const daySelectId = useId();
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  const days = new Map<string, { time: string; index: number }[]>();
  times.forEach((time, index) => {
    if (typeof time !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(time)) return;
    const day = time.slice(0, 10);
    const slots = days.get(day) ?? [];
    slots.push({ time, index });
    days.set(day, slots);
  });
  const day = days.has(selected) ? selected : days.keys().next().value;
  const columns = [
    ["temperature_2m", t("sciTemperature"), "°C"],
    ["relative_humidity_2m", t("sciHumidity"), "%"],
    ["precipitation", t("sciRainfall"), "mm"],
    ["wind_speed_10m", t("sciWind"), "km/h"],
    [
      "soil_moisture_0_to_1cm",
      text("Modeled soil moisture (0–1 cm)", "மாதிரி மண் ஈரப்பதம் (0–1 செ.மீ.)"),
      "m³/m³",
    ],
    [
      "soil_moisture_0_to_7cm",
      text("Modeled soil moisture (0–7 cm)", "மாதிரி மண் ஈரப்பதம் (0–7 செ.மீ.)"),
      "m³/m³",
    ],
  ].filter(([key]) => Array.isArray(hourly[key]));
  if (!day || !columns.length) return null;

  return (
    <details className="rounded-xl border border-border p-4">
      <summary className="min-h-11 cursor-pointer font-semibold">
        {text("Inspect hourly weather estimates", "மணிநேர வானிலை மதிப்பீடுகளைப் பாருங்கள்")}
      </summary>
      <p className="mb-3 text-sm text-muted-foreground">
        {text(
          "Times use the provider calendar. Modeled values represent a grid area; soil moisture is a shallow layer estimate.",
          "நேரங்கள் தரவு வழங்குநரின் நாட்காட்டியில் உள்ளன. மாதிரி மதிப்புகள் ஒரு கட்டப் பகுதியைக் குறிக்கின்றன. மண் ஈரப்பதம் மேல் மண் அடுக்கின் மதிப்பீடு.",
        )}
      </p>
      <label htmlFor={daySelectId}>{text("Hourly weather date", "மணிநேர வானிலை தேதி")}</label>
      <select
        id={daySelectId}
        className={fieldClass}
        value={day}
        onChange={(event) => setSelected(event.target.value)}
      >
        {[...days.keys()].map((date) => (
          <option key={date} value={date}>
            {friendly(date)}
          </option>
        ))}
      </select>
      <div
        className="mt-3 overflow-x-auto"
        role="region"
        aria-label={text("Modeled hourly weather", "மாதிரி மணிநேர வானிலை")}
        tabIndex={0}
      >
        <table className="w-full text-left text-sm [&_th]:p-2 [&_td]:p-2 [&_tr]:border-b [&_tr]:border-border">
          <caption className="text-left font-semibold">
            {text("Modeled hourly weather", "மாதிரி மணிநேர வானிலை")} · {friendly(day)} · {calendar}
          </caption>
          <thead>
            <tr>
              <th scope="col">{text("Time", "நேரம்")}</th>
              {columns.map(([key, label, unit]) => (
                <th key={key} scope="col">
                  {label} ({typeof units[key] === "string" ? units[key] : unit})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.get(day)?.map(({ time, index }) => (
              <tr key={index}>
                <th scope="row">{time.slice(11)}</th>
                {columns.map(([key]) => {
                  const value = (hourly[key] as unknown[])[index];
                  return (
                    <td key={key}>
                      {typeof value === "number" && Number.isFinite(value) ? value : t("sciNotReported")}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
