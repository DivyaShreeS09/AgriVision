"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import type { Farm } from "@/services/types";
import type { BriefImage } from "@/hooks/useBrief";
import { useDay } from "@/components/FieldFindings";
import { zoneReading } from "./zoneReading";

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
  // Ranked patches are drawn only where the field really differs. Otherwise the plain greenness map stays.
  const drawn = layer === "NDVI_ZONES" && shown && zoneReading(shown).kind !== "ranked" ? "NDVI" : layer;
  const date = useDay()(image?.acquired_at);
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
                url: (shown.urls[drawn] ?? shown.urls[layer])!,
                bounds: [
                  [box[1], box[0]],
                  [box[3], box[2]],
                ],
                opacity: drawn === "RGB" ? 1 : 0.88,
                label: drawn + " · " + date,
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
            {layer === "NDVI_ZONES" && <ZoneNote image={shown} />}
            {drawn === "NDVI" && (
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

/** What the ranked patches mean for this image: the range measured, what was hidden, and what they cannot show. */
function ZoneNote({ image }: { image: BriefImage }) {
  const { text } = useLanguage();
  const reading = zoneReading(image);
  if (reading.kind === "unknown")
    return (
      <span>
        {text(
          "This image has no within-field figures, so no part is ranked.",
          "இந்தப் படத்தில் வயலுக்குள்ளான அளவுகள் இல்லை; எந்தப் பகுதியும் வரிசைப்படுத்தப்படவில்லை.",
        )}
      </span>
    );
  const [low, high, pale] = [reading.low, reading.high, reading.pale].map((value) => value.toFixed(2)),
    hidden = Math.round((1 - (image.indices.NDVI?.valid_coverage ?? 0)) * 100);
  if (reading.kind !== "ranked")
    return (
      <span>
        {reading.kind === "even"
          ? text(
              `Greenness is even here: most of the field reads ${low} to ${high}. No part stands out in this image, so the greenness map is shown.`,
              `இங்கு பசுமை சீராக உள்ளது: வயலின் பெரும்பகுதி ${low} முதல் ${high} வரை. இந்தப் படத்தில் எந்தப் பகுதியும் தனித்துத் தெரியவில்லை; எனவே பசுமை வரைபடம் காட்டப்படுகிறது.`,
            )
          : reading.kind === "partial"
            ? text(
                `Clouds hid ${hidden}% of the field. Ranking only the part that shows would mislead, so the greenness map is shown.`,
                `வயலின் ${hidden}% மேகத்தால் மறைந்துள்ளது. தெரியும் பகுதியை மட்டும் வரிசைப்படுத்தினால் தவறான எண்ணம் தரும்; எனவே பசுமை வரைபடம் காட்டப்படுகிறது.`,
              )
            : text(
                `Only ${image.indices.NDVI.valid_pixels} clear ${image.indices.NDVI.valid_pixels === 1 ? "pixel covers" : "pixels cover"} this field. That is too few to compare its parts, so the greenness map is shown.`,
                `இந்த வயலில் ${image.indices.NDVI.valid_pixels} தெளிவான படப்புள்ளிகள் மட்டுமே உள்ளன. பகுதிகளை ஒப்பிட இது போதாது; எனவே பசுமை வரைபடம் காட்டப்படுகிறது.`,
              )}
      </span>
    );
  return (
    <span className="vision-zone-key">
      <span data-zone="low">{text("Lowest third here", "இங்கு குறைந்த பங்கு")}</span>
      <span data-zone="middle">{text("Middle", "நடு அளவு")}</span>
      <span data-zone="high">{text("Highest third here", "இங்கு அதிக பங்கு")}</span>
      <span>
        {text(
          `Walk the pale parts first. They read ${pale} or less, while most of the field reads ${low} to ${high}. Pale means less green than the rest of this field, not unhealthy.`,
          `வெளிறிய பகுதிகளுக்கு முதலில் செல்லுங்கள். அங்கு அளவு ${pale} அல்லது குறைவு; வயலின் பெரும்பகுதி ${low} முதல் ${high} வரை. வெளிறிய நிறம், வயலின் மற்ற பகுதிகளை விடப் பசுமை குறைவு என்று மட்டுமே பொருள்; பயிர் நலமில்லை என்று அல்ல.`,
        )}
        {hidden > 0 &&
          " " +
            text(
              `${hidden}% of the field was hidden and is not ranked.`,
              `வயலின் ${hidden}% மறைந்திருந்தது; அது வரிசைப்படுத்தப்படவில்லை.`,
            )}{" "}
        {text(
          `This is one date. Pixels are ${image.resolution_m} m wide, so edges mix with neighbouring land. Compare another date before you act.`,
          `இது ஒரு நாளின் படம். ஒரு படப்புள்ளி ${image.resolution_m} மீ அகலம்; ஓரங்களில் பக்கத்து நிலமும் கலந்திருக்கும். முடிவெடுக்கும் முன் வேறொரு தேதியுடன் ஒப்பிடுங்கள்.`,
        )}
      </span>
    </span>
  );
}
