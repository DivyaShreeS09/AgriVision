"use client";

import { useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { Panel, quietActionClass, fieldClass } from "@/components/ui/Workspace";

type Reference = {
  label: string;
  window: string;
  months: number[];
  lastDay?: number;
  duration: [number, number];
  monthsDuration?: boolean;
  floweringDay?: number;
  area: string;
  source: string;
  districts?: string[];
  tamilLabel?: string;
  tamilWindow?: string;
  tamilArea?: string;
};
const rice =
  "https://agritech.tnau.ac.in/agriculture/agri_cropproduction_cereal_rice_wetseededpudled_season.html";
const barnyardMillet: Omit<Reference, "label" | "tamilLabel" | "window" | "tamilWindow" | "months"> = {
  duration: [95, 95],
  districts: [
    "salem",
    "namakkal",
    "dharmapuri",
    "krishnagiri",
    "coimbatore",
    "tiruchirappalli",
    "perambalur",
    "karur",
    "pudukkottai",
    "madurai",
    "dindigul",
    "theni",
    "ramanathapuram",
    "tirunelveli",
    "thoothukudi",
  ],
  area: "Tamil Nadu growing districts listed by TNAU",
  tamilArea: "தமிழ்நாடு வேளாண்மைப் பல்கலைக்கழகம் பட்டியலிட்ட சாகுபடி மாவட்டங்கள்",
  source: "https://www.agritech.tnau.ac.in/agriculture/millets_kudiraivali.html",
};
const seasons: Record<string, Reference> = {
  samba: {
    label: "Rice Samba (Ponmani)",
    window: "1–30 August",
    months: [8],
    lastDay: 30,
    duration: [160, 165],
    area: "Tamil Nadu wet direct-seeded rice",
    source: rice,
  },
  kuruvai: {
    label: "Rice Kuruvai (ADT 43, 45, 53 or CO 51, 54, 55)",
    window: "1–10 June",
    months: [6],
    lastDay: 10,
    duration: [105, 110],
    area: "Tamil Nadu wet direct-seeded rice",
    source: rice,
  },
  maize: {
    label: "Maize (rainfed COH(M) 11)",
    window: "September–October",
    months: [9, 10],
    duration: [100, 105],
    area: "Tamil Nadu rainfed Puratassi season",
    source: "https://agritech.tnau.ac.in/agriculture/agri_maize_Characteristics_hybrids.html",
  },
  groundnut: {
    label: "Groundnut (rainfed VRI 6)",
    window: "June–July",
    months: [6, 7],
    duration: [100, 105],
    area: "Tamil Nadu rainfed growing tracts",
    source: "https://agritech.tnau.ac.in/crop_improvement/variety_released/TNAU%20vtys_%202007.pdf#page=7",
  },
  ragi: {
    label: "Ragi (rainfed CO (Ra) 14)",
    window: "June–July",
    months: [6, 7],
    duration: [105, 110],
    floweringDay: 72,
    area: "Tamil Nadu except Kanniyakumari and the Nilgiris",
    source: "https://www.agritech.tnau.ac.in/agriculture/agri_seasonandvarieties_ragi.html",
  },
  bajra: {
    label: "Bajra (rainfed CO (Cu) 9)",
    window: "June–July",
    months: [6, 7],
    duration: [80, 85],
    area: "Tamil Nadu rainfed pearl millet tracts",
    source: "https://www.agritech.tnau.ac.in/agriculture/agri_seasonandvarieties_cumbu.html",
  },
  sugarcane: {
    label: "Sugarcane (main season Co 86032)",
    window: "December–May",
    months: [12, 1, 2, 3, 4, 5],
    duration: [10, 12],
    monthsDuration: true,
    area: "Tamil Nadu main-season planted cane",
    source: "https://agritech.tnau.ac.in/agriculture/sugarcrops_sugarcane.html",
  },
  cotton: {
    label: "Cotton (rice fallow)",
    window: "February–March",
    months: [2, 3],
    duration: [125, 135],
    area: "Thanjavur, Tiruvarur, Nagapattinam, Cuddalore, Villupuram and parts of Tiruchirappalli, Perambalur and Karur",
    source: "https://agritech.tnau.ac.in/agriculture/agri_seasonandvarieties_cotton.html",
  },
  blackgram: {
    label: "Blackgram (rabi MDU 1)",
    window: "September–October",
    months: [9, 10],
    duration: [70, 75],
    area: "Tamil Nadu except the Nilgiris, Kanniyakumari, Thanjavur and Tiruvarur",
    source: "https://agritech.tnau.ac.in/pdf/2014/Blackgram.pdf#page=1",
  },
  sesame: {
    label: "Sesame (rainfed TMV 7, Anippattam)",
    tamilLabel: "எள் (மானாவாரி TMV 7, ஆனிப்பட்டம்)",
    window: "June–July",
    tamilWindow: "ஜூன்–ஜூலை",
    months: [6, 7],
    duration: [80, 85],
    districts: ["coimbatore", "tiruppur", "erode", "dindigul"],
    area: "Rainfed western zone: Coimbatore, Tiruppur, Erode and Dindigul",
    tamilArea: "மானாவாரி மேற்கு மண்டலம்: கோயம்புத்தூர், திருப்பூர், ஈரோடு மற்றும் திண்டுக்கல்",
    source: "https://agritech.tnau.ac.in/agriculture/agri_seasonandvarieties_gingelly.html",
  },
  barnyardRainfed: {
    ...barnyardMillet,
    label: "Barnyard millet, rainfed CO (KV) 2",
    tamilLabel: "குதிரைவாலி, மானாவாரி CO (KV) 2",
    window: "September–October",
    tamilWindow: "செப்டம்பர்–அக்டோபர்",
    months: [9, 10],
  },
  barnyardIrrigated: {
    ...barnyardMillet,
    label: "Barnyard millet, irrigated CO (KV) 2",
    tamilLabel: "குதிரைவாலி, பாசன CO (KV) 2",
    window: "February–March",
    tamilWindow: "பிப்ரவரி–மார்ச்",
    months: [2, 3],
  },
};
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

function shiftDate(date: Date, amount: number, months = false) {
  const result = new Date(date);
  if (months) {
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + amount);
    const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  } else {
    result.setUTCDate(result.getUTCDate() + amount);
  }
  return result;
}

export default function CropCalendar({
  crop,
  district,
  canLoadWeather,
  loadWeather,
}: {
  crop: string;
  district?: string;
  canLoadWeather: boolean;
  loadWeather: (start: string, end: string) => void;
}) {
  const { text } = useLanguage();

  const normalizedCrop = crop.trim().toLowerCase();

  const cropReferences: Record<string, string[]> = {
    rice: ["samba", "kuruvai"],
    paddy: ["samba", "kuruvai"],
    maize: ["maize"],
    corn: ["maize"],
    groundnut: ["groundnut"],
    peanut: ["groundnut"],
    ragi: ["ragi"],
    "finger millet": ["ragi"],
    bajra: ["bajra"],
    "pearl millet": ["bajra"],
    sugarcane: ["sugarcane"],
    cotton: ["cotton"],
    blackgram: ["blackgram"],
    "black gram": ["blackgram"],
    sesame: ["sesame"],
    gingelly: ["sesame"],
    "barnyard millet": ["barnyardRainfed", "barnyardIrrigated"],
    kudiraivali: ["barnyardRainfed", "barnyardIrrigated"],
    குதிரைவாலி: ["barnyardRainfed", "barnyardIrrigated"],
  };

  const allowed = (
    Object.hasOwn(cropReferences, normalizedCrop) ? cropReferences[normalizedCrop] : []
  ).filter(
    (key) =>
      !seasons[key].districts || seasons[key].districts?.includes(district?.trim().toLowerCase() || ""),
  );

  const [selectedSeason, setSeason] = useState("");
  const season = allowed.includes(selectedSeason) ? selectedSeason : allowed[0];
  const [sowing, setSowing] = useState("");
  const reference = seasons[season];

  if (!reference) {
    return (
      <Panel>
        <h2 className="text-xl font-semibold">
          {text("Tamil Nadu crop calendars", "தமிழ்நாடு பயிர் கால அட்டவணை")}
        </h2>
        <p className="mt-2 font-medium">{crop}</p>
        <p className="mt-2">
          {text(
            "No matching published crop calendar is currently available.",
            "இந்தப் பயிருக்கு பொருந்தும் வெளியிடப்பட்ட கால அட்டவணை தற்போது இல்லை.",
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          {text(
            "Use crop water planning with a confirmed crop profile where supported.",
            "ஆதரிக்கப்படும் பயிர்களுக்கு உறுதிப்படுத்தப்பட்ட பயிர் விவரங்களுடன் நீர் திட்டமிடலைப் பயன்படுத்தவும்.",
          )}
        </p>
      </Panel>
    );
  }
  const date = sowing ? new Date(`${sowing}T00:00:00Z`) : null;
  const inWindow =
    date &&
    reference.months.includes(date.getUTCMonth() + 1) &&
    date.getUTCDate() <= (reference.lastDay ?? 31);
  const yesterday = shiftDate(new Date(), -1).toISOString().slice(0, 10);
  const lastWeatherDay =
    date && inWindow && sowing <= yesterday ? shiftDate(date, 89).toISOString().slice(0, 10) : null;

  return (
    <Panel>
      <h2 className="text-xl font-semibold">
        {text("Tamil Nadu crop calendars", "தமிழ்நாடு பயிர் கால அட்டவணை")}
      </h2>
      <p>
        {text(
          "Choose a reference that matches your crop, planting method and region.",
          "உங்கள் பயிர், விதைப்பு முறை மற்றும் பகுதிக்குப் பொருந்தும் குறிப்பைத் தேர்ந்தெடுக்கவும்.",
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          {text("Season and variety", "பருவமும் ரகமும்")}
          <select value={season} onChange={(event) => setSeason(event.target.value)} className={fieldClass}>
            {Object.entries(seasons)
              .filter(([key]) => allowed.includes(key))
              .map(([key, item]) => (
                <option key={key} value={key}>
                  {text(item.label, item.tamilLabel || item.label)}
                </option>
              ))}
          </select>
        </label>
        <label>
          {text("Your sowing date", "உங்கள் விதைப்பு நாள்")}
          <input
            type="date"
            value={sowing}
            onChange={(event) => setSowing(event.target.value)}
            className={fieldClass}
          />
        </label>
      </div>
      <p>
        {text(reference.area, reference.tamilArea || reference.area)}.{" "}
        {text("Reference sowing window", "குறிப்பு விதைப்புக் காலம்")}{" "}
        {text(reference.window, reference.tamilWindow || reference.window)}.{" "}
        {text("Published crop duration", "வெளியிடப்பட்ட பயிர்க் காலம்")}{" "}
        {[...new Set(reference.duration)].join("–")}{" "}
        {reference.monthsDuration ? text("months", "மாதங்கள்") : text("days", "நாட்கள்")}.
      </p>
      {date && (
        <p role="status">
          {inWindow
            ? `${text("Calendar maturity estimate", "கால அட்டவணை முதிர்வு மதிப்பீடு")} ${dateFormat.format(shiftDate(date, reference.duration[0], reference.monthsDuration))} ${text("to", "முதல்")} ${dateFormat.format(shiftDate(date, reference.duration[1], reference.monthsDuration))}.`
            : text(
                "Maturity estimate unavailable for this sowing date. It is outside the published window.",
                "இந்த விதைப்பு நாள் வெளியிடப்பட்ட காலத்திற்கு வெளியே உள்ளது. முதிர்வு மதிப்பீடு கிடைக்கவில்லை.",
              )}
        </p>
      )}
      {date && inWindow && reference.floweringDay && (
        <p>
          {text("Calendar reference for 50% flowering", "50% பூக்கும் நிலைக்கான அட்டவணைக் குறிப்பு")}{" "}
          {dateFormat.format(shiftDate(date, reference.floweringDay))}.
        </p>
      )}
      {lastWeatherDay && (
        <button
          type="button"
          className={quietActionClass}
          disabled={!canLoadWeather}
          onClick={() => loadWeather(sowing, lastWeatherDay < yesterday ? lastWeatherDay : yesterday)}
        >
          {text(
            "Retrieve up to 90 days of modeled weather from sowing",
            "விதைப்பிலிருந்து 90 நாட்கள் வரை மாதிரி வானிலையைப் பெறுங்கள்",
          )}
        </button>
      )}
      <p className="text-sm text-muted-foreground">
        {text(
          "Field conditions and weather can shift maturity. Confirm the crop stage in the field before scheduling harvest.",
          "வயல் நிலையும் வானிலையும் முதிர்வுக் காலத்தை மாற்றலாம். அறுவடைக்கு முன் வயலில் பயிர் நிலையைச் சரிபார்க்கவும்.",
        )}
      </p>
      <a className="text-sm underline" href={reference.source}>
        {text("Tamil Nadu Agricultural University reference", "தமிழ்நாடு வேளாண்மைப் பல்கலைக்கழகக் குறிப்பு")}
      </a>
    </Panel>
  );
}
