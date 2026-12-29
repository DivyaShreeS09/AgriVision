"use client";

import { useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { Panel, fieldClass } from "@/components/ui/Workspace";
import archive from "@/data/tamil-nadu-market.json";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import DataTableRegion from "@/components/ui/DataTableRegion";

const crops: Record<string, string> = {
  banana: "வாழைப்பழம்",
  brinjal: "கத்தரிக்காய்",
  coconut: "தேங்காய்",
  "green-chilli": "பச்சை மிளகாய்",
  groundnut: "நிலக்கடலை",
  maize: "மக்காச்சோளம்",
  onion: "வெங்காயம்",
  "paddy-common": "நெல் (சாதாரணம்)",
  potato: "உருளைக்கிழங்கு",
  ragi: "கேழ்வரகு",
  tomato: "தக்காளி",
  turmeric: "மஞ்சள்",
};
const marketNames: Record<string, [string, string]> = {
  "31-1063": ["அம்மூர் ஒழுங்குமுறை விற்பனைக் கூடம்", "வேலூர்"],
  "31-283": ["மதுரை ஒழுங்குமுறை விற்பனைக் கூடம்", "மதுரை"],
  "31-292": ["உளுந்தூர்பேட்டை ஒழுங்குமுறை விற்பனைக் கூடம்", "விழுப்புரம்"],
};

export default function PaddyArrivals() {
  const { text } = useLanguage();
  const [crop, setCrop] = useState("paddy-common");
  const [month, setMonth] = useState("");
  const [marketId, setMarketId] = useState("");
  const locale = text("en-IN", "ta-IN");
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const price = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const dayLabel = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const date = (value: string) => dayLabel.format(new Date(value));
  const formatMonth = (value: string) => monthLabel.format(new Date(value + "-01"));
  const commodity = archive.commodities.find((item) => item.id === crop)!;
  const chosenMarket = commodity.markets.find((market) => market.id === marketId);
  const markets = chosenMarket ? [chosenMarket] : commodity.markets;
  const months = [...new Set(commodity.markets.flatMap((market) => market.months.map((row) => row.month)))]
    .sort()
    .reverse();
  const activeMonth = months.includes(month) ? month : months[0];
  const series = [...months].reverse().map((month) => {
    const point: Record<string, string | number | null> = { month };
    markets.forEach((market, index) => {
      const row = market.months.find((item) => item.month === month);
      point["price" + index] = row?.medianPrice ?? null;
      point["arrivals" + index] = row?.medianTonnes ?? null;
    });
    return point;
  });
  // Colour belongs to the market, so choosing one market does not repaint it.
  const color = (id: string) =>
    `var(--data-${(commodity.markets.findIndex((market) => market.id === id) % 4) + 1})`;

  function pickMonth(state: { activeLabel?: string | number }) {
    if (state.activeLabel) setMonth(String(state.activeLabel));
  }

  function marketName(market: (typeof markets)[number]) {
    return text(market.market, marketNames[market.id]?.[0] ?? market.market);
  }

  return (
    <Panel id="paddy-arrivals" treatment="record">
      <h2 className="vision-display">
        {text("Historical market arrivals and prices", "சந்தை வரத்து மற்றும் விலை வரலாறு")}
      </h2>
      <p className="vision-tag" data-tone="soon">
        {text("Historical. Last report", "வரலாற்றுத் தரவு. கடைசிப் பதிவு")}{" "}
        <time dateTime={archive.sourceThrough}>{date(archive.sourceThrough)}</time>
      </p>
      <details open className="vision-market-report space-y-3">
        <summary className="min-h-11 cursor-pointer font-semibold">
          {text("Compare arrivals by month", "மாத வாரியாக வரத்தை ஒப்பிடவும்")}
        </summary>
        <div className="vision-arrival-filters">
          <label>
            {text("Archived commodity", "வரலாற்று விளைபொருள்")}
            <select
              className={fieldClass}
              value={crop}
              onChange={(event) => {
                setCrop(event.target.value);
                setMarketId("");
                setMonth("");
              }}
            >
              {archive.commodities.map((item) => (
                <option key={item.id} value={item.id}>
                  {text(item.name, crops[item.id])}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("Archived market", "வரலாற்றுச் சந்தை")}
            <select
              className={fieldClass}
              value={marketId}
              onChange={(event) => setMarketId(event.target.value)}
            >
              <option value="">{text("Compare covered markets", "பதிவுள்ள சந்தைகளை ஒப்பிடவும்")}</option>
              {commodity.markets.map((market) => (
                <option key={market.id} value={market.id}>
                  {marketName(market)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text("Reporting month", "பதிவு மாதம்")}
            <select
              className={fieldClass}
              value={activeMonth}
              onChange={(event) => setMonth(event.target.value)}
            >
              {months.map((value) => (
                <option key={value} value={value}>
                  {formatMonth(value)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ul className="vision-series-key">
          {markets.map((market) => (
            <li key={market.id}>
              <i aria-hidden="true" style={{ background: color(market.id) }} />
              {marketName(market)}
            </li>
          ))}
        </ul>
        <div className="vision-market-charts">
          <figure>
            <figcaption>
              {text("Reported price history", "பதிவான விலை வரலாறு")}{" "}
              <span>{text("INR / quintal", "ரூபாய் / குவிண்டால்")}</span>
            </figcaption>
            <div
              role="img"
              aria-label={text(
                "Monthly median reported prices; exact values in chart source table",
                "மாத இடைநிலைப் பதிவு விலைகள்; துல்லியத் தரவு கீழுள்ள அட்டவணையில்",
              )}
            >
              <ResponsiveContainer width="100%" height={300}>
                <LineChart
                  data={series}
                  onClick={pickMonth}
                  margin={{ top: 12, right: 12, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tickFormatter={formatMonth}
                    minTickGap={55}
                    tick={{ fontSize: 10 }}
                  />
                  <YAxis width={62} tick={{ fontSize: 11 }} />
                  <Tooltip
                    labelFormatter={(value) => formatMonth(String(value))}
                    formatter={(value) =>
                      typeof value === "number" ? price.format(value) : text("Unavailable", "கிடைக்கவில்லை")
                    }
                  />
                  <ReferenceLine x={activeMonth} stroke="currentColor" strokeDasharray="3 3" />
                  {markets.map((market, index) => (
                    <Line
                      key={market.id}
                      dataKey={"price" + index}
                      name={marketName(market)}
                      stroke={color(market.id)}
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </figure>
          <figure>
            <figcaption>
              {text("Reported arrivals by month", "மாத வாரியாகப் பதிவான வரத்து")}{" "}
              <span>{text("Median tonnes / day", "இடைநிலை டன் / நாள்")}</span>
            </figcaption>
            <div
              role="img"
              aria-label={text(
                "Monthly median daily arrivals; missing months remain gaps, exact values below",
                "மாத இடைநிலை தினசரி வரத்து; தரவில்லாத மாதங்கள் இடைவெளிகளாகும், துல்லியத் தரவு கீழே",
              )}
            >
              <ResponsiveContainer width="100%" height={300}>
                <BarChart
                  data={series}
                  onClick={pickMonth}
                  margin={{ top: 12, right: 12, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tickFormatter={formatMonth}
                    minTickGap={55}
                    tick={{ fontSize: 10 }}
                  />
                  <YAxis width={52} tick={{ fontSize: 11 }} />
                  <Tooltip
                    labelFormatter={(value) => formatMonth(String(value))}
                    formatter={(value) =>
                      typeof value === "number"
                        ? number.format(value) + " " + text("tonnes/day", "டன்/நாள்")
                        : text("Unavailable", "கிடைக்கவில்லை")
                    }
                  />
                  <ReferenceLine x={activeMonth} stroke="currentColor" strokeDasharray="3 3" />
                  {markets.map((market, index) => (
                    <Bar
                      key={market.id}
                      dataKey={"arrivals" + index}
                      name={marketName(market)}
                      fill={color(market.id)}
                      radius={[3, 3, 0, 0]}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </figure>
        </div>
        <p className="text-sm">
          {text(
            "Compare reported arrivals and prices for twelve commodities across the markets covered by this archive. The last report is dated",
            "இந்தத் தொகுப்பில் உள்ள சந்தைகளில் பன்னிரண்டு விளைபொருட்களின் பதிவு செய்யப்பட்ட வரத்தையும் விலையையும் ஒப்பிடலாம். கடைசிப் பதிவு நாள்",
          )}{" "}
          <time dateTime={archive.sourceThrough}>{date(archive.sourceThrough)}</time>.
        </p>
        <p className="text-sm text-muted-foreground">
          {text(
            "Points show monthly medians of reported days, not daily observations or forecasts. The vertical guide marks the selected reporting month. Varieties are combined in this archive; compare its source coverage before interpreting differences.",
            "புள்ளிகள் பதிவான நாட்களின் மாத இடைநிலைகள்; தினசரிக் கவனிப்புகளோ முன்னறிவிப்புகளோ அல்ல. செங்குத்துக் கோடு தேர்ந்தெடுத்த பதிவு மாதத்தைக் காட்டும். இத்தொகுப்பில் ரகங்கள் இணைக்கப்பட்டுள்ளன; வேறுபாடுகளை விளக்கும் முன் மூலத் தரவுப் பரப்பைச் சரிபார்க்கவும்.",
          )}
        </p>
        <details>
          <summary className="min-h-11 cursor-pointer font-semibold">
            {text("Chart source table and reporting coverage", "வரைபட மூல அட்டவணையும் பதிவு நாட்களும்")}
          </summary>
          <DataTableRegion
            label={text(
              "Historical price and arrivals chart source",
              "வரலாற்று விலை மற்றும் வரத்து வரைபட மூலத் தரவு",
            )}
          >
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {[
                    text("Month", "மாதம்"),
                    text("Market", "சந்தை"),
                    text("Median price (INR/quintal)", "இடைநிலை விலை (ரூ/குவிண்டால்)"),
                    text("Median arrivals (t/day)", "இடைநிலை வரத்து (டன்/நாள்)"),
                    text("Arrival reporting days", "வரத்து பதிவு நாட்கள்"),
                    text("Price reporting days", "விலை பதிவு நாட்கள்"),
                  ].map((label) => (
                    <th scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {markets.flatMap((market) =>
                  [...market.months].reverse().map((row) => (
                    <tr key={market.id + row.month}>
                      <th scope="row">{formatMonth(row.month)}</th>
                      <td>{marketName(market)}</td>
                      <td>{price.format(row.medianPrice)}</td>
                      <td>
                        {row.medianTonnes == null
                          ? text("Unavailable", "கிடைக்கவில்லை")
                          : number.format(row.medianTonnes)}
                      </td>
                      <td>{row.days}</td>
                      <td>{row.priceDays}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </DataTableRegion>
        </details>
        <dl aria-live="polite" className="vision-market-ticker">
          {markets.map((market) => {
            const row = market.months.find((entry) => entry.month === activeMonth);
            return (
              <div style={{ ["--series" as string]: color(market.id) }} key={market.id}>
                <dt className="font-semibold">{marketName(market)}</dt>
                <dd className="text-sm">
                  {text(market.district, marketNames[market.id]?.[1] ?? market.district)}
                </dd>
                {row?.medianTonnes != null ? (
                  <dd className="mt-2">
                    <strong className="agri-number">
                      {number.format(row.medianTonnes)} {text("tonnes", "டன்")}
                    </strong>
                    <p className="text-sm">
                      {text("Median daily arrivals", "தினசரி வரத்தின் இடைநிலை")} · {number.format(row.days)}{" "}
                      {text("reported days", "பதிவான நாட்கள்")}
                    </p>
                  </dd>
                ) : (
                  <dd className="mt-2 text-sm">
                    {text(
                      "No arrivals reported in this archive for the selected month",
                      "தேர்ந்தெடுத்த மாதத்திற்கான வரத்துப் பதிவு இந்தத் தொகுப்பில் இல்லை",
                    )}
                  </dd>
                )}
                {row && (
                  <dd className="mt-2 text-sm">
                    {text("Median reported price", "பதிவு விலையின் இடைநிலை")} · {price.format(row.medianPrice)}{" "}
                    / {text("quintal", "குவிண்டால்")}
                  </dd>
                )}
              </div>
            );
          })}
        </dl>
        <p className="text-sm">
          {text(
            "Only reported days enter the median. Missing days are unknown. Arrivals measure produce brought to market. Actual sales and traded quantities are not reported. Districts are named as in the source, which still lists some Ranipet markets under Vellore.",
            "பதிவான நாட்கள் மட்டுமே இடைநிலைக் கணக்கில் சேரும். பதிவு இல்லாத நாட்களின் வரத்து தெரியாது. சந்தைக்குக் கொண்டுவரப்பட்ட விளைபொருளின் அளவே வரத்து. உண்மையான விற்பனை மற்றும் பரிவர்த்தனை அளவுகள் இந்த வெளியீட்டில் இல்லை. மாவட்டப் பெயர்கள் மூலப் பதிவில் உள்ளபடியே உள்ளன; சில ராணிப்பேட்டைச் சந்தைகள் அங்கு வேலூரின் கீழ் உள்ளன.",
          )}
        </p>
        <p className="text-sm">
          {text(
            "Published daily representative prices combine reported varieties. Differences can reflect the mix of varieties and reporting days.",
            "வெளியிடப்பட்ட தினசரி பிரதிநிதி விலையில் பதிவு செய்யப்பட்ட பல ரகங்கள் சேர்ந்துள்ளன. ரகங்களின் கலவையும் பதிவு நாட்களும் விலை வேறுபாட்டுக்குக் காரணமாக இருக்கலாம்.",
          )}
        </p>
        {chosenMarket && (
          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer">
              {text("Monthly history for this market", "இந்தச் சந்தையின் மாதாந்திர வரலாறு")}
            </summary>
            <div
              className="max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
              tabIndex={0}
              role="region"
              aria-label={text("Monthly market history table", "மாதாந்திர சந்தை வரலாற்று அட்டவணை")}
            >
              <table className="w-full min-w-72 text-start">
                <caption className="sr-only">{marketName(chosenMarket)}</caption>
                <thead>
                  <tr>
                    <th scope="col" className="text-start">
                      {text("Month", "மாதம்")}
                    </th>
                    <th scope="col" className="text-end">
                      {text("Tonnes/day", "டன்/நாள்")}
                    </th>
                    <th scope="col" className="text-end">
                      {text("Arrival days", "வரத்து நாட்கள்")}
                    </th>
                    <th scope="col" className="text-end">
                      {text("₹/quintal", "₹/குவிண்டால்")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...chosenMarket.months].reverse().map((row) => (
                    <tr key={row.month} className="border-t border-border">
                      <th scope="row" className="py-2 text-start font-normal">
                        {formatMonth(row.month)}
                      </th>
                      <td className="text-end">
                        {row.medianTonnes == null
                          ? text("Unavailable", "இல்லை")
                          : number.format(row.medianTonnes)}
                      </td>
                      <td className="text-end">{number.format(row.days)}</td>
                      <td className="text-end">{price.format(row.medianPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer">
            {text("Source and coverage", "ஆதாரமும் தரவுப் பரப்பும்")}
          </summary>
          <p>
            AGMARKNET (DMI) ·{" "}
            <a className="underline" href={archive.sourceUrl}>
              MandiLens
            </a>{" "}
            ·{" "}
            <a className="underline" href={archive.licenseUrl}>
              Government Open Data License – India
            </a>
          </p>
          <p>
            {text("Downloaded", "பதிவிறங்கிய நாள்")}{" "}
            <time dateTime={archive.retrievedAt}>{date(archive.retrievedAt)}</time> ·{" "}
            {number.format(archive.reportedDays)} {text("market-day reports", "சந்தை நாள் பதிவுகள்")}
          </p>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            {markets.map((market) => (
              <li key={market.id}>
                {marketName(market)} · {date(market.firstDate)} – {date(market.lastDate)} ·{" "}
                {number.format(market.arrivalDays)} {text("arrival reporting days", "வரத்து பதிவான நாட்கள்")} ·{" "}
                {number.format(market.unreportedDays)}{" "}
                {text("unreported days within this span", "இந்தக் காலத்தில் பதிவில்லாத நாட்கள்")}
              </li>
            ))}
          </ul>
        </details>
      </details>
    </Panel>
  );
}
