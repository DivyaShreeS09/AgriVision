"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useRef } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { backendApi, errorMessage } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { usePrefetch, useSavedImages, type SavedImage } from "@/hooks/useSavedImages";
import { useLanguage } from "@/components/providers/Language";
import { Panel, Message, actionClass, quietActionClass, fieldClass } from "@/components/ui/Workspace";
import DataTableRegion from "@/components/ui/DataTableRegion";
import type { Farm } from "@/services/types";
import type { FarmOverlay } from "./FarmMap";

import FieldInsights from "./FieldInsights";
import SceneRecord from "./SceneRecord";
import CoverageNote from "./CoverageNote";
import { evidenceGrade } from "./zoneReading";
import { useDay } from "@/components/FieldFindings";
import {
  currentPreview,
  daysSince,
  hasImagery,
  percent,
  previewPath,
  usableLayers,
  type Preview,
} from "./satellitePreview";

const grade = (scene: Preview) =>
  evidenceGrade(scene.indices.NDVI?.valid_coverage, scene.indices.NDVI?.valid_pixels);
const sensorNames: Record<string, string> = { "sentinel-2": "Sentinel-2", landsat: "Landsat 8/9" };
const FarmMap = dynamic(() => import("./FarmMap"), { ssr: false });
const layerMeaning: Record<string, [string, string]> = {
  RGB: [
    "Natural colour, close to what you would see from the air.",
    "இயற்கை நிறம்; வானிலிருந்து பார்ப்பது போன்றது.",
  ],
  NDVI: [
    "NDVI shows how green the plants are. Darker green means denser leaves.",
    "NDVI செடிகளின் பசுமையைக் காட்டும். அடர் பச்சை என்றால் இலைகள் அடர்த்தி.",
  ],
  NDMI: [
    "NDMI follows the water held in leaves. It does not measure soil moisture.",
    "NDMI இலைகளில் உள்ள நீரைக் காட்டும். மண் ஈரத்தை அளவிடாது.",
  ],
  NDWI: [
    "NDWI picks out standing water on the surface. Below zero usually means land or plants.",
    "NDWI தேங்கிய நீரைக் காட்டும். பூஜ்யத்துக்குக் கீழ் என்றால் பொதுவாக நிலம் அல்லது செடிகள்.",
  ],
  EVI: [
    "EVI also shows greenness and stays useful where leaves are very dense.",
    "EVI-யும் பசுமையைக் காட்டும்; இலைகள் மிக அடர்த்தியான இடத்திலும் பயன்படும்.",
  ],
  SAVI: [
    "SAVI shows greenness with less influence from bare soil, useful for young crops.",
    "SAVI வெற்று மண்ணின் தாக்கத்தைக் குறைத்துப் பசுமையைக் காட்டும்; இளம் பயிருக்குப் பயன்படும்.",
  ],
  NDBI: [
    "NDBI is higher over dry soil, roads and buildings than over green plants.",
    "NDBI பச்சைச் செடிகளைவிட உலர்ந்த மண், சாலை, கட்டடங்களில் அதிகம்.",
  ],
  QUALITY: [
    "This shows which parts of the field were clear enough to use.",
    "வயலின் எந்தப் பகுதிகள் பயன்படுத்தும் அளவுக்குத் தெளிவாக இருந்தன என்பதை இது காட்டும்.",
  ],
};

export default function SatelliteWorkspace({ farm }: { farm: Farm }) {
  const { text } = useLanguage();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [range, setRange] = useState("");
  return (
    <>
      <SatelliteMaps key={farm._id + range} farm={farm} range={range} />
      <details className="px-1">
        <summary className="font-medium">
          {text("Filter saved previews by acquisition date", "படம் பெறப்பட்ட தேதியால் சேமித்த படங்களை வடிகட்டவும்")}
        </summary>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const query = new URLSearchParams();
            if (start) query.set("start_date", start);
            if (end) query.set("end_date", end);
            setRange(query.toString());
          }}
        >
          <label>
            {text("Saved previews from (UTC)", "சேமித்த படங்கள் தொடக்கம் (UTC)")}
            <input
              type="date"
              className={fieldClass}
              value={start}
              max={end || undefined}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label>
            {text("Saved previews through (UTC)", "சேமித்த படங்கள் முடிவு (UTC)")}
            <input
              type="date"
              className={fieldClass}
              value={end}
              min={start || undefined}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
          <button className={actionClass}>
            {text("Apply saved date filter", "சேமித்த படங்களின் தேதி வடிகட்டியைப் பயன்படுத்து")}
          </button>
          {range && (
            <button
              type="button"
              className={quietActionClass}
              onClick={() => {
                setStart("");
                setEnd("");
                setRange("");
              }}
            >
              {text("Clear saved date filter", "தேதி வடிகட்டியை நீக்கு")}
            </button>
          )}
        </form>
      </details>
    </>
  );
}

function SatelliteMaps({ farm, range }: { farm: Farm; range: string }) {
  const { text, language } = useLanguage();
  const day = useDay();
  const path = previewPath(farm._id);
  const request = useApi<Preview[]>(range ? path + "?" + range : path);
  const [sensor, setSensor] = useState("");
  const [selection, setSelection] = useState("");
  const [layer, setLayer] = useState("RGB");
  const [opacity, setOpacity] = useState(0.85);
  const [fit, setFit] = useState(0);
  const [comparisonId, setComparisonId] = useState("");
  const [viewedAt, setViewedAt] = useState(() => Date.now());
  const [recovering, setRecovering] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [older, setOlder] = useState<Preview[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>();
  const [olderBusy, setOlderBusy] = useState(false);
  const [olderError, setOlderError] = useState("");
  const [fullScreen, setFullScreen] = useState(false);
  const [fullScreenError, setFullScreenError] = useState(false);
  const fullScreenArea = useRef<HTMLDivElement>(null);
  const fullScreenButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const sync = () => {
      const expanded = document.fullscreenElement === fullScreenArea.current;
      setFullScreen(expanded);
      if (!expanded && !document.fullscreenElement) fullScreenButton.current?.focus({ preventScroll: true });
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const images = useSavedImages(previewPath(farm._id));
  const cursor = olderCursor === undefined ? request.nextCursor : olderCursor;
  const previews = [...new Map([...(request.data ?? []), ...older].map((item) => [item.id, item])).values()];
  const scenes = previews
    .filter(currentPreview)
    .filter(hasImagery)
    .filter((scene) => !sensor || scene.sensor === sensor)
    .sort((a, b) => Date.parse(b.acquired_at) - Date.parse(a.acquired_at));

  const scene =
    scenes.find((item) => item.id === selection) ??
    // Open on the newest image that shows enough of the field, not on a newer one that is almost all cloud.
    scenes.find((item) => usableLayers(item).includes(layer) && grade(item) === "adequate") ??
    scenes.find((item) => usableLayers(item).includes(layer)) ??
    scenes[0];

  const availableLayers = scene ? usableLayers(scene) : [];
  const activeLayer = availableLayers.includes(layer) ? layer : (availableLayers[0] ?? "");

  const earlier =
    scene && activeLayer
      ? scenes.filter(
          (item) =>
            item.sensor === scene.sensor &&
            Date.parse(item.acquired_at) < Date.parse(scene.acquired_at) &&
            usableLayers(item).includes(activeLayer),
        )
      : [];
  const comparison = earlier.find((item) => item.id === comparisonId);
  // Two sensors are never compared with each other, so point to the one that has a history.
  const comparable =
    scene && !earlier.length
      ? scenes.find(
          (item) =>
            item.sensor !== scene.sensor && scenes.filter((other) => other.sensor === item.sensor).length > 1,
        )?.sensor
      : undefined;
  // Two dates are put into one sentence only when both images show enough of the field.
  const previous = comparison ?? earlier.find((item) => grade(item) === "adequate");
  const meaning = layerMeaning[activeLayer],
    now = scene?.indices[activeLayer]?.mean,
    before =
      scene && previous && grade(scene) === "adequate" && grade(previous) === "adequate"
        ? previous.indices[activeLayer]?.mean
        : undefined;

  async function loadEarlier() {
    if (!cursor || olderBusy) return;
    setOlderBusy(true);
    setOlderError("");
    try {
      const params = new URLSearchParams(range);
      params.set("cursor", cursor);
      const response = await backendApi.get<{ data: Preview[]; next_cursor: string | null }>(path, {
        params,
      });
      setOlder((items) => [...items, ...response.data.data]);
      setOlderCursor(response.data.next_cursor);
    } catch (error) {
      setOlderError(errorMessage(error));
    } finally {
      setOlderBusy(false);
    }
  }

  function refreshPreviews() {
    setOlder([]);
    setOlderCursor(undefined);
    setOlderError("");
    request.reload();
  }

  async function recoverImagery(signal?: AbortSignal) {
    setRecovering(true);
    setRecoveryMessage(
      text("Searching for usable satellite imagery…", "பயன்படக்கூடிய செயற்கைக்கோள் படங்கள் தேடப்படுகின்றன…"),
    );

    try {
      const end = new Date();
      const start = new Date(+end - 45 * 86400000);
      const payload = {
        start_date: start.toISOString().slice(0, 10),
        end_date: end.toISOString().slice(0, 10),
        max_cloud: 100,
      };

      const root = "/intelligence/" + farm._id + "/satellite/";

      // Tile cloud says little about one field, so every recent pass of both satellites is a candidate, newest first.
      const searches = await Promise.allSettled(
        (sensor ? [sensor] : ["sentinel-2", "landsat"]).map((name) =>
          backendApi.post(root + "search", { ...payload, sensor: name }, { signal }),
        ),
      );
      const failure = searches.find((result) => result.status === "rejected");
      if (failure && searches.every((result) => result.status === "rejected")) throw failure.reason;
      const rows = searches.flatMap((result) =>
        result.status === "fulfilled" ? (result.value.data.data?.observations ?? []) : [],
      );

      if (!rows.length) {
        setRecoveryMessage(
          text(
            "No matching recent satellite acquisitions were found.",
            "பொருந்தும் சமீபத்திய செயற்கைக்கோள் பதிவுகள் இல்லை.",
          ),
        );
        return;
      }

      const candidates = rows
        .filter((row) => typeof row.item_id === "string")
        .sort((a, b) => String(b.acquired_at).localeCompare(String(a.acquired_at)))
        .slice(0, 6);

      for (const candidate of candidates) {
        if (signal?.aborted) return;

        setRecoveryMessage(
          text("Processing the image of", "படம் செயலாக்கப்படுகிறது:") +
            " " +
            candidate.acquired_at?.slice(0, 10) +
            "…",
        );

        const response = await backendApi.post(
          root + "process",
          { ...payload, sensor: candidate.sensor, item_id: candidate.item_id },
          { signal, timeout: 90000 },
        );

        const data = response.data.data;
        const rgb = data?.coverage_detail?.rgb_valid_coverage ?? 0;
        const validIndex = Object.values(data?.indices ?? {}).some(
          (value) => Number((value as { valid_pixels?: number }).valid_pixels) > 0,
        );

        if (rgb > 0 || validIndex) {
          setSelection("");
          setLayer(rgb > 0 ? "RGB" : "NDVI");
          setViewedAt(Date.now());
          setRecoveryMessage(
            text(
              "A usable image was processed. Loading the map…",
              "பயன்படக்கூடிய படம் செயலாக்கப்பட்டது. வரைபடம் ஏற்றப்படுகிறது…",
            ),
          );
          refreshPreviews();
          return;
        }
      }

      setRecoveryMessage(
        text(
          "Clouds hid this field in every recent image checked.",
          "சரிபார்த்த சமீபத்திய படங்கள் அனைத்திலும் மேகம் வயலை மறைத்துள்ளது.",
        ),
      );
    } catch (error) {
      if (!signal?.aborted) setRecoveryMessage(errorMessage(error));
    } finally {
      if (!signal?.aborted) setRecovering(false);
    }
  }

  const sceneImage = scene && activeLayer ? images.get(scene, activeLayer) : undefined;
  const comparisonImage = comparison && activeLayer ? images.get(comparison, activeLayer) : undefined;
  usePrefetch(
    sceneImage?.status === "loaded"
      ? [scene, comparison].flatMap((item) =>
          item ? usableLayers(item).map((name) => images.get(item, name).url) : [],
        )
      : [],
  );
  function mapOverlay(item: Preview, image: SavedImage): FarmOverlay {
    const [west, south, east, north] = item.bounds;
    return {
      url: image.url,
      bounds: [
        [south, west],
        [north, east],
      ],
      opacity,
      label: activeLayer + " · " + acquisitionTime(item),
      onLoad: image.onLoad,
      onError: image.onError,
    };
  }
  const age = scene ? daysSince(scene.acquired_at, viewedAt) : null;
  function acquisitionTime(item: Preview) {
    const timestamp = Date.parse(item.acquired_at);
    return Number.isFinite(timestamp)
      ? new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "UTC",
        }).format(timestamp) + " UTC"
      : text("Acquisition time unavailable", "பதிவு நேரம் கிடைக்கவில்லை");
  }
  const smallField = scene?.quality_flags.includes("small_farm_relative_to_resolution");
  const [comparisonLayout, setComparisonLayout] = useState<"paired" | "large">("paired");
  async function toggleFullScreen() {
    setFullScreenError(false);
    const area = fullScreenArea.current;
    if (!area) return;
    try {
      if (document.fullscreenElement === area) await document.exitFullscreen();
      else await area.requestFullscreen();
    } catch {
      setFullScreenError(true);
    }
  }
  const requestControls = (
    <>
      {fullScreenError && (
        <p role="status">
          {text(
            "Full screen is unavailable in this browser. The map controls remain available here.",
            "இந்த உலாவியில் முழுத்திரை கிடைக்கவில்லை. வரைபடக் கட்டுப்பாடுகளை இங்கேயே பயன்படுத்தலாம்.",
          )}
        </p>
      )}
      <Message loading={request.loading} error={request.error} />
      {!range && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            data-writes=""
            type="button"
            className={scene ? quietActionClass : actionClass}
            disabled={recovering || request.loading || olderBusy}
            onClick={() => void recoverImagery()}
          >
            {recovering
              ? text("Processing satellite imagery...", "செயற்கைக்கோள் படங்கள் செயலாக்கப்படுகின்றன…")
              : text("Retrieve usable satellite imagery", "பயன்படக்கூடிய செயற்கைக்கோள் படங்களைப் பெறவும்")}
          </button>
          {recoveryMessage && (
            <p role="status" className="text-sm">
              {recoveryMessage}
            </p>
          )}
        </div>
      )}
      {range && (
        <p role="status">
          {text(
            "Showing saved previews within the applied UTC dates. Search acquisitions to discover additional imagery.",
            "தேர்ந்தெடுத்த UTC தேதிகளில் சேமித்த படங்களைக் காட்டுகிறது. கூடுதல் படங்களுக்கு செயற்கைக்கோள் பதிவுகளைத் தேடுங்கள்.",
          )}
        </p>
      )}
      {!request.loading && !scene && (
        <p className="rounded-lg border border-border px-4 py-3">
          {text(
            "No usable current-version imagery is saved for this selection. Older incompatible imagery is excluded.",
            "இந்தத் தேர்வுக்குப் பொருந்தும் தற்போதைய படங்கள் சேமிக்கப்படவில்லை. பொருந்தாத பழைய படங்கள் விலக்கப்பட்டுள்ளன.",
          )}
        </p>
      )}
      {!request.loading && !request.error && !previews.length && !cursor && (
        <p>
          {text(
            "No spatial images saved. Search and process an acquisition, or reprocess an older observation.",
            "படங்கள் சேமிக்கப்படவில்லை. ஒரு பதிவைத் தேடிச் செயலாக்கவும் அல்லது பழைய பதிவை மீண்டும் செயலாக்கவும்.",
          )}
        </p>
      )}
      {cursor && (
        <button
          type="button"
          className={quietActionClass}
          onClick={() => void loadEarlier()}
          disabled={olderBusy || recovering}
        >
          {olderBusy
            ? text("Loading earlier previews…", "முந்தைய படங்கள் ஏற்றப்படுகின்றன…")
            : text("Load earlier saved previews", "முந்தைய சேமித்த படங்களை ஏற்றவும்")}
        </button>
      )}
      <Message error={olderError} />
      {smallField && (
        <p className="rounded-lg bg-muted p-3 text-sm">
          {text(
            "This field has too few pixels to interpret variation within it reliably.",
            "இந்த வயலுக்குள் உள்ள வேறுபாடுகளை நம்பகமாக விளக்கப் போதிய படப்புள்ளிகள் இல்லை.",
          )}
        </p>
      )}
    </>
  );
  return (
    <Panel treatment="record">
      <div ref={fullScreenArea} className="vision-satellite-studio dark">
        <div className="vision-studio-bar">
          <h2>
            {fullScreen
              ? text("Satellite maps", "செயற்கைக்கோள் வரைபடங்கள்")
              : text("Satellite imagery and index maps", "செயற்கைக்கோள் படங்களும் குறியீட்டு வரைபடங்களும்")}
          </h2>
          {!!previews.length && (
            <div className="vision-map-selectors">
              <div>
                <label htmlFor="preview-sensor">{text("Map sensor", "வரைபட உணரி")}</label>
                <select
                  id="preview-sensor"
                  className={fieldClass}
                  value={sensor}
                  onChange={(e) => setSensor(e.target.value)}
                >
                  <option value="">{text("All sensors", "எல்லா உணரிகளும்")}</option>
                  <option value="sentinel-2">Sentinel-2</option>
                  <option value="landsat">Landsat 8/9</option>
                </select>
              </div>
              <div>
                <label htmlFor="preview-acquisition">{text("Saved acquisition", "சேமித்த பதிவு")}</label>
                <select
                  id="preview-acquisition"
                  className={fieldClass}
                  disabled={!scene}
                  value={scene?.id ?? ""}
                  onChange={(e) => setSelection(e.target.value)}
                >
                  {!scene && <option value="">{text("No saved acquisition", "சேமித்த பதிவு இல்லை")}</option>}
                  {scenes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {day(item.acquired_at)} · {sensorNames[item.sensor] ?? item.sensor} ·{" "}
                      {text("field seen", "வயல் தெரிந்தது")} {percent(item.indices.NDVI?.valid_coverage ?? 0)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="preview-layer">{text("Map layer", "வரைபட அடுக்கு")}</label>
                <select
                  id="preview-layer"
                  className={fieldClass}
                  disabled={!scene}
                  value={activeLayer}
                  onChange={(e) => setLayer(e.target.value)}
                >
                  {availableLayers.map((name) => (
                    <option key={name} value={name}>
                      {name === "NDVI_ZONES"
                        ? text("Relative within-field groups", "வயலுக்குள் ஒப்பீட்டுக் குழுக்கள்")
                        : name === "NDVI_DEVIATION"
                          ? text(
                              "Greenness deviation from field median",
                              "வயல் இடைநிலைப் பசுமையிலிருந்து வேறுபாடு",
                            )
                          : name}
                    </option>
                  ))}
                </select>
              </div>
              {scene && (
                <div className="vision-compare-control">
                  <label htmlFor="satellite-compare" className="font-semibold">
                    {text("Compare with an earlier acquisition", "முந்தைய பதிவுடன் ஒப்பிடுங்கள்")}
                  </label>
                  <select
                    id="satellite-compare"
                    className={fieldClass}
                    disabled={!earlier.length}
                    value={comparison?.id ?? ""}
                    onChange={(event) => setComparisonId(event.target.value)}
                  >
                    <option value="">
                      {earlier.length
                        ? text("Single map", "ஒரு வரைபடம்")
                        : text(
                            "No earlier acquisition with this layer and sensor",
                            "இந்த அடுக்கு மற்றும் உணரிக்கு முந்தைய பதிவு இல்லை",
                          )}
                    </option>
                    {earlier.map((item) => (
                      <option key={item.id} value={item.id}>
                        {acquisitionTime(item)} · {item.item_id}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
          <button
            ref={fullScreenButton}
            type="button"
            className={quietActionClass}
            aria-pressed={fullScreen}
            onClick={() => void toggleFullScreen()}
          >
            {fullScreen ? (
              <Minimize2 size={17} aria-hidden="true" />
            ) : (
              <Maximize2 size={17} aria-hidden="true" />
            )}
            <span>
              {fullScreen
                ? text("Exit full-screen maps", "முழுத்திரை வரைபடத்திலிருந்து வெளியேறுங்கள்")
                : text("Open full-screen maps", "வரைபடங்களை முழுத்திரையில் திறக்கவும்")}
            </span>
          </button>
        </div>
        {!scene && requestControls}
        <div
          tabIndex={comparison ? 0 : undefined}
          aria-label={
            comparison
              ? text(
                  "Dated acquisition maps; scroll horizontally to compare on mobile",
                  "தேதியிட்ட படங்கள்; கைபேசியில் ஒப்பிட பக்கவாட்டில் நகர்த்தவும்",
                )
              : undefined
          }
          data-comparison={Boolean(comparison)}
          data-layout={comparisonLayout}
          className={`vision-acquisition-maps grid gap-3 [&_img.leaflet-image-layer]:[image-rendering:pixelated] ${comparison ? "lg:grid-cols-2" : ""}`}
        >
          <section
            className="min-w-0 space-y-2"
            aria-label={text("Selected acquisition map", "தேர்ந்தெடுத்த பதிவின் வரைபடம்")}
          >
            {scene && (
              <h3 className="font-semibold">
                <span className="vision-acquisition-long">
                  {text("Selected acquisition", "தேர்ந்தெடுத்த பதிவு")}
                </span>
                <span className="vision-acquisition-short">{text("Selected", "தேர்வு")}</span>
                <time dateTime={scene.acquired_at} title={acquisitionTime(scene)}>
                  {day(scene.acquired_at)} · {sensorNames[scene.sensor] ?? scene.sensor}
                </time>
              </h3>
            )}
            <FarmMap
              farms={[farm]}
              readOnly
              height="clamp(320px, 56vh, 760px)"
              overlay={scene && sceneImage ? mapOverlay(scene, sceneImage) : undefined}
              fit={fit}
            />
            {sceneImage && <ImageProgress image={sceneImage} />}
          </section>
          {comparison && (
            <section
              className="min-w-0 space-y-2"
              aria-label={text("Earlier acquisition map", "முந்தைய பதிவின் வரைபடம்")}
            >
              <h3 className="font-semibold">
                <span className="vision-acquisition-long">{text("Earlier acquisition", "முந்தைய பதிவு")}</span>
                <span className="vision-acquisition-short">{text("Earlier", "முந்தைய")}</span>
                <time dateTime={comparison.acquired_at} title={acquisitionTime(comparison)}>
                  {day(comparison.acquired_at)} · {sensorNames[comparison.sensor] ?? comparison.sensor}
                </time>
              </h3>
              <FarmMap
                farms={[farm]}
                readOnly
                height="clamp(320px, 56vh, 760px)"
                overlay={comparisonImage && mapOverlay(comparison, comparisonImage)}
                fit={fit}
              />
              {comparisonImage && <ImageProgress image={comparisonImage} />}
            </section>
          )}
        </div>
        {comparison && (
          <div
            className="vision-comparison-layout lg:hidden"
            role="group"
            aria-label={text("Comparison layout", "ஒப்பீட்டுக் காட்சி அமைப்பு")}
          >
            <button
              type="button"
              aria-pressed={comparisonLayout === "paired"}
              onClick={() => setComparisonLayout("paired")}
            >
              {text("Side by side", "அருகருகே")}
            </button>
            <button
              type="button"
              aria-pressed={comparisonLayout === "large"}
              onClick={() => setComparisonLayout("large")}
            >
              {text("Larger maps", "பெரிய வரைபடங்கள்")}
            </button>
            <p className="basis-full text-sm">
              {text(
                "Swipe or use arrow keys on the map region to compare readable dated maps. Larger maps stacks the dates.",
                "தேதியிட்ட படங்களை ஒப்பிட பக்கவாட்டில் விரலால் நகர்த்தவும் அல்லது வரைபடப் பகுதியில் அம்புக்குறி விசைகளைப் பயன்படுத்தவும். பெரிய வரைபடங்கள் தேதிகளை ஒன்றன்பின் ஒன்றாகக் காட்டும்.",
              )}
            </p>
          </div>
        )}
        {scene && <CoverageNote scene={scene} />}
        {scene && (
          <div
            className="vision-index-rail"
            data-grade={grade(scene)}
            role="group"
            aria-label={text("Field mean of each index", "ஒவ்வொரு குறியீட்டின் வயல் சராசரி")}
          >
            {["NDVI", "NDMI", "NDWI", "NDBI", "EVI", "SAVI"].map((name) => {
              const stat = scene.indices[name];
              const shown = availableLayers.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={activeLayer === name}
                  disabled={!shown}
                  onClick={() => setLayer(name)}
                >
                  <span>{name}</span>{" "}
                  <strong>{shown && typeof stat?.mean === "number" ? stat.mean.toFixed(3) : "—"}</strong>
                </button>
              );
            })}
            {typeof scene.indices[activeLayer]?.mean === "number" && (
              <div className="vision-raster-legend">
                <div>
                  <i style={{ background: "linear-gradient(to right,#5b3a87,#f7f7eb,#147765)" }} />
                  <b
                    style={{
                      left: `${(Math.max(-1, Math.min(1, scene.indices[activeLayer].mean!)) + 1) * 50}%`,
                    }}
                  />
                </div>
                <span aria-hidden="true">
                  <span>−1</span>
                  <span>0</span>
                  <span>+1</span>
                </span>
                <p>
                  {activeLayer} · {text("the marker is the field mean", "குறி வயலின் சராசரியைக் காட்டுகிறது")}
                </p>
              </div>
            )}
          </div>
        )}
        {age !== null && age > 30 && (
          <p role="status" className="vision-stale">
            {text(
              "This observation is older than 30 days. Do not use it to judge today's field conditions.",
              "இந்தப் பதிவு 30 நாட்களுக்கு முந்தையது. இன்றைய வயல் நிலையை மதிப்பிட இதைப் பயன்படுத்த வேண்டாம்.",
            )}
          </p>
        )}
        {scenes.length > 1 && (
          <nav
            className="vision-acquisition-timeline"
            aria-label={text("Saved acquisition timeline", "சேமித்த பதிவுகளின் காலவரிசை")}
          >
            {scenes.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={scene?.id === item.id}
                data-compared={comparison?.id === item.id || undefined}
                onClick={() => setSelection(item.id)}
              >
                <i
                  aria-hidden="true"
                  style={{ ["--cover" as string]: percent(item.indices.NDVI?.valid_coverage ?? 0) }}
                />
                <time dateTime={item.acquired_at}>{day(item.acquired_at)}</time>
                <span>{sensorNames[item.sensor] ?? item.sensor}</span>
                <span>
                  {text("Field seen", "தெரிந்த பரப்பு")} {percent(item.indices.NDVI?.valid_coverage)}
                </span>
              </button>
            ))}
          </nav>
        )}
        <div className="vision-display-controls flex flex-wrap items-center gap-4">
          <button
            type="button"
            className={quietActionClass}
            disabled={olderBusy}
            onClick={() => {
              images.refresh();
              setViewedAt(Date.now());
              refreshPreviews();
            }}
          >
            {text("Refresh map layers", "வரைபட அடுக்குகளைப் புதுப்பிக்கவும்")}
          </button>
          <button type="button" className={quietActionClass} onClick={() => setFit((value) => value + 1)}>
            {text("Fit map to field", "வயலுக்கு வரைபடத்தைப் பொருத்தவும்")}
          </button>
          {scene && (
            <label className="flex items-center gap-2">
              {text("Layer opacity", "அடுக்கின் ஒளிபுகாமை")}{" "}
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
              />
            </label>
          )}
        </div>
        {scene && requestControls}
        {scene && comparison && (
          <div className="space-y-2">
            <DataTableRegion label={text("Satellite acquisition comparison", "செயற்கைக்கோள் பதிவுகளின் ஒப்பீடு")}>
              <table className="w-full text-left text-sm [&_th]:p-2 [&_td]:p-2 [&_tr]:border-b [&_tr]:border-border">
                <caption className="text-left font-semibold">
                  {activeLayer} · {text("Acquisition comparison", "பதிவுகளின் ஒப்பீடு")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{text("Acquired", "படம் பெறப்பட்ட நேரம்")}</th>
                    <th scope="col">{text("Provider", "தரவு வழங்குநர்")}</th>
                    <th scope="col">{text("Grid (m)", "கட்டம் (மீ)")}</th>
                    <th scope="col">{text("Usable coverage", "பயன்படக்கூடிய பரப்பு")}</th>
                    {scene.indices[activeLayer] && (
                      <th scope="col">{text("Mean index", "சராசரிக் குறியீடு")}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {[scene, comparison].map((item) => (
                    <tr key={item.id}>
                      <th scope="row">{acquisitionTime(item)}</th>
                      <td>{item.provider}</td>
                      <td>{item.resolution_m}</td>
                      <td>
                        {percent(
                          activeLayer === "RGB"
                            ? item.coverage_detail?.rgb_valid_coverage
                            : item.indices[activeLayer]?.valid_coverage,
                        )}
                      </td>
                      {scene.indices[activeLayer] && (
                        <td>{item.indices[activeLayer]?.mean?.toFixed(3) ?? "—"}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableRegion>
            <p className="mt-2 text-sm text-muted-foreground">
              {text(
                "The two images can contain different clear pixels. Check coverage and crop stage before interpreting a change.",
                "இரு படங்களிலும் மேகமற்ற படப்புள்ளிகள் வேறுபடலாம். மாற்றத்தை விளக்கும் முன் பயன்படக்கூடிய பரப்பையும் பயிர் நிலையையும் சரிபார்க்கவும்.",
              )}
            </p>
          </div>
        )}
        {scene && meaning && (
          <div className="vision-layer-meaning">
            <p>
              {text(...meaning)}
              {typeof now === "number" && (
                <>
                  {" "}
                  {text(
                    `This field averaged ${now.toFixed(2)} on this date.`,
                    `இத்தேதியில் இந்த வயலின் சராசரி ${now.toFixed(2)}.`,
                  )}
                </>
              )}
              {typeof now === "number" && typeof before === "number" && (
                <>
                  {" "}
                  {Math.abs(now - before) < 0.05
                    ? text(
                        `That is about the same as ${day(previous!.acquired_at)}.`,
                        `இது ${day(previous!.acquired_at)} அளவுக்கு ஏறக்குறைய சமம்.`,
                      )
                    : text(
                        `That is ${Math.abs(now - before).toFixed(2)} ${now > before ? "higher" : "lower"} than ${day(previous!.acquired_at)}.`,
                        `${day(previous!.acquired_at)} அளவைவிட ${Math.abs(now - before).toFixed(2)} ${now > before ? "அதிகம்" : "குறைவு"}.`,
                      )}
                </>
              )}
            </p>
            <p>
              {text(
                "A picture cannot tell the cause. Walk to the parts that look different and check leaves, soil and water.",
                "காரணத்தைப் படம் சொல்லாது. மாறுபட்டுத் தெரியும் இடங்களுக்கு நேரில் சென்று இலை, மண், நீரைச் சரிபார்க்கவும்.",
              )}
            </p>
            {comparable && (
              <button type="button" className={quietActionClass} onClick={() => setSensor(comparable)}>
                {text(
                  `Compare dates from ${comparable === "landsat" ? "Landsat" : "Sentinel-2"}`,
                  `${comparable === "landsat" ? "Landsat" : "Sentinel-2"} தேதிகளை ஒப்பிடவும்`,
                )}
              </button>
            )}
          </div>
        )}
        {scene && (
          <details>
            <summary>
              {text("Interpret the six satellite indices", "ஆறு செயற்கைக்கோள் குறியீடுகளின் விளக்கம்")}
            </summary>
            <FieldInsights scene={scene} viewedAt={viewedAt} />
          </details>
        )}
        {scene && (
          <SceneRecord scene={scene} activeLayer={activeLayer} age={age} acquired={acquisitionTime(scene)} />
        )}
      </div>
    </Panel>
  );
}

function ImageProgress({ image }: { image: SavedImage }) {
  const { text } = useLanguage();
  if (image.status === "loaded") return null;
  return (
    <p role="status" className="text-sm">
      {image.status === "loading"
        ? text("Loading the picture…", "படம் ஏற்றப்படுகிறது…")
        : image.status === "retrying"
          ? text(
              "This image is taking longer. Trying again shortly.",
              "இந்தப் படம் வரத் தாமதமாகிறது. சிறிது நேரத்தில் மீண்டும் முயலப்படும்.",
            )
          : text(
              "The preview could not load. Refresh the map layers to retry.",
              "படத்தை ஏற்ற முடியவில்லை. மீண்டும் முயல அடுக்குகளைப் புதுப்பிக்கவும்.",
            )}
    </p>
  );
}
