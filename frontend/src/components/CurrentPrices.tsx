"use client";
import { districtLabel } from "@/services/districts";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { commonCrops as common, cropInTamil } from "@/services/crops";
import { useLanguage } from "@/components/providers/Language";
import { translateScientific } from "@/services/scientificMessages";
import { Message, fieldClass } from "@/components/ui/Workspace";
import DataTableRegion from "@/components/ui/DataTableRegion";
import { marketLabel, useDay } from "./FieldFindings";
import type { Farm } from "@/services/types";
type Row = {
  district: string;
  official_district: string;
  market: string;
  commodity: string;
  variety: string;
  grade: string;
  observed_date: string;
  modal_inr_per_kg: number;
  min_inr_per_kg: number;
  max_inr_per_kg: number;
};
type Prices = {
  status: string;
  reason?: string;
  mode?: string;
  source?: string;
  records?: Row[];
  next_offset?: number | null;
};
// A rice field sells unmilled paddy.
const sold = (farm: Farm) => {
  const crop = farm.cropType?.trim();
  return crop && /^(rice|அரிசி)$/i.test(crop) ? "Paddy" : crop;
};
const kind = (row: Row) => row.variety + " · " + row.grade;
const daysOld = (date: string) =>
  Math.floor(
    (Date.parse(new Date(Date.now() + 19800000).toISOString().slice(0, 10)) - Date.parse(date)) / 86400000,
  );

/** Reported prices for the farmer's own crop, newest day only, one variety and grade at a time, with room for a trip cost. */
export default function CurrentPrices({ farms }: { farms: Farm[] | null }) {
  const { text, language } = useLanguage(),
    day = useDay();
  const own = [...new Set((farms ?? []).map(sold).filter(Boolean))];
  const [chosen, setChosen] = useState(""),
    [variety, setVariety] = useState(""),
    [quantity, setQuantity] = useState(""),
    [trips, setTrips] = useState<Record<string, string>>({}),
    [all, setAll] = useState(false);
  const crop = chosen || own[0] || (farms ? "Paddy" : "");
  const prices = useApi<Prices>(
    crop
      ? "/intelligence/commodity/prices?" + new URLSearchParams({ state: "Tamil Nadu", commodity: crop })
      : null,
  );
  const latest = (prices.data?.records ?? []).reduce(
    (a, r) => (r.observed_date > a ? r.observed_date : a),
    "",
  );
  const today = (prices.data?.records ?? []).filter((r) => r.observed_date === latest);
  const kinds = [
    ...new Map(today.map((r) => [kind(r), today.filter((x) => kind(x) === kind(r)).length])).entries(),
  ]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
  const home = new Set(
    (farms ?? []).filter((f) => sold(f) === crop).map((f) => f.district?.trim().toLowerCase()),
  );
  const nearby = (r: Row) => home.has(r.official_district.toLowerCase());
  // Open on what the farmer's own district traded that day, when it reported anything.
  const active = kinds.includes(variety)
    ? variety
    : (kinds.find((k) => today.some((r) => kind(r) === k && nearby(r))) ?? kinds[0]);
  const kg = Number(quantity) > 0 ? Number(quantity) : 0;
  const id = (r: Row) => r.market + "|" + r.district;
  const left = (r: Row) => kg * r.modal_inr_per_kg - (Number(trips[id(r)]) || 0);
  const rows = today
    .filter((r) => kind(r) === active)
    .sort(
      (a, b) =>
        Number(nearby(b)) - Number(nearby(a)) ||
        (kg ? left(b) - left(a) : b.modal_inr_per_kg - a.modal_inr_per_kg),
    );
  const near = rows.filter(nearby),
    best = rows[0],
    middle = [...rows].sort((a, b) => a.modal_inr_per_kg - b.modal_inr_per_kg)[Math.floor(rows.length / 2)];
  const money = (v: number, d = 2) =>
      "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }),
    age = latest ? daysOld(latest) : 0;
  const label = (name: string) => text(name, cropInTamil(name));
  return (
    <section className="current-prices" id="current-prices" aria-labelledby="current-prices-title">
      <header>
        <h2 id="current-prices-title">{text("What markets are paying", "சந்தைகள் தரும் விலை")}</h2>
        <label>
          {text("Crop", "பயிர்")}
          <select
            className={fieldClass}
            value={crop}
            onChange={(e) => {
              setChosen(e.target.value);
              setVariety("");
              setTrips({});
              setAll(false);
            }}
          >
            {[
              ...new Set([
                ...own,
                ...common
                  .map((c) => c[0])
                  .filter((c) => !own.some((o) => o.toLowerCase() === c.toLowerCase())),
              ]),
            ].map((name) => (
              <option key={name} value={name}>
                {label(name)}
              </option>
            ))}
          </select>
        </label>
        {kinds.length > 1 && (
          <label>
            {text("Variety and grade", "ரகமும் தரமும்")}
            <select className={fieldClass} value={active} onChange={(e) => setVariety(e.target.value)}>
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        )}
      </header>
      <Message loading={prices.loading} error={prices.error} />
      {prices.data && !rows.length && (
        <p>
          {text(
            `No Tamil Nadu market has a current report for ${crop}. Markets report only on days the crop is traded.`,
            `${label(crop)} பயிருக்குத் தமிழ்நாட்டுச் சந்தைகளின் தற்போதைய அறிக்கை இல்லை. பயிர் விற்பனையாகும் நாட்களில் மட்டுமே சந்தைகள் அறிக்கை அளிக்கும்.`,
          )}
        </p>
      )}
      {best && (
        <>
          <p className="current-prices-lead">
            {text(
              `On ${day(latest)}, ${rows.length} market${rows.length === 1 ? "" : "s"} reported this variety and grade. The middle price was ${money(middle.modal_inr_per_kg)} per kg.`,
              `${day(latest)} அன்று இந்த ரகம், தரத்துக்கு ${rows.length} சந்தைகள் அறிக்கை அளித்தன. நடுவிலை கிலோவுக்கு ${money(middle.modal_inr_per_kg)}.`,
            )}{" "}
            {!!near.length &&
              text(
                `In your district the best was ${money(Math.max(...near.map((r) => r.modal_inr_per_kg)))}.`,
                `உங்கள் மாவட்டத்தில் அதிகபட்சம் ${money(Math.max(...near.map((r) => r.modal_inr_per_kg)))}.`,
              )}
            {age > 3 && (
              <strong> {text(`This report is ${age} days old.`, `இந்த அறிக்கை ${age} நாட்கள் பழையது.`)}</strong>
            )}
          </p>
          <label className="current-prices-quantity">
            {text(
              "How many kg will you sell? Then enter your trip cost for a market.",
              "எத்தனை கிலோ விற்பீர்கள்? பிறகு சந்தைக்கான பயணச் செலவை உள்ளிடவும்.",
            )}
            <input
              className={fieldClass}
              type="number"
              min={1}
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <DataTableRegion label={text("Latest reported prices by market", "சந்தை வாரியாகச் சமீபத்திய விலைகள்")}>
            <table className="w-full">
              <thead>
                <tr>
                  <th>{text("Market", "சந்தை")}</th>
                  <th>{text("Usual price per kg", "கிலோ வழக்கமான விலை")}</th>
                  {!!kg && (
                    <>
                      <th>{text("Your trip cost (₹)", "உங்கள் பயணச் செலவு (₹)")}</th>
                      <th>{text("Left after the trip", "பயணச் செலவு போக மீதி")}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {(all ? rows : rows.slice(0, 8)).map((r) => (
                  <tr key={id(r)}>
                    <th scope="row">
                      {marketLabel(r.market)}
                      <small>
                        {districtLabel(language, r.official_district)}
                        {" · "}
                        {nearby(r)
                          ? text("your district", "உங்கள் மாவட்டம்")
                          : text("another district", "வேறு மாவட்டம்")}
                      </small>
                    </th>
                    <td>
                      <strong>{money(r.modal_inr_per_kg)}</strong>
                      {r.min_inr_per_kg < r.max_inr_per_kg && (
                        <small>
                          {text("range", "வரம்பு")} {money(r.min_inr_per_kg)} – {money(r.max_inr_per_kg)}
                        </small>
                      )}
                    </td>
                    {!!kg && (
                      <>
                        <td>
                          <input
                            className={fieldClass}
                            type="number"
                            min={0}
                            inputMode="decimal"
                            aria-label={text(`Trip cost to ${r.market}`, `${r.market} பயணச் செலவு`)}
                            value={trips[id(r)] ?? ""}
                            onChange={(e) => setTrips((t) => ({ ...t, [id(r)]: e.target.value }))}
                          />
                        </td>
                        <td>
                          {trips[id(r)] ? (
                            <strong>{money(left(r), 0)}</strong>
                          ) : (
                            <small>
                              {text("Before trip:", "பயணத்துக்கு முன்:")} {money(kg * r.modal_inr_per_kg, 0)}
                            </small>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableRegion>
          {rows.length > 8 && !all && (
            <button type="button" className="vision-text-action" onClick={() => setAll(true)}>
              {text(`Show all ${rows.length} markets`, `${rows.length} சந்தைகளையும் காட்டு`)}
            </button>
          )}
          <p>
            <small>
              {text(
                "Reported wholesale prices, not offers to buy. Unloading, fees and spoilage are not included. Call the market before you travel.",
                "இவை அறிவிக்கப்பட்ட மொத்த விலைகள்; வாங்கும் உறுதி அல்ல. இறக்குக் கூலி, கட்டணம், சேதம் சேர்க்கப்படவில்லை. பயணிக்கும் முன் சந்தையில் விசாரிக்கவும்.",
              )}{" "}
              {prices.data?.source && translateScientific(language, prices.data.source)}
              {prices.data?.next_offset != null && (
                <>
                  {" "}
                  ·{" "}
                  {text(
                    "First 100 reports shown; more exist in the detailed search.",
                    "முதல் 100 அறிக்கைகள்; மேலும் விரிவான தேடலில் உள்ளன.",
                  )}
                </>
              )}
            </small>
          </p>
        </>
      )}
    </section>
  );
}
