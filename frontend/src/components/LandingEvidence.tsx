"use client";

import { useState } from "react";
import Image from "next/image";
import { useLanguage } from "@/components/providers/Language";
import s from "@/app/landing.module.css";

// Quality-screened GHCN-Daily observations from Chennai station IN020040900.
const temperatures = [
  [21, 27.6, 37.8],
  [22, 26.6, 37.8],
  [23, 25.8, 37.3],
  [24, 25.4, 38.3],
  [25, 26.6, 38.7],
  [26, 26.1, 36.8],
  [27, 25.7, 36.7],
];

export default function LandingEvidence({ kind }: { kind: "earth" | "weather" | "market" }) {
  const { text, language } = useLanguage();
  const [single, setSingle] = useState(false);
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const net =
    price !== "" &&
    cost !== "" &&
    Number(price) >= 0 &&
    Number(price) <= 1000000 &&
    Number(cost) >= 0 &&
    Number(cost) <= 1000000
      ? Number(price) - Number(cost)
      : null;
  const money = new Intl.NumberFormat(language === "ta" ? "ta-IN" : "en-IN", {
    style: "currency",
    currency: "INR",
  });
  return (
    <section className={s.evidence}>
      {kind === "earth" && (
        <>
          <h4>{text("Madurai · archived Sentinel-2 NDVI", "மதுரை · சேமித்த சென்டினல்-2 NDVI")}</h4>
          <div className={s.rasterPair}>
            {(single ? [23] : [18, 23]).map((day) => (
              <figure key={day}>
                <Image
                  unoptimized
                  src={`/field-preview/ndvi-2026-11-${day}.png`}
                  width={12}
                  height={12}
                  alt={text(`NDVI display, ${day} November 2026`, `NDVI காட்சி, ${day} நவம்பர் 2026`)}
                />
                <figcaption>
                  {day} {text("Nov 2026", "நவம்பர் 2026")}
                </figcaption>
              </figure>
            ))}
          </div>
          <button type="button" aria-pressed={!single} onClick={() => setSingle(!single)}>
            {text("Compare two dates", "இரு தேதிகளை ஒப்பிடுக")}
          </button>
          <p>
            {text(
              "20 m processing grid. Same display range. Colour alone does not establish a change in crop condition.",
              "20 மீ செயலாக்கக் கட்டம். ஒரே காட்சி வரம்பு. நிறம் மட்டும் பயிர் நிலை மாற்றத்தை உறுதி செய்யாது.",
            )}
          </p>
          <a href="https://cds.climate.copernicus.eu/licences/ec-sentinel">
            Contains modified Copernicus Sentinel data 2026
          </a>
        </>
      )}
      {kind === "weather" && (
        <>
          <h4>{text("Chennai · observed daily temperature", "சென்னை · பதிவான தினசரி வெப்பநிலை")}</h4>
          <p>
            {text(
              "21–27 April 2024 · historical station sample (°C)",
              "21–27 ஏப்ரல் 2024 · வானிலை நிலையத்தின் பழைய பதிவுகள் (°C)",
            )}
          </p>
          <table className={s.conditionTable}>
            <thead>
              <tr>
                <th scope="col">{text("April", "ஏப்ரல்")}</th>
                <th scope="col">{text("Low", "குறைந்த")}</th>
                <th scope="col">{text("High", "அதிக")}</th>
              </tr>
            </thead>
            <tbody>
              {temperatures.map(([day, low, high]) => (
                <tr key={day}>
                  <th scope="row">{day}</th>
                  <td>{low.toFixed(1)}</td>
                  <td>{high.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <a href="https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily">
            NOAA GHCN-Daily · IN020040900
          </a>
        </>
      )}
      {kind === "market" && (
        <>
          <h4>{text("Compare proceeds after transport", "போக்குவரத்துக்குப் பிந்தைய வருவாய்")}</h4>
          <p>
            {text(
              "Enter two assumptions for one quintal (100 kg). The result is a demonstration.",
              "ஒரு குவிண்டாலுக்கு (100 கிலோ) இரு மதிப்புகளை உள்ளிடவும். முடிவு ஒரு எடுத்துக்காட்டு.",
            )}
          </p>
          <label>
            {text("Asking price (₹/quintal)", "விற்பனை விலை (₹/குவிண்டால்)")}
            <input
              type="number"
              min={0}
              max={1000000}
              step="0.01"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
          <label>
            {text("Transport cost (₹/quintal)", "போக்குவரத்துச் செலவு (₹/குவிண்டால்)")}
            <input
              type="number"
              min={0}
              max={1000000}
              step="0.01"
              value={cost}
              onChange={(event) => setCost(event.target.value)}
            />
          </label>
          <output aria-live="polite">
            {net === null
              ? text("Enter both amounts to calculate proceeds.", "வருவாயைக் கணக்கிட இரு தொகைகளையும் உள்ளிடவும்.")
              : `${text("After transport", "போக்குவரத்துக்குப் பின்")} · ${money.format(net)}`}
          </output>
        </>
      )}
    </section>
  );
}
