"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import type { Farm } from "@/services/types";
import type { BriefImage } from "@/hooks/useBrief";

const FarmMap = dynamic(() => import("./FarmMap"), { ssr: false });
const sensors: Record<string, string> = { "sentinel-2": "Sentinel-2", landsat: "Landsat 8/9" };

/** The field on its reference map with the newest clear satellite image over it, as a greenness layer or in natural colour. */
export default function FieldPlate({
  farm,
  image,
  loading,
  height,
}: {
  farm: Farm;
  image?: BriefImage | null;
  loading?: boolean;
  height: string;
}) {
  const { text } = useLanguage();
  const [failed, setFailed] = useState("");
  const [layer, setLayer] = useState<"NDVI" | "RGB" | "NDVI_ZONES">("NDVI");
  const shown = image && failed !== image.id && image.urls[layer] ? image : null,
    box = shown?.bounds;
  const date = image?.acquired_at.slice(0, 10);
  return (
    <figure className="vision-plate-map">
      <FarmMap
        key={farm._id}
        farms={[farm]}
        readOnly
        fit={0}
        height={height}
        overlay={
          shown && box
            ? {
                url: shown.urls[layer]!,
                bounds: [
                  [box[1], box[0]],
                  [box[3], box[2]],
                ],
                opacity: layer === "RGB" ? 1 : 0.88,
                label: layer + " " + shown.acquired_at,
                onError: () => setFailed(shown.id),
              }
            : undefined
        }
      />
      <figcaption>
        {shown ? (
          <>
            <span className="vision-chips" role="group" aria-label={text("Map layer", "வரைபட அடுக்கு")}>
              <button type="button" aria-pressed={layer === "NDVI"} onClick={() => setLayer("NDVI")}>
                {text("Greenness", "பசுமை")}
              </button>
              {image?.urls.RGB && (
                <button type="button" aria-pressed={layer === "RGB"} onClick={() => setLayer("RGB")}>
                  {text("Natural colour", "இயற்கை நிறம்")}
                </button>
              )}
              {image?.urls.NDVI_ZONES && (
                <button
                  type="button"
                  aria-pressed={layer === "NDVI_ZONES"}
                  onClick={() => setLayer("NDVI_ZONES")}
                >
                  {text("Where to look", "எங்கு பார்க்க வேண்டும்")}
                </button>
              )}
            </span>
            {layer === "NDVI_ZONES" && (
              <span className="vision-zone-key">
                <span data-zone="low">{text("Least green third", "குறைந்த பசுமை")}</span>
                <span data-zone="middle">{text("Middle", "நடு அளவு")}</span>
                <span data-zone="high">{text("Greenest third", "அதிக பசுமை")}</span>
                <span>
                  {text(
                    "Compared only within this image. Walk to the red areas first; a third is always red, even in an even field.",
                    "இந்தப் படத்திற்குள் மட்டுமே ஒப்பீடு. முதலில் சிவப்புப் பகுதிகளைப் பாருங்கள்; சீரான வயலிலும் மூன்றில் ஒரு பங்கு சிவப்பாகவே இருக்கும்.",
                  )}
                </span>
              </span>
            )}
            {layer === "NDVI" && (
              <span className="vision-raster-legend">
                <span
                  style={{
                    display: "block",
                    height: 10,
                    background: "linear-gradient(to right,#5b3a87,#f7f7eb,#147765)",
                  }}
                  aria-hidden="true"
                />
                <span>
                  <span>NDVI −1</span>
                  <span>0</span>
                  <span>+1</span>
                </span>
              </span>
            )}
            <span>
              {text("Satellite image of", "செயற்கைக்கோள் படம்:")} {date} · {sensors[shown.sensor] ?? shown.sensor}{" "}
              · {shown.resolution_m} m · {text("clear over", "தெளிவான பரப்பு")}{" "}
              {((shown.indices.NDVI?.valid_coverage ?? 0) * 100).toFixed(0)}%
            </span>
          </>
        ) : loading ? (
          text(
            "Registered boundary. Looking for a clear satellite image…",
            "பதிவு செய்த எல்லை. தெளிவான செயற்கைக்கோள் படம் தேடப்படுகிறது…",
          )
        ) : (
          text(
            "Registered boundary. No clear satellite image is saved for this field.",
            "பதிவு செய்த எல்லை. இந்த வயலுக்குத் தெளிவான செயற்கைக்கோள் படம் சேமிக்கப்படவில்லை.",
          )
        )}
      </figcaption>
    </figure>
  );
}
