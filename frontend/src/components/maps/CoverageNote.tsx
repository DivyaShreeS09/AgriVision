import { useLanguage } from "@/components/providers/Language";
import { evidenceGrade } from "./zoneReading";
import type { Preview } from "./satellitePreview";

/** Says how much of the field stands behind the numbers, before anyone reads the numbers. */
export default function CoverageNote({ scene }: { scene: Preview }) {
  const { text } = useLanguage();
  const ndvi = scene.indices.NDVI,
    grade = evidenceGrade(ndvi?.valid_coverage, ndvi?.valid_pixels),
    share = (ndvi?.valid_coverage ?? 0) * 100,
    seen = share > 0 && share < 10 ? share.toFixed(1) : share.toFixed(0),
    pixels = ndvi?.valid_pixels ?? 0;
  const label = {
    adequate: text("Enough of the field was seen", "வயலின் போதுமான பகுதி தெரிந்தது"),
    limited: text("Limited view", "வரம்புக்குட்பட்ட காட்சி"),
    insufficient: text("Too little to go on", "முடிவு சொல்லப் போதாது"),
  }[grade];
  return (
    <p className="vision-coverage" data-grade={grade}>
      <strong>{label}.</strong>{" "}
      {text(
        `This image shows ${seen}% of the field (${pixels} ${pixels === 1 ? "pixel" : "pixels, each"} ${scene.resolution_m} m wide).`,
        `இந்தப் படம் வயலின் ${seen}% பகுதியைக் காட்டுகிறது (${pixels === 1 ? "ஒரே படப்புள்ளி;" : `${pixels} படப்புள்ளிகள்; ஒவ்வொன்றும்`} ${scene.resolution_m} மீ அகலம்).`,
      )}{" "}
      {grade === "adequate"
        ? text(
            "Pixels on the edge also take in neighbouring land.",
            "ஓரத்திலுள்ள படப்புள்ளிகளில் பக்கத்து நிலமும் கலந்திருக்கும்.",
          )
        : grade === "limited"
          ? text(
              "Its averages may not hold for the whole field. They are left out of trends and comparisons.",
              "இதன் சராசரி முழு வயலுக்கும் பொருந்தாமல் இருக்கலாம். போக்குகளிலும் ஒப்பீடுகளிலும் இது சேர்க்கப்படவில்லை.",
            )
          : text(
              "Its numbers describe a small fragment. Do not read them as the state of the field; choose another date.",
              "இதன் எண்கள் ஒரு சிறு துண்டை மட்டுமே குறிக்கும். வயலின் நிலையாகக் கொள்ள வேண்டாம்; வேறு தேதியைத் தேர்ந்தெடுக்கவும்.",
            )}
    </p>
  );
}
