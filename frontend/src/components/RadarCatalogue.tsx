"use client";
import { useState } from "react";
import { backendApi, errorMessage } from "@/services/api";
import { useLanguage } from "./providers/Language";
import { actionClass, fieldClass } from "./ui/Workspace";
import DataTableRegion from "./ui/DataTableRegion";
import dynamic from "next/dynamic";
import type { Farm } from "@/services/types";
const RadarMap = dynamic(() => import("./maps/FarmMap"), { ssr: false });
type Product = {
  key: string;
  item_id: string;
  acquired_at: string;
  processed_at: string;
  source: string;
  source_url: string;
  license: string;
  controlled_fixture: boolean;
  geometry_matches: boolean;
  farm_snapshot: Farm;
  valid_coverage: number;
  valid_pixels: number;
  field_pixels: number;
  pixel_spacing_m: number[];
  metrics: Record<string, { mean: number; median: number; min: number; max: number; unit: string }>;
  spatial: { bounds: number[]; available_layers: string[]; display_ranges_db: Record<string, number[]> };
  orbit_state: string | null;
  relative_orbit: number | null;
  method: string;
  speckle_standard_error_db?: number;
  noise_floor_db?: Record<string, number>;
  incidence_angle_deg?: number;
  terrain_correction?: { dem: string; geoid: string; median_range_shift_m: number; field_relief_m: number };
};
type Radar = {
  retrieved_at: string;
  truncated: boolean;
  observations: {
    item_id: string;
    acquired_at: string;
    orbit_state: string;
    relative_orbit: number;
    polarizations: string[];
    pixel_spacing_m: number;
    catalog_url: string;
  }[];
};
const isoDaysAgo = (days: number) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
const LIMIT = 8;
export default function RadarCatalogue({ farmId }: { farmId: string }) {
  const { text, language } = useLanguage(),
    [data, setData] = useState<Radar | null>(null),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [products, setProducts] = useState<Product[] | null>(null),
    [selected, setSelected] = useState(""),
    [layer, setLayer] = useState("VV_DB"),
    [imageError, setImageError] = useState(false);
  const [range] = useState(() => ({ start: isoDaysAgo(24), end: isoDaysAgo(0) }));
  const date = (v: string) =>
    new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(v));
  const layerName = (name: string) =>
    name === "VV_VH_DB" ? text("VV to VH ratio (dB)", "VV/VH விகிதம் (dB)") : name.slice(0, 2) + " (dB)";
  async function loadProducts() {
    try {
      const response = await backendApi.get<{ data: Product[] }>(`/intelligence/${farmId}/radar/products`);
      setProducts(response.data.data);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  async function run(name: string, work: () => Promise<void>) {
    setBusy(name);
    setError("");
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "Radar" ? cause.message : errorMessage(cause));
    } finally {
      setBusy("");
    }
  }
  const search = (form: FormData) =>
    run("search", async () => {
      const response = await backendApi.post(`/intelligence/${farmId}/radar/search`, {
        start_date: form.get("start"),
        end_date: form.get("end"),
      });
      if (response.data.data.status !== "available")
        throw Object.assign(
          new Error(
            text(
              "The radar catalogue could not be reached. Try again later.",
              "ரேடார் பட்டியலை அணுக முடியவில்லை. பின்னர் முயற்சிக்கவும்.",
            ),
          ),
          { name: "Radar" },
        );
      setData(response.data.data);
    });
  const process = (item: string) =>
    run(item, async () => {
      const response = await backendApi.post<{ data: Product }>(`/intelligence/${farmId}/radar/process`, {
        item_id: item,
      });
      await loadProducts();
      setSelected(response.data.data.key);
      setImageError(false);
    });
  const newest = [...(products || [])].sort((a, b) => b.acquired_at.localeCompare(a.acquired_at));
  const product = newest.find((row) => row.key === selected) || newest[0];
  // Different orbits view the field at different angles, so only one track and method is compared.
  const track =
    product && product.geometry_matches
      ? newest.filter(
          (row) =>
            row.geometry_matches &&
            row.method === product.method &&
            row.relative_orbit === product.relative_orbit &&
            row.orbit_state === product.orbit_state,
        )
      : [];
  return (
    <details
      className="vision-panel p-5"
      onToggle={(event) => {
        if (event.currentTarget.open && products === null) void loadProducts();
      }}
    >
      <summary className="cursor-pointer font-semibold">
        {text("Radar view of the field (Sentinel-1)", "வயலின் ரேடார் பார்வை (Sentinel-1)")}
      </summary>
      <p className="mt-3">
        {text(
          "Radar sees through cloud. It measures how strongly the field reflects radio waves, which changes with crop structure, roughness and wetness together. It is not a greenness, disease, flood or soil moisture reading.",
          "ரேடார் மேகத்தின் ஊடாகவும் பார்க்கும். வயல் ரேடியோ அலைகளை எவ்வளவு வலுவாகத் திருப்பி அனுப்புகிறது என்பதை அளக்கிறது; பயிர் அமைப்பு, மேற்பரப்பு, ஈரம் ஆகிய அனைத்தும் இதை மாற்றும். இது பசுமை, நோய், வெள்ளம் அல்லது மண் ஈரப்பத அளவீடு அல்ல.",
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      <form
        className="mt-3 grid items-end gap-3 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          void search(new FormData(event.currentTarget));
        }}
      >
        <label>
          {text("From (UTC)", "தொடக்கம் (UTC)")}
          <input name="start" type="date" defaultValue={range.start} required className={fieldClass} />
        </label>
        <label>
          {text("To (at most 31 days)", "முடிவு (அதிகபட்சம் 31 நாட்கள்)")}
          <input name="end" type="date" defaultValue={range.end} required className={fieldClass} />
        </label>
        <button disabled={!!busy} className={actionClass}>
          {text("Find radar passes", "ரேடார் பதிவுகளைத் தேடவும்")}
        </button>
      </form>
      {data && (
        <>
          {data.truncated && (
            <p>
              {text(
                "Only part of the list is shown. Choose a shorter period.",
                "பட்டியலின் ஒரு பகுதி மட்டுமே காட்டப்படுகிறது. குறுகிய காலத்தைத் தேர்ந்தெடுக்கவும்.",
              )}
            </p>
          )}
          {!data.observations.length && (
            <p>
              {text(
                "No radar pass covers this field in that period.",
                "அந்தக் காலத்தில் இந்த வயலுக்கு ரேடார் பதிவு இல்லை.",
              )}
            </p>
          )}
          <ul className="vision-radar-passes">
            {data.observations.map((row) => {
              const done = products?.some((p) => p.item_id === row.item_id && p.geometry_matches);
              return (
                <li key={row.item_id}>
                  <span>
                    <a href={row.catalog_url} target="_blank" rel="noopener noreferrer" className="underline">
                      {date(row.acquired_at)}
                    </a>
                    <small>
                      {row.polarizations.join(" + ")} · {text("orbit", "சுற்றுப்பாதை")} {row.relative_orbit}
                    </small>
                  </span>
                  <button
                    data-writes=""
                    type="button"
                    className={actionClass}
                    disabled={!!busy || done || (products?.length ?? 0) >= LIMIT}
                    onClick={() => void process(row.item_id)}
                  >
                    {done
                      ? text("Saved", "சேமிக்கப்பட்டது")
                      : busy === row.item_id
                        ? text("Processing, about 15 seconds", "செயலாக்குகிறது, சுமார் 15 விநாடிகள்")
                        : text("Measure this field", "இந்த வயலை அளவிடவும்")}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {(products?.length ?? 0) >= LIMIT && (
        <p>
          {text(
            "This field has its limit of eight saved radar measurements. None are deleted.",
            "இந்த வயலுக்கான எட்டு ரேடார் அளவீடுகளின் வரம்பு நிறைந்துள்ளது. எதுவும் நீக்கப்படாது.",
          )}
        </p>
      )}
      {products?.length === 0 && (
        <p className="mt-3">
          {text(
            "No radar measurement is saved for this field yet.",
            "இந்த வயலுக்கு ரேடார் அளவீடு இன்னும் சேமிக்கப்படவில்லை.",
          )}
        </p>
      )}
      {product && (
        <section className="mt-5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              {text("Saved measurement", "சேமித்த அளவீடு")}
              <select
                className={fieldClass}
                value={product.key}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setImageError(false);
                }}
              >
                {newest.map((row) => (
                  <option key={row.key} value={row.key}>
                    {date(row.acquired_at)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {text("Show", "காட்டவும்")}
              <select
                className={fieldClass}
                value={layer}
                onChange={(event) => {
                  setLayer(event.target.value);
                  setImageError(false);
                }}
              >
                {product.spatial.available_layers.map((name) => (
                  <option key={name} value={name}>
                    {layerName(name)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {product.controlled_fixture && (
            <p role="status">
              {text(
                "Controlled processing fixture: not a genuine farm observation.",
                "கட்டுப்படுத்திய செயலாக்கச் சோதனை: உண்மையான வயல் கவனிப்பு அல்ல.",
              )}
            </p>
          )}
          {!product.geometry_matches && (
            <p>
              {text(
                "Measured with an earlier boundary of this field.",
                "இந்த வயலின் முந்தைய எல்லையைக் கொண்டு அளவிடப்பட்டது.",
              )}
            </p>
          )}
          <RadarMap
            farms={[product.farm_snapshot]}
            readOnly
            height={340}
            fit={1}
            overlay={{
              url: `/api/intelligence/${farmId}/radar/products/${product.key}/${layer}`,
              bounds: [
                [product.spatial.bounds[1], product.spatial.bounds[0]],
                [product.spatial.bounds[3], product.spatial.bounds[2]],
              ],
              opacity: 1,
              label: text(
                "Radar reflection strength; missing pixels are transparent",
                "ரேடார் எதிரொலி வலிமை; தரவில்லாத புள்ளிகள் வெளிப்படையானவை",
              ),
              onError: () => setImageError(true),
            }}
          />
          {imageError && (
            <p role="alert">
              {text(
                "The private radar layer could not load. Retry after checking your session and service status.",
                "தனிப்பட்ட ரேடார் அடுக்கை ஏற்ற முடியவில்லை. உள்நுழைவு மற்றும் சேவை நிலையைச் சரிபார்த்து மீண்டும் முயலவும்.",
              )}
            </p>
          )}
          <div className="vision-radar-scale">
            <span>{product.spatial.display_ranges_db[layer][0]} dB</span>
            <i aria-hidden="true" />
            <span>{product.spatial.display_ranges_db[layer][1]} dB</span>
          </div>
          {track.length > 1 && (
            <DataTableRegion
              label={text("Radar measurements from the same orbit", "ஒரே சுற்றுப்பாதையின் ரேடார் அளவீடுகள்")}
            >
              <table className="w-full text-left text-sm">
                <caption className="py-2 text-left">
                  {text(
                    "Field averages from the same orbit. Compare these only with each other.",
                    "ஒரே சுற்றுப்பாதையின் வயல் சராசரிகள். இவற்றை ஒன்றோடொன்று மட்டும் ஒப்பிடவும்.",
                  )}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{text("Date", "தேதி")}</th>
                    <th scope="col">VV dB</th>
                    <th scope="col">VH dB</th>
                    <th scope="col">{text("Field covered", "அளவிட்ட பரப்பு")}</th>
                  </tr>
                </thead>
                <tbody>
                  {track.map((row) => (
                    <tr key={row.key}>
                      <th scope="row">{date(row.acquired_at)}</th>
                      <td>{row.metrics.VV_DB.mean.toFixed(1)}</td>
                      <td>{row.metrics.VH_DB.mean.toFixed(1)}</td>
                      <td>{Math.round(row.valid_coverage * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableRegion>
          )}
          <details>
            <summary className="min-h-11 cursor-pointer font-semibold">
              {text("Measurement details", "அளவீட்டு விவரங்கள்")}
            </summary>
            <dl className="vision-radar-details">
              <div>
                <dt>{text("Mean, median, lowest, highest", "சராசரி, இடைநிலை, குறைவு, அதிகம்")}</dt>
                <dd>
                  {(["mean", "median", "min", "max"] as const)
                    .map((name) => product.metrics[layer][name].toFixed(2))
                    .join(" / ")}{" "}
                  dB
                </dd>
              </div>
              <div>
                <dt>{text("Usable field pixels", "பயன்படும் வயல் புள்ளிகள்")}</dt>
                <dd>
                  {product.valid_pixels}/{product.field_pixels} · {product.pixel_spacing_m.join(" × ")} m
                </dd>
              </div>
              {product.speckle_standard_error_db !== undefined && (
                <div>
                  <dt>{text("Random error of the field average", "வயல் சராசரியின் சீரற்ற பிழை")}</dt>
                  <dd>± {product.speckle_standard_error_db.toFixed(2)} dB</dd>
                </div>
              )}
              {product.incidence_angle_deg !== undefined && (
                <div>
                  <dt>{text("Viewing angle", "பார்வைக் கோணம்")}</dt>
                  <dd>{product.incidence_angle_deg.toFixed(1)}°</dd>
                </div>
              )}
              {product.terrain_correction && (
                <div>
                  <dt>{text("Position correction for ground height", "நில உயரத்திற்கான இடத் திருத்தம்")}</dt>
                  <dd>
                    {product.terrain_correction.median_range_shift_m.toFixed(0)} m ·{" "}
                    {product.terrain_correction.dem}
                  </dd>
                </div>
              )}
              <div>
                <dt>{text("Pass and method", "பதிவும் முறையும்")}</dt>
                <dd className="break-all">
                  {product.item_id} · {product.method}
                </dd>
              </div>
              <div>
                <dt>{text("Source", "மூலம்")}</dt>
                <dd>
                  <a
                    className="underline"
                    href={product.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {product.source}
                  </a>{" "}
                  · {product.license}
                </dd>
              </div>
            </dl>
          </details>
        </section>
      )}
    </details>
  );
}
