"use client";
import { useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { fieldClass } from "@/components/ui/Workspace";

export type MarketRow = {
  market: string;
  district: string;
  variety: string;
  grade: string;
  modal_price_per_kg: number;
  min_price_per_kg: number;
  max_price_per_kg: number;
};

export default function MarketTransportComparison({
  rows,
  reportDate,
  crop,
}: {
  rows: MarketRow[];
  reportDate: string;
  crop?: string;
}) {
  const { text } = useLanguage();
  const [quantity, setQuantity] = useState("");
  const [costs, setCosts] = useState<Record<string, string>>({});
  const amount = Number(quantity);
  const money = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });
  return (
    <details className="mt-3 space-y-3">
      <summary className="cursor-pointer font-semibold">
        {text("Compare proceeds after transport", "போக்குவரத்துச் செலவுக்குப் பிந்தைய வருவாயை ஒப்பிடு")}
      </summary>
      <p className="text-sm">
        {[crop, rows[0].variety, rows[0].grade, reportDate].filter(Boolean).join(" · ")}
      </p>
      <p className="text-sm">
        {text(
          "Use the same sale quantity and your own trip cost for each market. Estimates use the dated modal price and exclude other costs.",
          "ஒவ்வொரு சந்தைக்கும் ஒரே விற்பனை அளவையும் உங்கள் பயணச் செலவையும் உள்ளிடுங்கள். அறிக்கைத் தேதியின் பொதுவான விலை பயன்படுத்தப்படுகிறது. பிற செலவுகள் சேர்க்கப்படவில்லை.",
        )}
      </p>
      <label className="block">
        {text("Available sale quantity (kg)", "விற்பனைக்குக் கிடைக்கும் அளவு (கிலோ)")}
        <input
          className={fieldClass}
          type="number"
          min={0}
          max={1e9}
          step={0.01}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
        />
      </label>
      <ul className="space-y-3">
        {rows.map((row, index) => {
          const key = JSON.stringify([row.district, row.market, index]);
          const cost = costs[key] ?? "";
          const value = Number(cost);
          return (
            <li key={key}>
              <label className="block">
                {row.market} · {text("Trip cost (INR)", "பயணச் செலவு (ரூபாய்)")}
                <input
                  className={fieldClass}
                  type="number"
                  min={0}
                  max={1e9}
                  step={0.01}
                  value={cost}
                  onChange={(event) => {
                    const next = event.target.value;
                    setCosts((previous) => ({ ...previous, [key]: next }));
                  }}
                />
              </label>
              {amount > 0 && amount <= 1e9 && cost !== "" && value >= 0 && value <= 1e9 && (
                <p role="status">
                  {text("Illustrative proceeds after transport", "போக்குவரத்துக்குப் பிந்தைய எடுத்துக்காட்டு வருவாய்")}{" "}
                  · {money.format(amount * row.modal_price_per_kg - value)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
