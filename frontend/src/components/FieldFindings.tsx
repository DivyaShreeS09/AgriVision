"use client";
import { cropInTamil } from "@/services/crops";
import { districtLabel } from "@/services/districts";
import { CircleCheck, Eye, Info, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/components/providers/Language";
import { useExperience } from "@/components/providers/Experience";
import { translateScientific } from "@/services/scientificMessages";
import type { BriefItem } from "@/hooks/useBrief";

type Text = (en: string, ta: string) => string;
type Wording = { title: string; meaning: string; why: string; limits: string; check: string };

/** Turns one finding into words. Every sentence is fixed text around measured values; nothing here is inferred. */
function word(
  { code, values: v }: BriefItem,
  text: Text,
  day: (value: unknown) => string,
  language: "en" | "ta",
): Wording | null {
  const n = (value: unknown, digits = 0) =>
    Number(value).toLocaleString("en-IN", { maximumFractionDigits: digits });
  const money = (value: unknown) => "₹" + n(value, 2);
  const need = v.need != null;
  const model = text(
    "This is a weather model for the area, not a gauge in your field.",
    "இது உங்கள் பகுதிக்கான வானிலை மாதிரி; உங்கள் வயலில் அளந்தது அல்ல.",
  );
  const seen =
    text(
      `${v.clear}% of the field was clear in this image.`,
      `இந்தப் படத்தில் வயலின் ${v.clear}% தெளிவாகத் தெரிந்தது.`,
    ) +
    (Number(v.cloudy)
      ? " " +
        text(
          `Clouds hid the field on ${v.cloudy} later ${Number(v.cloudy) === 1 ? "pass" : "passes"}.`,
          `அதன் பிறகு வந்த ${v.cloudy} பதிவுகளில் மேகம் வயலை மறைத்தது.`,
        )
      : "");
  const greenLimit =
    text(
      "Greenness cannot tell you the cause. Harvest, weeds, water, pests and crop stage all change it.",
      "பசுமை அளவு காரணத்தைச் சொல்லாது. அறுவடை, களை, நீர், பூச்சி, பயிர் நிலை என எதனாலும் இது மாறலாம்.",
    ) +
    " " +
    seen;
  const stageName = v.stage
    ? text(String(v.stage).toLowerCase(), translateScientific(language, String(v.stage)))
    : "";
  const compared =
    Number(v.images) > 2
      ? text(
          `${n(v.images)} clear images in a row show the same direction.`,
          `தொடர்ந்து ${n(v.images)} தெளிவான படங்கள் ஒரே திசையைக் காட்டுகின்றன.`,
        )
      : text(
          "This compares two images. The next clear one will confirm it.",
          "இது இரண்டு படங்களின் ஒப்பீடு. அடுத்த தெளிவான படம் இதை உறுதி செய்யும்.",
        );
  const band =
    {
      dense: text("thick green cover", "அடர்ந்த பசுமை"),
      moderate: text("medium green cover", "நடுத்தர பசுமை"),
      sparse: text("thin green cover", "குறைந்த பசுமை"),
      bare: text("very little green cover", "மிகக் குறைந்த பசுமை"),
    }[String(v.band)] ?? "";
  switch (code) {
    case "heavy_rain":
      return {
        title: text(`Heavy rain likely on ${day(v.date)}`, `${day(v.date)} அன்று கனமழை வாய்ப்பு`),
        meaning: text(
          `About ${n(v.rain)} mm is forecast in one day.`,
          `ஒரே நாளில் சுமார் ${n(v.rain)} மி.மீ. மழை கணிக்கப்பட்டுள்ளது.`,
        ),
        why: text(
          "This much rain can leave water standing around roots and wash away anything newly applied.",
          "இவ்வளவு மழை வேர்ப்பகுதியில் நீரைத் தேக்கி, புதிதாக இட்ட இடுபொருட்களை அடித்துச் செல்லலாம்.",
        ),
        limits:
          model +
          " " +
          text(
            "For official warnings, read the alerts page.",
            "அதிகாரப்பூர்வ எச்சரிக்கைகளுக்கு எச்சரிக்கைப் பக்கத்தைப் பார்க்கவும்.",
          ),
        check: text(
          "Clear the drains and check the low corners of the field before that day.",
          "அந்த நாளுக்கு முன் வடிகால்களைச் சுத்தம் செய்து, வயலின் தாழ்வான மூலைகளைப் பார்க்கவும்.",
        ),
      };
    case "rain_coming":
      return {
        title: text(`Rain expected on ${day(v.date)}`, `${day(v.date)} அன்று மழை எதிர்பார்க்கப்படுகிறது`),
        meaning:
          text(
            `About ${n(v.rain, 1)} mm that day, and ${n(v.total, 1)} mm over the week.`,
            `அன்று சுமார் ${n(v.rain, 1)} மி.மீ., வாரம் முழுவதும் ${n(v.total, 1)} மி.மீ.`,
          ) +
          (need
            ? " " +
              text(
                `Your crop is estimated to use ${n(v.need)} mm in the same week.`,
                `அதே வாரத்தில் உங்கள் பயிருக்கு ${n(v.need)} மி.மீ. நீர் தேவைப்படும் என மதிப்பிடப்படுகிறது.`,
              )
            : ""),
        why: text(
          "Rain may cover part of what the crop needs this week.",
          "இந்த வாரப் பயிர்த் தேவையில் ஒரு பகுதியை மழை ஈடுசெய்யலாம்.",
        ),
        limits: model,
        check: text(
          "Feel the soil at root depth before and after the rain, then decide on watering.",
          "மழைக்கு முன்னும் பின்னும் வேர் ஆழத்தில் மண்ணைத் தொட்டுப் பார்த்து, பிறகு நீர் பாய்ச்சுவதை முடிவு செய்யவும்.",
        ),
      };
    case "dry_week":
      return {
        title: text("A dry week ahead", "வரும் வாரம் வறண்டிருக்கும்"),
        meaning:
          text(
            `Only ${n(v.total, 1)} mm of rain is forecast from ${day(v.from)} to ${day(v.to)}.`,
            `${day(v.from)} முதல் ${day(v.to)} வரை ${n(v.total, 1)} மி.மீ. மழை மட்டுமே கணிக்கப்பட்டுள்ளது.`,
          ) +
          " " +
          (need
            ? text(
                `Your crop is estimated to use ${n(v.need)} mm in that time.`,
                `அந்தக் காலத்தில் உங்கள் பயிருக்கு ${n(v.need)} மி.மீ. நீர் தேவைப்படும் என மதிப்பிடப்படுகிறது.`,
              )
            : text(
                `Sun and wind could draw about ${n(v.loss)} mm from a well-watered field.`,
                `நன்கு நீர் பாய்ச்சிய வயலிலிருந்து வெயிலும் காற்றும் சுமார் ${n(v.loss)} மி.மீ. நீரை இழக்கச் செய்யலாம்.`,
              )),
        why: text(
          "Rain will not replace the water the crop uses, so soil can dry out.",
          "பயிர் பயன்படுத்தும் நீரை மழை ஈடுசெய்யாது; மண் உலரலாம்.",
        ),
        limits:
          model +
          " " +
          text(
            "It does not know how wet your soil is now or what you have irrigated.",
            "உங்கள் மண்ணில் இப்போது உள்ள ஈரமும் நீங்கள் பாய்ச்சிய நீரும் இதற்குத் தெரியாது.",
          ),
        check: text(
          "Dig a little at root depth in two or three places. If it is dry, plan watering for your crop.",
          "இரண்டு மூன்று இடங்களில் வேர் ஆழம் வரை தோண்டிப் பார்க்கவும். மண் உலர்ந்திருந்தால் பயிருக்கேற்ப நீர் பாய்ச்சத் திட்டமிடவும்.",
        ),
      };
    case "hot_day":
      return {
        title: text(`Very hot on ${day(v.date)}`, `${day(v.date)} அன்று கடும் வெப்பம்`),
        meaning: text(`Up to ${n(v.high)} °C is forecast.`, `${n(v.high)} °C வரை வெப்பநிலை கணிக்கப்பட்டுள்ளது.`),
        why: text(
          "Strong heat can wilt young plants, drop flowers and is hard on people working outside.",
          "கடும் வெப்பம் இளம் பயிர்களை வாடச் செய்யலாம், பூக்களை உதிர்க்கலாம்; வெளியில் வேலை செய்வோருக்கும் கடினம்.",
        ),
        limits: model,
        check: text(
          "Look for wilting in the afternoon, and plan field work for the early morning.",
          "பிற்பகலில் பயிர் வாடுகிறதா எனப் பார்த்து, வேலைகளை அதிகாலையில் திட்டமிடவும்.",
        ),
      };
    case "image_old":
      return {
        title: text(
          `Last clear view was ${n(v.age)} days ago`,
          `கடைசியாகத் தெளிவாகத் தெரிந்தது ${n(v.age)} நாட்களுக்கு முன்`,
        ),
        meaning: text(
          `On ${day(v.date)} the field showed ${band}. It may look different now.`,
          `${day(v.date)} அன்று வயலில் ${band} காணப்பட்டது. இப்போது மாறியிருக்கலாம்.`,
        ),
        why: text(
          "An old image should not guide this week's work.",
          "பழைய படத்தை வைத்து இந்த வார வேலையை முடிவு செய்யக் கூடாது.",
        ),
        limits: seen,
        check: text(
          "Walk the field. New images are looked for on their own when the sky clears.",
          "வயலில் நடந்து பார்க்கவும். வானம் தெளிந்ததும் புதிய படங்கள் தாமாகத் தேடப்படும்.",
        ),
      };
    case "greenness_fell":
      return {
        title: text("The field looks less green than before", "வயலின் பசுமை முன்பை விடக் குறைந்துள்ளது"),
        meaning: text(
          `The greenness score went from ${n(v.from, 2)} on ${day(v.since)} to ${n(v.value, 2)} on ${day(v.date)}.`,
          `பசுமை அளவு ${day(v.since)} அன்று ${n(v.from, 2)}; ${day(v.date)} அன்று ${n(v.value, 2)}.`,
        ),
        why: v.harvested
          ? text(
              `You recorded a harvest on ${day(v.harvested)}, which can explain this drop.`,
              `${day(v.harvested)} அன்று அறுவடை பதிவு செய்துள்ளீர்கள்; இந்தக் குறைவுக்கு அது காரணமாக இருக்கலாம்.`,
            )
          : v.stage === "Late-season"
            ? text(
                "By your planting date the crop is in its late season, when leaves normally turn yellow.",
                "உங்கள் நடவுத் தேதிப்படி பயிர் இறுதிப் பருவத்தில் உள்ளது; அப்போது இலைகள் மஞ்சளாவது இயல்பு.",
              )
            : v.stage
              ? text(
                  `By your planting date the crop is in its ${stageName} stage, when it should be gaining or keeping its green. This deserves a visit.`,
                  `உங்கள் நடவுத் தேதிப்படி பயிர் ${stageName} நிலையில் உள்ளது; அப்போது பசுமை கூட வேண்டும் அல்லது நிலைக்க வேண்டும். நேரில் பார்க்கவும்.`,
                )
              : text(
                  "A drop like this is normal near harvest. Earlier in the season it deserves a visit.",
                  "அறுவடை நெருங்கும்போது இது இயல்பு. பருவத்தின் தொடக்கத்தில் என்றால் நேரில் பார்க்க வேண்டும்.",
                ),
        limits: compared + " " + greenLimit,
        check: text(
          "Walk to the palest part of the field and look at leaves, soil moisture and pests.",
          "வயலில் வெளிறிய பகுதிக்குச் சென்று இலை, மண் ஈரம், பூச்சிகளைப் பார்க்கவும்.",
        ),
      };
    case "greenness_rose":
      return {
        title: text("The field is greener than before", "வயலின் பசுமை முன்பை விட அதிகரித்துள்ளது"),
        meaning: text(
          `The greenness score went from ${n(v.from, 2)} on ${day(v.since)} to ${n(v.value, 2)} on ${day(v.date)}.`,
          `பசுமை அளவு ${day(v.since)} அன்று ${n(v.from, 2)}; ${day(v.date)} அன்று ${n(v.value, 2)}.`,
        ),
        why:
          v.stage === "Late-season"
            ? text(
                "By your planting date the crop should be ripening, so new green may be weeds, regrowth or a wrong date.",
                "உங்கள் நடவுத் தேதிப்படி பயிர் முற்ற வேண்டும்; புதிய பசுமை களை, மறுவளர்ச்சி அல்லது தவறான தேதியாக இருக்கலாம்.",
              )
            : text(
                "More green usually means the plants are growing and covering the soil.",
                "பசுமை கூடினால் பொதுவாகப் பயிர் வளர்ந்து மண்ணை மூடுகிறது என்று பொருள்.",
              ),
        limits: compared + " " + greenLimit,
        check: text(
          "Check that the new growth is your crop and not weeds.",
          "புதிய வளர்ச்சி பயிர்தானா, களையா எனப் பார்க்கவும்.",
        ),
      };
    case "greenness": {
      const weak = v.band === "bare" || v.band === "sparse";
      return {
        title: weak
          ? text("Thin green cover in the field", "வயலில் பசுமை குறைவாக உள்ளது")
          : text(`The image showed ${band}`, `படத்தில் ${band} தெரிந்தது`),
        meaning: text(
          `Seen from space on ${day(v.date)}, the field had ${band} (${n(v.value, 2)} on a scale that tops out at 1).`,
          `${day(v.date)} செயற்கைக்கோள் படத்தில் வயலில் ${band} (அளவு ${n(v.value, 2)}; உச்சம் 1).`,
        ),
        why: weak
          ? text(
              "That is expected on bare, newly planted or harvested land. In a growing crop it can mean uneven growth.",
              "வெற்று நிலம், புதிய நடவு, அறுவடை முடிந்த நிலம் ஆகியவற்றில் இது இயல்பு. வளரும் பயிரில் சீரற்ற வளர்ச்சியைக் குறிக்கலாம்.",
            )
          : text(
              "Fields read in this range when leaves cover a good part of the ground. The number cannot tell the crop from weeds, or a healthy plant from a sick one.",
              "இலைகள் நிலத்தின் கணிசமான பகுதியை மூடும்போது வயல்கள் இந்த அளவைக் காட்டும். பயிரையும் களையையும், நலமான செடியையும் நோயுற்ற செடியையும் இந்த எண்ணால் பிரித்துச் சொல்ல முடியாது.",
            ),
        limits: greenLimit,
        check: weak
          ? text(
              "Compare with what is in the field. If a crop is growing, look for gaps and weak patches.",
              "வயலில் உள்ளதோடு ஒப்பிடவும். பயிர் இருந்தால் இடைவெளிகளையும் பலவீனமான பகுதிகளையும் பார்க்கவும்.",
            )
          : text(
              "Keep your usual rounds. Look at any corner that seems different from the rest.",
              "வழக்கம்போல் வயலைச் சுற்றிப் பார்க்கவும். மற்ற இடங்களிலிருந்து மாறுபட்ட மூலையைக் கவனிக்கவும்.",
            ),
      };
    }
    case "leaf_moisture_fell":
      return {
        title: text("Leaves may be holding less water", "இலைகளில் நீர் குறைந்திருக்கலாம்"),
        meaning: text(
          `The leaf moisture score went from ${n(v.from, 2)} on ${day(v.since)} to ${n(v.value, 2)} on ${day(v.date)}.`,
          `இலை ஈரப்பத அளவு ${day(v.since)} அன்று ${n(v.from, 2)}; ${day(v.date)} அன்று ${n(v.value, 2)}.`,
        ),
        why: text(
          "Plants short of water can show this, and so can a crop that is ripening.",
          "நீர் குறைந்த பயிரிலும் இது காணப்படலாம்; முற்றும் பயிரிலும் காணப்படலாம்.",
        ),
        limits: text("This is not a soil moisture measurement.", "இது மண் ஈரப்பத அளவீடு அல்ல."),
        check: text(
          "Feel the soil at root depth and look for wilting in the afternoon.",
          "வேர் ஆழத்தில் மண்ணைத் தொட்டுப் பார்த்து, பிற்பகலில் வாடல் உள்ளதா எனக் கவனிக்கவும்.",
        ),
      };
    case "image_missing":
      return {
        title: text("No clear satellite view yet", "தெளிவான செயற்கைக்கோள் படம் இன்னும் இல்லை"),
        meaning: text(
          "No recent image shows enough of this field.",
          "இந்த வயலைப் போதுமான அளவு காட்டும் சமீபத்திய படம் இல்லை.",
        ),
        why: text(
          "Clouds often hide fields for weeks in the monsoon.",
          "பருவமழைக் காலத்தில் மேகம் வாரக்கணக்கில் வயலை மறைக்கலாம்.",
        ),
        limits: text(
          "Very small fields may never have a usable image.",
          "மிகச் சிறிய வயல்களுக்குப் பயன்படும் படம் கிடைக்காமலே போகலாம்.",
        ),
        check: text("Rely on your own field visits for now.", "இப்போதைக்கு நேரில் வயலைப் பார்த்து முடிவு செய்யவும்."),
      };
    case "crop_stage":
      return {
        title: text(`Crop stage: ${v.stage}`, `பயிர் நிலை: ${translateScientific(language, String(v.stage))}`),
        meaning: text(
          `Day ${n(v.day)} since planting on ${day(v.planted)}. This stage should last until about ${day(v.until)}.`,
          `${day(v.planted)} அன்று நட்டதிலிருந்து ${n(v.day)} ஆம் நாள். இந்த நிலை சுமார் ${day(v.until)} வரை நீடிக்கலாம்.`,
        ),
        why: text(
          "Water need and what to look for change with the stage.",
          "நிலைக்கேற்ப நீர்த் தேவையும் கவனிக்க வேண்டியவையும் மாறும்.",
        ),
        limits: text(
          "Counted from the dates you entered, not seen in the field.",
          "நீங்கள் உள்ளிட்ட தேதிகளிலிருந்து கணக்கிடப்பட்டது; வயலில் பார்த்தது அல்ல.",
        ),
        check: text(
          "If the crop looks ahead or behind this, the dates in crop planning need correcting.",
          "பயிர் முன்னதாகவோ பின்தங்கியோ இருந்தால் பயிர்த் திட்டத்தில் தேதிகளைத் திருத்தவும்.",
        ),
      };
    case "planting_missing":
      if (v.planted)
        return {
          title: text("Confirm your crop's stages", "பயிர் நிலைகளை உறுதிசெய்யவும்"),
          meaning: text(
            `Planting is recorded on ${day(v.planted)}. The length of each stage is still needed for the crop stage and weekly water need.`,
            `${day(v.planted)} அன்று நடவு பதிவாகியுள்ளது. பயிர் நிலையையும் வாராந்திர நீர்த் தேவையையும் கணக்கிட ஒவ்வொரு நிலையின் காலமும் தேவை.`,
          ),
          why: text(
            "The same weather means different things for a seedling and a ripening crop.",
            "ஒரே வானிலை நாற்றுக்கும் முற்றும் பயிருக்கும் வெவ்வேறு பொருள் தரும்.",
          ),
          limits: "",
          check: text(
            "Open field monitoring, choose crop planning and confirm the stage lengths.",
            "வயல் கண்காணிப்பைத் திறந்து, பயிர்த் திட்டமிடலில் நிலைகளின் காலத்தை உறுதிசெய்யவும்.",
          ),
        };
      return {
        title: text("Add your planting date", "நடவுத் தேதியைச் சேர்க்கவும்"),
        meaning: text(
          "Without it, the crop stage and weekly water need cannot be worked out.",
          "அது இல்லாமல் பயிர் நிலையையும் வாராந்திர நீர்த் தேவையையும் கணக்கிட முடியாது.",
        ),
        why: text(
          "The same weather means different things for a seedling and a ripening crop.",
          "ஒரே வானிலை நாற்றுக்கும் முற்றும் பயிருக்கும் வெவ்வேறு பொருள் தரும்.",
        ),
        limits: "",
        check: text(
          "Open field monitoring, choose crop planning and enter the date.",
          "வயல் கண்காணிப்பைத் திறந்து, பயிர்த் திட்டமிடலில் தேதியை உள்ளிடவும்.",
        ),
      };
    case "market_price": {
      const other = v.elsewhere as { market: string; district: string; price: number } | null,
        age = Number(v.age);
      return {
        title: text(
          `${money(v.price)} per kg at ${marketLabel(v.market)}`,
          `${marketLabel(v.market)}: கிலோ ${money(v.price)}`,
        ),
        meaning:
          text(
            `Most common price for ${v.paddy ? "unmilled paddy, " : ""}${v.variety} variety, ${v.grade} grade, reported on ${day(v.date)}. ${v.markets === 1 ? "Prices there" : `${n(v.markets)} nearby markets`} ranged from ${money(v.low)} to ${money(v.high)}.`,
            `${day(v.date)} அறிக்கையில் ${v.paddy ? "உமியுள்ள நெல், " : ""}${v.variety} ரகம், ${v.grade} தரத்தின் பொதுவான விலை. ${v.markets === 1 ? "அச்சந்தையில்" : `அருகிலுள்ள ${n(v.markets)} சந்தைகளில்`} ${money(v.low)} முதல் ${money(v.high)} வரை.`,
          ) +
          (other && other.price > Number(v.price)
            ? " " +
              text(
                `The highest elsewhere for the same grade that day was ${money(other.price)} at ${marketLabel(other.market)}, ${other.district}.`,
                `அதே நாளில் அதே தரத்துக்குப் பிற மாவட்டங்களில் அதிகபட்சம் ${marketLabel(other.market)}, ${districtLabel("ta", other.district)}: ${money(other.price)}.`,
              )
            : ""),
        why:
          text(
            "A higher price far away only helps if it covers transport and loss on the way.",
            "தொலைவில் உள்ள அதிக விலை, போக்குவரத்துச் செலவையும் வழி இழப்பையும் ஈடுசெய்தால் மட்டுமே பயன்.",
          ) +
          (age > 3
            ? " " + text(`This report is ${n(age)} days old.`, `இந்த அறிக்கை ${n(age)} நாட்கள் பழையது.`)
            : ""),
        limits: text(
          "A reported market price, not an offer to buy.",
          "இது அறிவிக்கப்பட்ட சந்தை விலை; வாங்கும் உறுதி அல்ல.",
        ),
        check: text(
          "Call the market before you load, and compare after your own trip cost.",
          "சரக்கு ஏற்றும் முன் சந்தையில் விசாரித்து, உங்கள் பயணச் செலவைக் கழித்து ஒப்பிடவும்.",
        ),
      };
    }
    case "market_missing": {
      const other = v.other as {
        market: string;
        district: string;
        price: number;
        date: string;
        variety: string;
      } | null;
      return {
        title: text("No price reported in your district", "உங்கள் மாவட்டத்தில் விலை அறிக்கை இல்லை"),
        meaning: other
          ? text(
              `The latest report is ${money(other.price)} per kg for ${other.variety} at ${marketLabel(other.market)}, ${other.district}, on ${day(other.date)}.`,
              `சமீபத்திய அறிக்கை: ${marketLabel(other.market)}, ${districtLabel("ta", other.district)}, ${other.variety}, கிலோ ${money(other.price)}, ${day(other.date)}.`,
            )
          : text(
              `No recent Tamil Nadu report matches ${v.crop || "this crop"}.`,
              `${v.crop ? cropInTamil(String(v.crop)) + " பயிருக்குப்" : "இந்தப் பயிருக்குப்"} பொருந்தும் சமீபத்திய தமிழ்நாட்டு அறிக்கை இல்லை.`,
            ),
        why: text(
          "Markets report only on days when the crop is traded.",
          "பயிர் விற்பனையாகும் நாட்களில் மட்டுமே சந்தைகள் அறிக்கை அளிக்கின்றன.",
        ),
        limits: text(
          "Another district's price may not apply to you.",
          "வேறு மாவட்ட விலை உங்களுக்குப் பொருந்தாமல் இருக்கலாம்.",
        ),
        check: text(
          "Ask your nearest market or cooperative for today's price.",
          "இன்றைய விலையை அருகிலுள்ள சந்தை அல்லது கூட்டுறவுச் சங்கத்தில் கேட்கவும்.",
        ),
      };
    }
    case "soil_estimate": {
      const ph = Number(v.ph);
      return {
        title:
          ph < 6
            ? text("Soil is probably on the acid side", "மண் அமிலத் தன்மை கொண்டதாக இருக்கலாம்")
            : ph > 7.8
              ? text("Soil is probably on the alkaline side", "மண் காரத் தன்மை கொண்டதாக இருக்கலாம்")
              : text("Soil pH is probably near neutral", "மண்ணின் pH நடுநிலைக்கு அருகில் இருக்கலாம்"),
        meaning:
          text(`Estimated pH ${n(ph, 1)}`, `மதிப்பிட்ட pH ${n(ph, 1)}`) +
          (v.low != null && v.high != null
            ? text(
                ` (likely between ${n(v.low, 1)} and ${n(v.high, 1)})`,
                ` (${n(v.low, 1)} முதல் ${n(v.high, 1)} வரை இருக்கலாம்)`,
              )
            : "") +
          (v.texture
            ? text(
                `, ${String(v.texture).toLowerCase()}`,
                `, ${translateScientific(language, String(v.texture).toLowerCase())}`,
              )
            : "") +
          ".",
        why: text(
          "Soil pH affects which nutrients the crop can take up.",
          "பயிர் எந்தச் சத்துகளை எடுக்க முடியும் என்பதை மண்ணின் pH பாதிக்கிறது.",
        ),
        limits: text(
          "Read from a world soil map with 250 m squares. It is not a test of your soil.",
          "250 மீட்டர் கட்டங்கள் கொண்ட உலக மண் வரைபடத்திலிருந்து எடுக்கப்பட்டது. இது உங்கள் மண் பரிசோதனை அல்ல.",
        ),
        check: text(
          "Get a soil test before spending on fertiliser, and add the result in crop planning.",
          "உரத்துக்குச் செலவிடும் முன் மண் பரிசோதனை செய்து, முடிவைப் பயிர்த் திட்டத்தில் சேர்க்கவும்.",
        ),
      };
    }
    case "soil_test": {
      const ph = Number(v.ph);
      return {
        title: text(`Your soil test: pH ${n(ph, 1)}`, `உங்கள் மண் பரிசோதனை: pH ${n(ph, 1)}`),
        meaning:
          ph < 6
            ? text("That is on the acid side.", "இது அமிலத் தன்மை கொண்டது.")
            : ph > 7.8
              ? text("That is on the alkaline side.", "இது காரத் தன்மை கொண்டது.")
              : text("That is near neutral.", "இது நடுநிலைக்கு அருகில் உள்ளது."),
        why: text(
          "Soil pH affects which nutrients the crop can take up.",
          "பயிர் எந்தச் சத்துகளை எடுக்க முடியும் என்பதை மண்ணின் pH பாதிக்கிறது.",
        ),
        limits: text(
          "This is the laboratory result you entered. It describes the sampled spot on the sampling date.",
          "இது நீங்கள் பதிவு செய்த ஆய்வக முடிவு. மாதிரி எடுத்த இடத்தையும் நாளையும் மட்டுமே குறிக்கிறது.",
        ),
        check: text(
          "Open crop planning to see the fertiliser guidance based on this test.",
          "இந்தப் பரிசோதனையின் அடிப்படையிலான உர வழிகாட்டலைப் பயிர்த் திட்டத்தில் பாருங்கள்.",
        ),
      };
    }
    case "soil_missing":
      return {
        title: text("No soil estimate for this spot", "இந்த இடத்துக்கு மண் மதிப்பீடு இல்லை"),
        meaning: text(
          "The world soil map has no usable value here, or did not answer.",
          "உலக மண் வரைபடத்தில் இங்கு பயன்படும் மதிப்பு இல்லை, அல்லது பதில் வரவில்லை.",
        ),
        why: text("A soil test is better in any case.", "எப்படியும் மண் பரிசோதனையே சிறந்தது."),
        limits: "",
        check: text(
          "Ask your nearest soil testing laboratory for a test.",
          "அருகிலுள்ள மண் பரிசோதனை நிலையத்தில் பரிசோதனை செய்யவும்.",
        ),
      };
    default:
      return null;
  }
}

const toneIcon = { act: TriangleAlert, watch: Eye, ok: CircleCheck, info: Info };
export function useDay() {
  const { language } = useLanguage();
  return (value: unknown, weekday = false) => {
    const date = new Date(String(value));
    if (Number.isNaN(+date)) return "—";
    return new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
      ...(weekday ? { weekday: "short" } : {}),
      day: "numeric",
      month: "short",
      ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
      timeZone: "Asia/Kolkata",
    }).format(date);
  };
}

/** Market names arrive as "Anna nagar(Uzhavar Sandhi )". */
export const marketLabel = (name: unknown) =>
  String(name ?? "")
    .replace(/\s*\(\s*/g, " (")
    .replace(/\s+\)/g, ")")
    .trim();

/** What was found, why it matters and what to look at. Farmers see the sentence and the check; the rest opens on request. */
export default function FieldFindings({
  items,
  headingLevel = 3,
}: {
  items: BriefItem[];
  headingLevel?: 3 | 4;
}) {
  const { text, language } = useLanguage(),
    mode = useExperience(),
    day = useDay(),
    Heading = `h${headingLevel}` as "h3" | "h4";
  const label = {
    act: text("Needs a look", "பார்க்க வேண்டும்"),
    watch: text("Keep in mind", "கவனத்தில் கொள்ளவும்"),
    ok: text("Seen in the image", "படத்தில் தெரிந்தது"),
    info: text("Good to know", "தகவல்"),
  };
  return (
    <ul className="field-findings">
      {items.map((item) => {
        const words = word(item, text, (value) => day(value), language);
        if (!words) return null;
        const Icon = toneIcon[item.tone];
        return (
          <li key={item.code} data-tone={item.tone}>
            <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
            <div>
              {(item.tone !== "info" || mode === "professional") && (
                <p className="field-finding-tone">{label[item.tone]}</p>
              )}
              <Heading>{words.title}</Heading>
              <p>{words.meaning}</p>
              <p className="field-finding-check">
                <strong>{text("Check:", "செய்ய வேண்டியது:")}</strong> {words.check}
              </p>
              <details open={mode === "professional" || undefined}>
                <summary>
                  {text("Why this matters and how sure it is", "இது ஏன் முக்கியம், எவ்வளவு உறுதியானது")}
                </summary>
                <p>{words.why}</p>
                {words.limits && <p>{words.limits}</p>}
                {item.source && (
                  <p>
                    <small>
                      {text("Source", "ஆதாரம்")}: {translateScientific(language, item.source)}
                      {item.date && <> · {day(item.date)}</>}
                    </small>
                  </p>
                )}
              </details>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
