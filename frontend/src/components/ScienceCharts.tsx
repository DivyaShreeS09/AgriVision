"use client";

import { useLanguage } from "@/components/providers/Language";
import { useDay } from "@/components/FieldFindings";
import DataTableRegion from "@/components/ui/DataTableRegion";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ScatterChart,
  Scatter,
} from "recharts";

type Row = Record<string, unknown>;
export type StageSeries = {
  season_id: string;
  name: string;
  crop: string;
  variety: string | null;
  processing: string;
  points: {
    observation_id: string;
    acquired_at: string;
    age_days: number;
    ndvi: number;
    stage: string | null;
    valid_coverage: number;
  }[];
};
export function StageAlignedChart({ series }: { series: StageSeries[] }) {
  const { text } = useLanguage();
  const day = useDay();
  const colors = ["var(--data-1)", "var(--data-2)", "var(--data-3)", "var(--data-4)"];
  const notice = text(
    "Intercropped plots share a mixed-canopy signal. The same satellite value aligned to different planting dates is not a separate observation of each crop.",
    "ஊடுபயிர் பகுதிகளில் கலந்த தாவரப் பசுமைச் சமிக்ஞை கிடைக்கும். வெவ்வேறு விதைப்புத் தேதிகளுடன் ஒத்திசைத்த அதே செயற்கைக்கோள் மதிப்பு ஒவ்வொரு பயிரின் தனி கவனிப்பு அல்ல.",
  );
  return (
    <section>
      <p>{notice}</p>
      <h4>
        {text("Observed greenness by days after planting", "விதைப்பிற்குப் பிந்தைய நாட்களின்படி கவனித்த பசுமை")}
      </h4>
      <p>
        {text(
          "Dots are actual saved observations. No missing days are filled. A crop stage is estimated only from confirmed stage lengths; different varieties and environments are not controlled experiments.",
          "புள்ளிகள் உண்மையில் சேமித்த கவனிப்புகள். தரவில்லாத நாட்கள் நிரப்பப்படாது. உறுதிப்படுத்திய கால அளவுகளிலிருந்து மட்டுமே பயிர் நிலை கணிக்கப்படும்; வெவ்வேறு ரகங்களும் சூழல்களும் கட்டுப்படுத்திய ஆய்வுகள் அல்ல.",
        )}
      </p>
      <div
        className="h-72"
        role="img"
        aria-label={text(
          "Saved NDVI observations aligned to planting date; exact data in table below",
          "விதைப்புத் தேதியுடன் ஒத்திசைத்த சேமித்த NDVI கவனிப்புகள்; கீழே அட்டவணையில் துல்லியத் தரவு",
        )}
      >
        <ResponsiveContainer width="100%" height={288}>
          <ScatterChart>
            <CartesianGrid strokeDasharray="2 4" vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              type="number"
              dataKey="age_days"
              name={text("Days after planting", "விதைப்பிற்குப் பிந்தைய நாட்கள்")}
            />
            <YAxis type="number" dataKey="ndvi" domain={[-1, 1]} name="NDVI" />
            <Tooltip cursor={{ strokeDasharray: "3 3" }} />
            <Legend />
            {series.map((s, i) => (
              <Scatter
                key={s.season_id + s.crop + s.variety + s.processing + i}
                name={s.name + " · " + s.crop + " · " + s.processing}
                data={s.points}
                fill={colors[i % colors.length]}
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <DataTableRegion
        label={text("Planting-aligned source observations", "விதைப்புடன் ஒத்திசைத்த அசல் கவனிப்புகள்")}
      >
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              {[
                text("Season", "பருவம்"),
                text("Crop and processing", "பயிரும் செயலாக்கமும்"),
                text("Observed", "கவனித்த தேதி"),
                text("Days after planting", "விதைப்பிற்குப் பிந்தைய நாட்கள்"),
                "NDVI",
                text("Stage", "நிலை"),
              ].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {series.flatMap((s, i) =>
              s.points.map((p) => (
                <tr key={i + ":" + s.season_id + s.crop + p.observation_id}>
                  <td>{s.name}</td>
                  <td>
                    {s.crop} · {s.variety || text("Variety not recorded", "ரகம் பதிவாகவில்லை")} · {s.processing}
                  </td>
                  <td>
                    <time dateTime={p.acquired_at}>{day(p.acquired_at)}</time>
                  </td>
                  <td>{p.age_days}</td>
                  <td>{p.ndvi.toFixed(3)}</td>
                  <td>{p.stage || text("Not determined", "தீர்மானிக்கப்படவில்லை")}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </DataTableRegion>
    </section>
  );
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function at(value: unknown, index: number): number | null {
  return Array.isArray(value) ? finite(value[index]) : null;
}

function ChartTable({
  title,
  headings,
  rows,
}: {
  title: string;
  headings: string[];
  rows: [string, ...(number | null)[]][];
}) {
  const { t, text } = useLanguage();
  return (
    <details className="mt-2 rounded-xl border border-border p-3">
      <summary className="min-h-11 cursor-pointer">
        {text("View chart data", "வரைபடத் தரவைப் பார்க்கவும்")}
      </summary>
      <DataTableRegion label={title}>
        <table className="w-full text-left text-sm">
          <caption className="text-left font-semibold">{title}</caption>
          <thead>
            <tr>
              {headings.map((heading) => (
                <th key={heading} scope="col" className="p-2">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([date, ...values], index) => (
              <tr key={index} className="border-t border-border">
                <th scope="row" className="whitespace-nowrap p-2">
                  {date}
                </th>
                {values.map((value, column) => (
                  <td key={column} className="p-2">
                    {value ?? t("sciNotReported")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableRegion>
    </details>
  );
}

export default function ScienceCharts({ daily, periods }: { daily: Row; periods: Row[] }) {
  const { t, language } = useLanguage();
  const day = useDay();
  const month = (value: unknown) =>
    new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(String(value) + "-01T00:00:00Z"));
  const weather = Array.isArray(daily.time)
    ? daily.time.map((date, i) => ({
        date: String(date),
        minimum: at(daily.temperature_2m_min, i),
        maximum: at(daily.temperature_2m_max, i),
        rainfall: at(daily.precipitation_sum, i),
        et0: at(daily.et0_fao_evapotranspiration, i),
      }))
    : [];

  const vegetation = periods.map((row) => ({
    month: String(row.month),
    ndvi: finite(row.ndvi),
    ndmi: finite(row.ndmi),
  }));

  const temperatureAvailable = weather.some((row) => row.minimum !== null || row.maximum !== null);

  const waterAvailable = weather.some((row) => row.rainfall !== null || row.et0 !== null);

  const vegetationAvailable = vegetation.some((row) => row.ndvi !== null || row.ndmi !== null);

  return (
    <div className="space-y-6">
      {temperatureAvailable && (
        <section>
          <h3 className="font-semibold">{t("sciTemperatureTrends")}</h3>
          <div className="w-full min-w-0" style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={weather}>
                <CartesianGrid strokeDasharray="2 4" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="date" minTickGap={35} tickFormatter={(value) => day(value)} />
                <YAxis unit=" °C" />
                <Tooltip labelFormatter={(value) => day(value)} />
                <Legend />
                <Line
                  type="linear"
                  dataKey="minimum"
                  name={t("sciMinimumTemperature")}
                  stroke="var(--data-3)"
                  connectNulls={false}
                  dot={false}
                />
                <Line
                  type="linear"
                  dataKey="maximum"
                  name={t("sciMaximumTemperature")}
                  stroke="var(--data-2)"
                  connectNulls={false}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ChartTable
            title={t("sciTemperatureTrends")}
            headings={[
              t("sciDate"),
              t("sciMinimumTemperature") + " (°C)",
              t("sciMaximumTemperature") + " (°C)",
            ]}
            rows={weather.map((row) => [day(row.date), row.minimum, row.maximum])}
          />
        </section>
      )}

      {waterAvailable && (
        <section>
          <h3 className="font-semibold">{t("sciRainET")}</h3>
          <div className="w-full min-w-0" style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={weather}>
                <CartesianGrid strokeDasharray="2 4" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="date" minTickGap={35} tickFormatter={(value) => day(value)} />
                <YAxis unit=" mm" />
                <Tooltip labelFormatter={(value) => day(value)} />
                <Legend />
                <Bar dataKey="rainfall" name={t("sciRainfall")} fill="var(--data-3)" />
                <Bar dataKey="et0" name={t("sciReferenceET")} fill="var(--data-2)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-sm">{t("sciAtmosphericEstimate")}</p>
          <ChartTable
            title={t("sciRainET")}
            headings={[t("sciDate"), t("sciRainfall") + " (mm)", t("sciReferenceET") + " (mm)"]}
            rows={weather.map((row) => [day(row.date), row.rainfall, row.et0])}
          />
        </section>
      )}

      {vegetationAvailable && (
        <section>
          <h3 className="font-semibold">{t("sciVegetationTrends")}</h3>
          <div className="w-full min-w-0" style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={vegetation}>
                <CartesianGrid strokeDasharray="2 4" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="month" minTickGap={30} tickFormatter={month} />
                <YAxis domain={[-1, 1]} />
                <Tooltip labelFormatter={month} />
                <Legend />
                <Line type="linear" dataKey="ndvi" name="NDVI" stroke="var(--data-1)" connectNulls={false} />
                <Line type="linear" dataKey="ndmi" name="NDMI" stroke="var(--data-3)" connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-sm">{t("sciMonthlyNotice")}</p>
          <ChartTable
            title={t("sciVegetationTrends")}
            headings={[t("sciMonth"), "NDVI", "NDMI"]}
            rows={vegetation.map((row) => [month(row.month), row.ndvi, row.ndmi])}
          />
        </section>
      )}
    </div>
  );
}
