"use client";

import { useState } from "react";
import Image from "next/image";
import { useLanguage } from "@/components/providers/Language";
import forecast from "@/data/archived-forecast.json";
import markets from "@/data/landing-markets.json";
import s from "@/app/landing.module.css";

// Sentinel-2 Collection 1 Level-2A over farmland in Thanjavur district, clipped from the 10 m bands.
// Field figures come from the app's own processing of the outlined boundary on its 20 m grid.
const scenes = [
  { date: "2026-09-26", mean: 0.46, low: 0.19, high: 0.71 },
  { date: "2026-11-30", mean: 0.61, low: 0.39, high: 0.77 },
];
const outline = "43.58,59.95 57.32,60.06 55.99,45.74 43.62,45.64";

export default function LandingEvidence({ kind }: { kind: "earth" | "weather" | "market" }) {
  return (
    <section className={s.evidence}>
      {kind === "earth" ? <Satellite /> : kind === "weather" ? <Forecast /> : <Markets />}
    </section>
  );
}

function useDates() {
  const { language } = useLanguage();
  const locale = language === "ta" ? "ta-IN" : "en-IN";
  return (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", ...options }).format(new Date(value));
}

function Satellite() {
  const { text } = useLanguage();
  const format = useDates();
  const [layer, setLayer] = useState<"natural" | "ndvi">("natural");
  const number = (value: number) => value.toFixed(2);
  return (
    <>
      <h4>{text("Farmland in Thanjavur, two dates", "தஞ்சாவூர் வேளாண் நிலம், இரு தேதிகள்")}</h4>
      <div role="group" aria-label={text("Image layer", "பட அடுக்கு")} className={s.choices}>
        <button type="button" aria-pressed={layer === "natural"} onClick={() => setLayer("natural")}>
          {text("Natural colour", "இயற்கை நிறம்")}
        </button>
        <button type="button" aria-pressed={layer === "ndvi"} onClick={() => setLayer("ndvi")}>
          {text("Green cover (NDVI)", "பசுமை அளவு (NDVI)")}
        </button>
      </div>
      <div className={s.rasterPair}>
        {scenes.map(({ date, mean, low, high }) => {
          const day = format(date, { day: "numeric", month: "long", year: "numeric" });
          return (
            <figure key={date}>
              <div>
                <Image
                  unoptimized
                  src={`/field-preview/${layer}-${date}.webp`}
                  width={318}
                  height={201}
                  alt={
                    layer === "natural"
                      ? text(`Natural colour satellite image, ${day}`, `இயற்கை நிறச் செயற்கைக்கோள் படம், ${day}`)
                      : text(`Green cover satellite image, ${day}`, `பசுமை அளவுச் செயற்கைக்கோள் படம், ${day}`)
                  }
                />
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <polygon points={outline} />
                </svg>
              </div>
              <figcaption>
                <strong>{day}</strong>
                <span>
                  {text("Outlined field, average NDVI", "எல்லையிட்ட வயலின் சராசரி NDVI")} {number(mean)}
                </span>
                <span>
                  {text("Most pixels between", "பெரும்பாலான படப்புள்ளிகள்")} {number(low)}–{number(high)}
                </span>
              </figcaption>
            </figure>
          );
        })}
      </div>
      {layer === "ndvi" && (
        <div className={s.legend}>
          <i aria-hidden="true" />
          <span>0.0 {text("Bare or built", "வெற்று நிலம், கட்டடம்")}</span>
          <span>0.9 {text("Dense green", "அடர்ந்த பசுமை")}</span>
        </div>
      )}
      <p>
        {text(
          "In September many plots show bare soil. By 30 November green cover had closed over most of them, while a block north of the outlined field stayed pale. That difference tells you where to walk first. It cannot tell you the cause.",
          "செப்டம்பரில் பல வயல்களில் வெற்று மண் தெரிகிறது. நவம்பர் 30-க்குள் பெரும்பாலானவை பசுமையாக மூடப்பட்டன; எல்லையிட்ட வயலுக்கு வடக்கே ஒரு பகுதி வெளிர் நிறத்திலேயே இருந்தது. முதலில் எங்கு நடந்து பார்க்க வேண்டும் என்பதை இது காட்டுகிறது; காரணத்தைக் காட்டாது.",
        )}
      </p>
      <p className={s.fine}>
        {text(
          "About 3.2 × 2 km, 10 m pixels, same colour range on both dates. The field was 100% cloud-free on both (291 pixels, 20 m grid).",
          "சுமார் 3.2 × 2 கி.மீ., 10 மீ படப்புள்ளிகள், இரு தேதிகளுக்கும் ஒரே நிற வரம்பு. இரு நாட்களிலும் வயல் முழுவதும் மேகமின்றி இருந்தது (291 படப்புள்ளிகள், 20 மீ கட்டம்).",
        )}{" "}
        <a href="https://cds.climate.copernicus.eu/licences/ec-sentinel">
          Contains modified Copernicus Sentinel data 2026
        </a>
      </p>
    </>
  );
}

function Forecast() {
  const { text } = useLanguage();
  const format = useDates();
  const total = (key: "rain" | "et0") => forecast.days.reduce((sum, day) => sum + day[key], 0).toFixed(0);
  const most = Math.max(...forecast.days.map((day) => Math.max(day.rain, day.et0)));
  const retrieved = format(forecast.retrieved, { dateStyle: "long", timeStyle: "short" });
  return (
    <>
      <h4>{text(`${forecast.place[0]}, seven-day forecast`, `${forecast.place[1]}, ஏழு நாள் முன்னறிவிப்பு`)}</h4>
      <p>
        <strong className={s.stamp}>{text("Saved example", "சேமித்த எடுத்துக்காட்டு")}</strong>{" "}
        {text(
          `Retrieved ${retrieved}. The app fetches a current forecast for your own field.`,
          `பெறப்பட்ட நேரம் ${retrieved}. உங்கள் வயலுக்கான நடப்பு முன்னறிவிப்பைச் செயலி பெறும்.`,
        )}
      </p>
      <table className={s.conditionTable}>
        <thead>
          <tr>
            <th scope="col">{text("Day", "நாள்")}</th>
            <th scope="col">°C</th>
            <th scope="col">{text("Rain, mm", "மழை, மி.மீ.")}</th>
            <th scope="col">{text("Water loss, mm", "நீர் இழப்பு, மி.மீ.")}</th>
          </tr>
        </thead>
        <tbody>
          {forecast.days.map((day) => (
            <tr key={day.date}>
              <th scope="row">{format(day.date, { weekday: "short", day: "numeric", month: "short" })}</th>
              <td>
                {day.low.toFixed(0)}–{day.high.toFixed(0)}
              </td>
              {(["rain", "et0"] as const).map((key) => (
                <td key={key} data-measure={key}>
                  {day[key].toFixed(1)}
                  <i aria-hidden="true" style={{ width: `${(100 * day[key]) / most}%` }} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {text(
          `About ${total("rain")} mm of rain against ${total("et0")} mm of reference water loss. A week like this is a reason to check standing water and soil moisture before deciding on irrigation.`,
          `சுமார் ${total("rain")} மி.மீ. மழை; குறிப்பு நீர் இழப்பு ${total("et0")} மி.மீ. இத்தகைய வாரத்தில் பாசனத்தை முடிவு செய்யும் முன் தேங்கிய நீரையும் மண் ஈரத்தையும் சரிபார்க்க வேண்டும்.`,
        )}
      </p>
      <p className={s.fine}>
        {text("Model forecast, not a measurement.", "இது மாதிரி முன்னறிவிப்பு; அளவீடு அல்ல.")}{" "}
        <a href="https://open-meteo.com/">Open-Meteo.com, CC BY 4.0</a>
      </p>
    </>
  );
}

const amount = (value: string) =>
  value !== "" && Number(value) >= 0 && Number(value) <= 1e7 ? Number(value) : null;

function Markets() {
  const { text, language } = useLanguage();
  const format = useDates();
  const local = language === "ta" ? 1 : 0;
  const [crop, setCrop] = useState(0);
  const [quantity, setQuantity] = useState("10");
  const [selling, setSelling] = useState("");
  const [transport, setTransport] = useState(["", "", ""]);
  const money = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });
  // Every crop compares three markets of one kind for the same month.
  const uzhavar = markets.crops[crop].markets[0].type === "uzhavar";
  const quintals = amount(quantity);
  const rows = markets.crops[crop].markets.map((market, index) => {
    const travel = amount(transport[index]);
    return {
      ...market,
      travel,
      net: quintals ? market.price * quintals - (travel ?? 0) - (amount(selling) ?? 0) : null,
    };
  });
  const complete = rows.every((row) => row.travel !== null && row.net !== null);
  const best = complete ? Math.max(...rows.map((row) => row.net!)) : null;
  return (
    <>
      <h4>{text("Which market leaves you more?", "எந்தச் சந்தையில் கையில் அதிகம் மிஞ்சும்?")}</h4>
      <div className={s.inputs}>
        <label>
          {text("Crop", "விளைபொருள்")}
          <select
            value={crop}
            onChange={(event) => {
              setCrop(Number(event.target.value));
              setTransport(["", "", ""]);
            }}
          >
            {markets.crops.map((item, index) => (
              <option key={item.id} value={index}>
                {item.name[local]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text("Quintals (100 kg)", "குவிண்டால் (100 கிலோ)")}
          <input
            type="number"
            min={0.1}
            max={10000}
            step="any"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </label>
        <label>
          {text("Selling costs, ₹", "விற்பனைச் செலவு, ₹")}
          <input
            type="number"
            min={0}
            step="any"
            placeholder="0"
            value={selling}
            onChange={(event) => setSelling(event.target.value)}
          />
        </label>
      </div>
      <ul className={s.options} aria-live="polite">
        {rows.map((row, index) => (
          <li key={row.name[0]} data-best={best !== null && row.net === best}>
            <div>
              <strong>
                {row.name[local]}, {row.district[local]}
              </strong>
              <span>
                {money.format(row.price)}/{text("quintal", "குவிண்டால்")} ·{" "}
                {text(`${row.days} days of reports`, `${row.days} நாள் அறிக்கைகள்`)}
              </span>
            </div>
            <label>
              {text("Transport, ₹", "போக்குவரத்து, ₹")}
              <input
                type="number"
                min={0}
                step="any"
                value={transport[index]}
                onChange={(event) =>
                  setTransport(transport.map((value, i) => (i === index ? event.target.value : value)))
                }
              />
            </label>
            <p>
              <strong>{row.net === null ? "—" : money.format(row.net)}</strong>
              <span>
                {row.travel === null
                  ? text("before transport", "போக்குவரத்துக்கு முன்")
                  : best !== null && row.net === best
                    ? text("highest estimate", "அதிக மதிப்பீடு")
                    : text("estimated net", "மதிப்பிட்ட நிகரம்")}
              </span>
            </p>
          </li>
        ))}
      </ul>
      <p>
        {complete
          ? text(
              "This ranks your own costs against past prices. Confirm today's price, variety and grade with the market before you travel.",
              "இது பழைய விலைகளுடன் உங்கள் செலவை ஒப்பிடுகிறது. புறப்படும் முன் இன்றைய விலை, ரகம், தரத்தைச் சந்தையில் உறுதி செய்யுங்கள்.",
            )
          : text(
              "Enter transport for all three markets to compare what remains.",
              "மிஞ்சும் தொகையை ஒப்பிட மூன்று சந்தைகளுக்கும் போக்குவரத்துச் செலவை உள்ளிடவும்.",
            )}
      </p>
      <p className={s.fine}>
        {text(
          `Median reported price, ${format(markets.month + "-15", { month: "long", year: "numeric" })}. ${uzhavar ? "All three are farmers' markets (Uzhavar Sandhai)." : "All three are regulated markets."} This archive ends on 28 September 2026 and does not record grade. The app also checks for newer reports.`,
          `${format(markets.month + "-15", { month: "long", year: "numeric" })} மாத அறிக்கை விலைகளின் இடைநிலை. ${uzhavar ? "மூன்றும் உழவர் சந்தைகள்." : "மூன்றும் ஒழுங்குமுறை விற்பனைக் கூடங்கள்."} இந்தத் தொகுப்பு 28 செப்டம்பர் 2026 உடன் முடிகிறது; தரம் பதிவாகவில்லை. புதிய அறிக்கைகளையும் செயலி தேடும்.`,
        )}{" "}
        <a href="https://www.data.gov.in/godl">{text("Government open data", "அரசு திறந்த தரவு")}</a>
      </p>
    </>
  );
}
