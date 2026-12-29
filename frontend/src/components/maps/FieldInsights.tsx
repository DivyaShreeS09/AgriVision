import { useLanguage } from "@/components/providers/Language";
import { evidenceGrade } from "./zoneReading";
import { daysSince, percent, type Preview } from "./satellitePreview";

export default function FieldInsights({ scene, viewedAt }: { scene: Preview; viewedAt: number }) {
  const { text } = useLanguage();
  const fragment =
    evidenceGrade(scene.indices.NDVI?.valid_coverage, scene.indices.NDVI?.valid_pixels) === "insufficient";

  const metrics = [
    {
      key: "NDVI",
      title: text("Plant greenness", "பயிர் பசுமை"),
      meaning: text(
        "Higher values generally indicate greener vegetation.",
        "அதிக மதிப்புகள் பொதுவாக அதிக பயிர் பசுமையைக் குறிக்கும்.",
      ),
      action: text(
        "Inspect areas with lower greenness for uneven growth.",
        "குறைந்த பசுமை உள்ள பகுதிகளில் பயிர் வளர்ச்சியைச் சரிபார்க்கவும்.",
      ),
    },
    {
      key: "NDMI",
      title: text("Vegetation moisture signal", "பயிர் ஈரப்பதக் குறியீடு"),
      meaning: text(
        "Reflects vegetation moisture conditions, not direct soil moisture.",
        "இது பயிரின் ஈரப்பத நிலையைக் குறிக்கும்; நேரடி மண் ஈரப்பதம் அல்ல.",
      ),
      action: text(
        "Check soil moisture and irrigation records before changing watering.",
        "நீர்ப்பாசனத்தை மாற்றும் முன் மண் ஈரப்பதத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும்.",
      ),
    },
    {
      key: "NDWI",
      title: text("Surface water signal", "மேற்பரப்பு நீர்க் குறியீடு"),
      meaning: text(
        "Helps distinguish open water from surrounding land.",
        "சுற்றியுள்ள நிலத்திலிருந்து திறந்த நீர்ப்பரப்பை வேறுபடுத்த உதவுகிறது.",
      ),
      action: text(
        "Inspect suspected standing water in the field.",
        "வயலில் நீர் தேங்கியிருக்கிறதா என்று நேரடியாகச் சரிபார்க்கவும்.",
      ),
    },
    {
      key: "NDBI",
      title: text("Surface characteristics", "நில மேற்பரப்பின் தன்மை"),
      meaning: text(
        "Responds to built surfaces and exposed soil; it is not a crop health score.",
        "கட்டிடங்கள் மற்றும் வெற்று மண்ணின் தன்மையைக் குறிக்கும்; இது பயிர் ஆரோக்கிய மதிப்பெண் அல்ல.",
      ),
      action: text(
        "Compare unusual areas with the true-colour image.",
        "மாறுபட்ட பகுதிகளை உண்மை வண்ணப் படத்துடன் ஒப்பிடவும்.",
      ),
    },
    {
      key: "EVI",
      title: text("Vegetation density signal", "தாவர அடர்த்திக் குறியீடு"),
      meaning: text(
        "Another measure of greenness that keeps responding where leaves are dense.",
        "தாவர பசுமை மற்றும் அடர்த்தியைப் புரிந்துகொள்ள உதவுகிறது.",
      ),
      action: text(
        "Compare with NDVI and inspect uneven growth.",
        "NDVI உடன் ஒப்பிட்டு சீரற்ற வளர்ச்சியைச் சரிபார்க்கவும்.",
      ),
    },
    {
      key: "SAVI",
      title: text("Soil-adjusted greenness", "மண் தாக்கம் சரிசெய்த பசுமை"),
      meaning: text(
        "Reduces some effects of exposed soil on vegetation measurements.",
        "தாவர அளவீடுகளில் வெற்று மண்ணின் சில தாக்கங்களைக் குறைக்கிறது.",
      ),
      action: text(
        "Compare sparse vegetation areas with field observations.",
        "குறைந்த தாவர அடர்த்தி உள்ள பகுதிகளை நேரடியாகச் சரிபார்க்கவும்.",
      ),
    },
  ];

  const age = daysSince(scene.acquired_at, viewedAt);

  return (
    <section className="space-y-4 pt-3" data-fragment={fragment || undefined}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="agri-eyebrow">{text("Satellite observations", "செயற்கைக்கோள் பதிவுகள்")}</p>
          <h3 className="text-xl font-semibold">
            {text("Understand your field", "உங்கள் வயலைப் புரிந்துகொள்ளுங்கள்")}
          </h3>
        </div>
        <span className="rounded-lg bg-muted px-3 py-2 text-sm">
          {age === null ? (
            text("Acquisition time unavailable", "பதிவு நேரம் கிடைக்கவில்லை")
          ) : (
            <>
              {age} {text("days old", "நாட்களுக்கு முந்தையது")}
            </>
          )}
        </span>
      </div>

      {fragment && (
        <p className="vision-stale">
          {text(
            "Almost none of the field was seen in this image. The numbers below describe a fragment, not your field. Choose another date.",
            "இந்தப் படத்தில் வயலின் மிகச் சிறிய பகுதியே தெரிந்தது. கீழுள்ள எண்கள் அந்தத் துண்டை மட்டும் குறிக்கும்; உங்கள் வயலை அல்ல. வேறு தேதியைத் தேர்ந்தெடுக்கவும்.",
          )}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((metric) => {
          const stat = scene.indices[metric.key];
          const mean = stat?.mean;
          const available = typeof mean === "number" && Number.isFinite(mean) && stat.valid_pixels > 0;

          return (
            <article key={metric.key} className="agri-insight space-y-3">
              <div className="flex justify-between gap-2">
                <h4 className="font-semibold">{metric.title}</h4>
                <span className="text-xs text-muted-foreground">{metric.key}</span>
              </div>

              <p
                className={fragment ? "agri-number text-base text-muted-foreground" : "agri-number text-3xl"}
              >
                {available ? mean.toFixed(3) : "—"}
              </p>

              <p className="text-xs text-muted-foreground">
                {text("Usable coverage", "பயன்படக்கூடிய பரப்பு")}: {percent(stat?.valid_coverage)}
              </p>

              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-(--data-3)"
                  style={{ width: `${Math.max(0, Math.min(100, (stat?.valid_coverage ?? 0) * 100))}%` }}
                />
              </div>

              {available ? (
                <p className="text-sm">{metric.meaning}</p>
              ) : (
                <p className="text-sm">{text("Insufficient usable data.", "போதுமான தரவு இல்லை.")}</p>
              )}

              {available && stat.valid_coverage >= 0.5 && age !== null && age <= 30 && (
                <div className="rounded-lg bg-muted/60 p-3 text-sm">
                  <strong>{text("Field check", "களச் சோதனை")}</strong>
                  <p className="mt-1">{metric.action}</p>
                </div>
              )}

              {available && stat.valid_coverage < 0.5 && (
                <p className="text-sm text-muted-foreground">
                  {evidenceGrade(stat.valid_coverage, stat.valid_pixels) === "insufficient"
                    ? text(
                        "Almost none of the field was seen. This number describes a fragment, not the field.",
                        "வயலின் மிகச் சிறிய பகுதி மட்டுமே தெரிந்தது. இந்த எண் அந்தத் துண்டை மட்டும் குறிக்கும்; முழு வயலை அல்ல.",
                      )
                    : text(
                        "Limited coverage. Avoid conclusions about the whole field.",
                        "குறைந்த பரப்பு. முழு வயலைப் பற்றிய முடிவுகளைத் தவிர்க்கவும்.",
                      )}
                </p>
              )}
            </article>
          );
        })}
      </div>

      <p className="text-sm text-muted-foreground">
        {text(
          "NDMI and NDBI come from the same two bands with the sign reversed, so one is always the negative of the other. When both change, that is one piece of evidence, not two.",
          "NDMI, NDBI இரண்டும் ஒரே இரு பட்டைகளிலிருந்து, குறி மட்டும் மாற்றிக் கணக்கிடப்படுகின்றன; ஒன்று எப்போதும் மற்றதன் எதிர்மறை. இரண்டும் மாறினால் அது ஒரே ஆதாரம்; இரண்டு அல்ல.",
        )}
      </p>
      <p className="text-sm text-muted-foreground">
        {text(
          "These are satellite-derived indices, not disease diagnoses or irrigation prescriptions. Coverage describes usable pixels, not measurement accuracy.",
          "இவை செயற்கைக்கோள் குறியீடுகள் மட்டுமே. நோய் கண்டறிதல் அல்லது நீர்ப்பாசன பரிந்துரை அல்ல. பயன்படக்கூடிய பரப்பு அளவீட்டின் துல்லியத்தைக் குறிக்காது.",
        )}
      </p>
    </section>
  );
}
