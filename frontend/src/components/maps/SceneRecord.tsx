import { useLanguage } from "@/components/providers/Language";
import { percent, type Preview } from "./satellitePreview";

export default function SceneRecord({
  scene,
  activeLayer,
  age,
  acquired,
}: {
  scene: Preview;
  activeLayer: string;
  age: number | null;
  acquired: string;
}) {
  const { language, text } = useLanguage();
  const day = (value: string) =>
    new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(value)) + " UTC";
  const detail = scene.coverage_detail;
  return (
    <section className="vision-scene-record" aria-label={text("Acquisition record", "பதிவின் விவரம்")}>
      <dl>
        {(
          [
            [
              text("Acquired", "படம் பெறப்பட்ட நேரம்"),
              acquired + (age === null ? "" : ` (${age} ${text("days old", "நாட்களுக்கு முந்தையது")})`),
            ],
            [text("Provider", "தரவு வழங்குநர்"), scene.provider],
            [text("Processing grid", "செயலாக்கக் கட்டம்"), `${scene.resolution_m} m`],
            [text("Display pixels", "காட்சிப் படப்புள்ளிகள்"), `${scene.width} × ${scene.height}`],
            [
              text("Catalogue footprint overlap", "பட்டியல் படப்பரப்பு பொருந்தல்"),
              percent(scene.farm_footprint_overlap),
            ],
            [text("Scene cloud", "முழுப் படத்தின் மேகப் பரப்பு"), `${scene.scene_cloud_percent ?? "—"}%`],
            ...(detail
              ? [
                  [text("Field pixels", "வயலின் படப்புள்ளிகள்"), String(detail.field_pixels)],
                  [text("Clear", "மேகமற்றவை"), percent(detail.clear_pixel_coverage)],
                  ["RGB", percent(detail.rgb_valid_coverage)],
                  [text("Common-band", "எல்லாப் பட்டைகளும் செல்லுபடியானவை"), percent(detail.common_band_coverage)],
                  [
                    text("NDVI usable coverage", "NDVI பயன்படும் பரப்பு"),
                    percent(scene.indices.NDVI?.valid_coverage),
                  ],
                  [
                    text("NDMI usable coverage", "NDMI பயன்படும் பரப்பு"),
                    percent(scene.indices.NDMI?.valid_coverage),
                  ],
                ]
              : []),
            ...(scene.indices[activeLayer]
              ? [
                  [
                    `${activeLayer} ${text("usable source pixels", "பயன்படக்கூடிய மூலப் படப்புள்ளிகள்")}`,
                    String(scene.indices[activeLayer].valid_pixels),
                  ],
                ]
              : []),
            [text("Processed", "செயலாக்கப்பட்ட நேரம்"), day(scene.processed_at)],
          ] as string[][]
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {activeLayer === "NDVI_ZONES" ? (
        <>
          <p>
            {text(
              "Pale sand, mid green and dark green mark lower, middle and upper NDVI rank groups in this acquisition. These are candidates for field inspection, not validated management zones or treatment prescriptions.",
              "இந்தப் பதிவில் குறைந்த, நடு, அதிக NDVI தரவரிசைக் குழுக்களை வெளிர் மணல் நிறம், நடுப் பச்சை, அடர் பச்சை காட்டுகின்றன. வயல் பார்வைக்கான விவரிப்புக் குழுக்கள் மட்டுமே; உறுதிப்படுத்திய மேலாண்மை மண்டலங்களோ சிகிச்சைப் பரிந்துரைகளோ அல்ல.",
            )}
          </p>
          {scene.within_field?.groups.map((g) => (
            <p key={g.rank}>
              {text("Relative group", "ஒப்பீட்டுக் குழு")} {g.rank}: {g.pixels}{" "}
              {text(g.pixels === 1 ? "pixel" : "pixels", "படப்புள்ளிகள்")} · {g.valid_raster_area_ha.toFixed(2)}{" "}
              ha
            </p>
          ))}
        </>
      ) : activeLayer === "NDVI_DEVIATION" ? (
        <p>
          {text(
            "Red is below the observed field median, neutral near the median and teal above it. The baseline is this image, not a historical or crop-health norm. Missing pixels are transparent.",
            "கவனித்த வயல் இடைநிலை மதிப்புக்குக் கீழே சிவப்பு, அருகில் நடுநிறம், மேலே பச்சை. அடிப்படை இந்தப் படம் மட்டுமே; வரலாற்று அல்லது பயிர்நலத் தரநிலை அல்ல. தரவு இல்லாத படப்புள்ளிகள் வெளிப்படையாக இருக்கும்.",
          )}
        </p>
      ) : activeLayer === "RGB" ? (
        <p>
          {text(
            "True colour with a fixed reflectance stretch for display. Missing pixels are transparent.",
            "உண்மை வண்ணம். காட்சிக்காக ஒளிப்பிரதிபலிப்பு மாற்றப்பட்டுள்ளது. தரவு இல்லாத படப்புள்ளிகள் வெளிப்படையாகும்.",
          )}
        </p>
      ) : activeLayer === "QUALITY" ? (
        <p>
          {text(
            "Grey: rejected by quality mask. Amber: clear but missing bands. Teal: all required bands valid.",
            "சாம்பல்: தரச் சோதனையில் நீக்கப்பட்டது. மஞ்சள்: சில பட்டைகள் இல்லை. பச்சை: தேவையான எல்லாப் பட்டைகளும் உள்ளன.",
          )}
        </p>
      ) : (
        <>
          <p>
            {text(
              "Display range −1 (purple), 0 (cream), +1 (teal). Out-of-range values are clipped for display. Missing pixels are transparent.",
              "காட்சி வரம்பு −1 (ஊதா), 0 (வெளிர் நிறம்), +1 (பச்சை). வரம்புக்கு வெளியே உள்ள மதிப்புகள் காட்சிக்கு மட்டும் குறுக்கப்படுகின்றன. தரவு இல்லாத படப்புள்ளிகள் வெளிப்படையாகும்.",
            )}
          </p>
          <p>
            {text(
              "NDVI describes greenness. NDMI responds to vegetation moisture. NDWI highlights surface water. These indices do not diagnose disease or measure soil moisture directly.",
              "NDVI தாவரப் பசுமையைக் குறிக்கிறது. NDMI தாவர ஈரத்தைக் காட்டுகிறது. NDWI மேற்பரப்பு நீரைச் சுட்டுகிறது. இவை நோய் கண்டறிதலோ மண் ஈரத்தின் நேரடி அளவீடோ அல்ல.",
            )}
          </p>
        </>
      )}
    </section>
  );
}
