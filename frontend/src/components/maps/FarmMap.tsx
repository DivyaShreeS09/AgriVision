"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet-draw";
import type { Farm } from "@/services/types";
import { useLanguage } from "@/components/providers/Language";
import { cropInTamil } from "@/services/crops";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
const icon = new L.Icon({
  iconUrl: "/leaflet/marker-icon.png",
  iconRetinaUrl: "/leaflet/marker-icon-2x.png",
  shadowUrl: "/leaflet/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
export type FarmOverlay = {
  url: string;
  bounds: [[number, number], [number, number]];
  opacity: number;
  label: string;
  onLoad?: () => void;
  onError: () => void;
};
interface Props {
  farms: Farm[];
  readOnly?: boolean;
  height?: number | string;
  onPolygonCreated?: (coords: [number, number][], area: number) => void;
  overlay?: FarmOverlay;
  fit?: number;
}
type FieldShape = { name: string; crop: string; centre: [number, number]; ring: [number, number][] };

/* Popups take a DOM node, so a farm name typed by a user is never read as HTML. */
function popupText(value: string) {
  const node = document.createElement("span");
  node.textContent = value;
  return node;
}

export default function FarmMap({
  farms,
  readOnly = false,
  height = 600,
  onPolygonCreated,
  overlay,
  fit,
}: Props) {
  const { text, language } = useLanguage();
  const [tileFailure, setTileFailure] = useState(false);
  const [tileLoading, setTileLoading] = useState(true);
  const [tileLoaded, setTileLoaded] = useState(false);
  const [showTiles, setShowTiles] = useState(true);
  const [tileAttempt, setTileAttempt] = useState(0);
  const [tileTimedOut, setTileTimedOut] = useState(false);
  useEffect(() => {
    if (!showTiles || !tileLoading) return;
    const timeout = window.setTimeout(() => {
      setTileTimedOut(true);
      setTileLoading(false);
    }, 12000);
    return () => window.clearTimeout(timeout);
  }, [showTiles, tileLoading, tileAttempt]);
  /* Callers often pass a new array with the same fields; layers are redrawn only when the fields differ. */
  const fieldKey = JSON.stringify(
    farms.map((farm) => ({
      name: farm.farmName,
      crop: farm.cropType,
      centre: [farm.location.coordinates[1], farm.location.coordinates[0]],
      ring: farm.boundaries.coordinates[0].map(([lng, lat]) => [lat, lng]),
    })),
  );
  const fields = useMemo(() => JSON.parse(fieldKey) as FieldShape[], [fieldKey]);
  const first = fields[0];

  const [map, setMap] = useState<L.Map | null>(null);
  const [initialView] = useState(() => ({
    center: first?.centre ?? ([10.79, 78.7] as [number, number]),
    zoom: first ? 16 : 6,
    zoomSnap: fit === undefined ? 1 : 0.25,
  }));
  const mountMap = useCallback(
    (container: HTMLDivElement) => {
      const created = L.map(container, initialView);
      setMap(created);
      return () => {
        created.remove();
        setMap(null);
      };
    },
    [initialView],
  );

  const focused = useRef(false);
  useEffect(() => {
    if (!map || !first || focused.current) return;
    map.setView(first.centre, 16, { animate: false });
    focused.current = true;
  }, [map, first]);

  useEffect(() => {
    if (!map) return;
    const fitBoundary = () => {
      if (fit !== undefined && first)
        map.fitBounds(L.latLngBounds(first.ring), { padding: [14, 14], maxZoom: 19, animate: false });
    };
    fitBoundary();
    const container = map.getContainer();
    const observer = new ResizeObserver(() => {
      if (!container.clientWidth || !container.clientHeight) return;
      map.invalidateSize({ animate: false });
      fitBoundary();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map, first, fit]);

  useEffect(() => {
    if (!map || !showTiles) return;
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      referrerPolicy: "strict-origin-when-cross-origin",
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' +
        (language === "ta" ? " பங்களிப்பாளர்கள்" : " contributors"),
    });
    tiles.on({
      loading: () => {
        setTileLoading(true);
        setTileTimedOut(false);
      },
      tileerror: () => setTileFailure(true),
      tileload: () => setTileLoaded(true),
      load: () => {
        setTileLoading(false);
        setTileTimedOut(false);
      },
    });
    tiles.addTo(map);
    return () => {
      /* Leaflet detaches a layer through its own remove event, so listeners are cleared afterwards. */
      tiles.remove().off();
    };
  }, [map, showTiles, tileAttempt, language]);

  // Leaflet writes its own English names on the zoom buttons.
  useEffect(() => {
    if (!map) return;
    const names = language === "ta" ? ["பெரிதாக்கு", "சிறிதாக்கு"] : ["Zoom in", "Zoom out"];
    map
      .getContainer()
      .querySelectorAll<HTMLElement>(".leaflet-control-zoom-in, .leaflet-control-zoom-out")
      .forEach((button) => {
        const name = names[button.classList.contains("leaflet-control-zoom-in") ? 0 : 1];
        button.title = name;
        button.setAttribute("aria-label", name);
      });
  }, [map, language]);

  const latestOverlay = useRef(overlay);
  const image = useRef<L.ImageOverlay | null>(null);
  useEffect(() => {
    latestOverlay.current = overlay;
    image.current?.setOpacity(overlay?.opacity ?? 1);
  });
  const overlayUrl = overlay?.url;
  const overlayBounds = overlay && JSON.stringify(overlay.bounds);
  const overlayLabel = overlay?.label;
  useEffect(() => {
    if (!map || !overlayUrl || !overlayBounds) return;
    const layer = L.imageOverlay(overlayUrl, JSON.parse(overlayBounds), {
      alt: overlayLabel,
      opacity: latestOverlay.current?.opacity,
    });
    layer.on({
      load: () => latestOverlay.current?.onLoad?.(),
      error: () => latestOverlay.current?.onError(),
    });
    layer.addTo(map);
    image.current = layer;
    return () => {
      image.current = null;
      layer.remove().off();
    };
  }, [map, overlayUrl, overlayBounds, overlayLabel]);

  const polygonCallback = useRef(onPolygonCreated);
  useEffect(() => {
    polygonCallback.current = onPolygonCreated;
  }, [onPolygonCreated]);
  useEffect(() => {
    if (!map || readOnly) return;
    if (language === "ta") {
      const { draw, edit } = L.drawLocal;
      draw.toolbar.buttons.polygon = "வயல் எல்லையை வரையவும்";
      draw.toolbar.actions = { title: "வரைவதை ரத்து செய்", text: "ரத்து" };
      draw.toolbar.finish = { title: "வரைவதை முடி", text: "முடி" };
      draw.toolbar.undo = { title: "கடைசிப் புள்ளியை நீக்கு", text: "கடைசிப் புள்ளியை நீக்கு" };
      draw.handlers.polygon.tooltip = {
        start: "எல்லையைத் தொடங்க ஒரு மூலையை அழுத்தவும்.",
        cont: "அடுத்த மூலையை அழுத்தவும்.",
        end: "முடிக்க முதல் மூலையை அழுத்தவும்.",
      };
      edit.toolbar.buttons.remove = "எல்லையை நீக்கு";
      edit.toolbar.buttons.removeDisabled = "நீக்க எல்லை இல்லை";
    }
    const drawn = new L.FeatureGroup().addTo(map);
    const control = new L.Control.Draw({
      position: "topleft",
      draw: {
        rectangle: false,
        circle: false,
        polyline: false,
        circlemarker: false,
        marker: false,
        polygon: { allowIntersection: false },
      },
      edit: { featureGroup: drawn, edit: false, remove: true },
    }).addTo(map);
    const created = (event: L.LeafletEvent) => {
      const polygon = event.layer as L.Polygon;
      drawn.addLayer(polygon);
      const points = polygon.getLatLngs()[0] as L.LatLng[];
      polygonCallback.current?.(
        points.map((point) => [point.lat, point.lng]),
        0,
      );
    };
    const deleted = () => polygonCallback.current?.([], 0);
    map.on(L.Draw.Event.CREATED, created);
    map.on(L.Draw.Event.DELETED, deleted);
    return () => {
      map.off(L.Draw.Event.CREATED, created);
      map.off(L.Draw.Event.DELETED, deleted);
      control.remove();
      drawn.remove();
    };
  }, [map, readOnly, language]);

  const hasOverlay = Boolean(overlay);
  useEffect(() => {
    if (!map) return;
    const boundaryNote =
      language === "ta"
        ? "பதிவு செய்யப்பட்ட எல்லை. செயலாக்கப்பட்ட செயற்கைக்கோள் பதிவு இல்லாமல் பயிர் ஆரோக்கியத்தை அறிய முடியாது."
        : "Registered boundary. Use the satellite legend to interpret saved layers.";
    const layers = L.layerGroup(
      fields.flatMap((field) => [
        L.marker(field.centre, { icon, alt: field.name, title: field.name }).bindPopup(
          popupText(`${field.name} / ${language === "ta" ? cropInTamil(field.crop) : field.crop}`),
        ),
        L.polygon(field.ring, {
          color: hasOverlay ? "#e8b84a" : "#007a61",
          weight: 3,
          fillOpacity: hasOverlay ? 0 : 0.18,
        }).bindPopup(popupText(`${field.name} / ${boundaryNote}`)),
      ]),
    ).addTo(map);
    return () => {
      layers.remove();
    };
  }, [map, fields, hasOverlay, language]);

  const mapChrome = (
    <>
      {" "}
      {!overlay && (
        <p className="px-3 pt-2 text-sm bg-card">
          {readOnly
            ? text(
                "OpenStreetMap reference basemap. Registered field boundary.",
                "OpenStreetMap அடிப்படை வரைபடம். பதிவு செய்யப்பட்ட வயல் எல்லை.",
              )
            : text(
                "OpenStreetMap reference basemap. Zoom to the field before drawing.",
                "OpenStreetMap அடிப்படை வரைபடம். எல்லையை வரைவதற்கு முன் வயலைப் பெரிதாக்கவும்.",
              )}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 bg-card px-3 text-sm">
        <p role="status">
          {!showTiles
            ? text("Reference basemap hidden.", "அடிப்படை வரைபடம் மறைக்கப்பட்டது.")
            : tileTimedOut
              ? text(
                  "Basemap response timed out. Saved layers and field boundaries remain available.",
                  "அடிப்படை வரைபடத்தின் பதில் காலாவதியானது. சேமித்த அடுக்குகளும் வயல் எல்லைகளும் தொடர்ந்து கிடைக்கும்.",
                )
              : tileFailure
                ? tileLoaded
                  ? text("Some basemap tiles could not load.", "சில அடிப்படை வரைபடப் பகுதிகளை ஏற்ற முடியவில்லை.")
                  : text(
                      "Basemap unavailable. Field boundaries and saved layers remain available.",
                      "அடிப்படை வரைபடம் கிடைக்கவில்லை. வயல் எல்லைகளும் சேமித்த அடுக்குகளும் கிடைக்கும்.",
                    )
                : tileLoading
                  ? text("Loading reference basemap…", "அடிப்படை வரைபடம் ஏற்றப்படுகிறது…")
                  : ""}
        </p>
        <button
          type="button"
          className="min-h-11 font-semibold underline"
          aria-pressed={showTiles}
          onClick={() => {
            if (!showTiles) {
              setTileFailure(false);
              setTileTimedOut(false);
              setTileLoaded(false);
              setTileLoading(true);
            }
            setShowTiles(!showTiles);
          }}
        >
          {text("Reference basemap", "அடிப்படை வரைபடம்")}
        </button>
        {showTiles && (tileFailure || tileTimedOut) && (
          <button
            type="button"
            className="min-h-11 rounded-lg px-3 font-semibold underline"
            onClick={() => {
              setTileFailure(false);
              setTileTimedOut(false);
              setTileLoaded(false);
              setTileLoading(true);
              setTileAttempt((attempt) => attempt + 1);
            }}
          >
            {text("Retry basemap", "அடிப்படை வரைபடத்தை மீண்டும் ஏற்று")}
          </button>
        )}
      </div>
    </>
  );
  return (
    <div className="agri-map-frame relative">
      {!overlay && mapChrome}{" "}
      <div ref={mountMap} className="agri-field-map" style={{ height, width: "100%" }} />
      {overlay && mapChrome}
    </div>
  );
}
