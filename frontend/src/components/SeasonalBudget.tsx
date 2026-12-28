"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLanguage } from "@/components/providers/Language";
import { Panel, Message, actionClass, fieldClass } from "@/components/ui/Workspace";
import { backendApi, errorMessage } from "@/services/api";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const unitPrice = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});
const budgetFields = [
  {
    name: "quantity",
    label: "Expected sale quantity (kg)",
    ta: "எதிர்பார்க்கும் விற்பனை அளவு (கிலோ)",
    step: 0.01,
  },
  { name: "price", label: "Illustrative price (INR/kg)", ta: "எடுத்துக்காட்டு விலை (ரூபாய்/கிலோ)", step: 0.01 },
  { name: "production", label: "Production expenses (INR)", ta: "உற்பத்திச் செலவு (ரூபாய்)", step: 0.01 },
  {
    name: "selling",
    label: "Transport and selling expenses (INR)",
    ta: "போக்குவரத்து மற்றும் விற்பனைச் செலவு (ரூபாய்)",
    step: 0.01,
  },
];
const costNames = [
  ["production", "Production", "உற்பத்தி"],
  ["selling", "Transport and selling", "போக்குவரத்து, விற்பனை"],
  ["labor", "Additional labor", "கூடுதல் தொழிலாளர்"],
  ["irrigation", "Additional irrigation", "கூடுதல் பாசனம்"],
] as const;
const planningFields = [
  { name: "area", label: "Cultivated area (ha)", ta: "சாகுபடி பரப்பளவு (ஹெக்டேர்)", max: 1_000_000 },
  {
    name: "labor",
    label: "Additional labor expenses (INR)",
    ta: "கூடுதல் தொழிலாளர் செலவு (ரூபாய்)",
    max: 1_000_000_000,
  },
  {
    name: "irrigation",
    label: "Additional irrigation expenses (INR)",
    ta: "கூடுதல் பாசனச் செலவு (ரூபாய்)",
    max: 1_000_000_000,
  },
  {
    name: "quantityChange",
    label: "Scenario change in sale quantity (%)",
    ta: "சூழல் விற்பனை அளவு மாற்றம் (%)",
    max: 100,
  },
  {
    name: "priceChange",
    label: "Scenario change in sale price (%)",
    ta: "சூழல் விற்பனை விலை மாற்றம் (%)",
    max: 100,
  },
  { name: "costChange", label: "Scenario change in expenses (%)", ta: "சூழல் செலவு மாற்றம் (%)", max: 100 },
];

type MarketReference = {
  market: string;
  variety: string;
  grade: string;
  price: number;
  date: string;
  source: string;
};
type FarmContext = {
  id: string;
  name: string;
  crop: string;
  area?: number | null;
  variety?: string | null;
  plantingDate?: string;
  references: MarketReference[];
};

export default function SeasonalBudget({ farm }: { farm?: FarmContext }) {
  const { text } = useLanguage();
  const [reference, setReference] = useState("");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const selected = reference === "" ? undefined : farm?.references[Number(reference)];
  const [budget, setBudget] = useState<{
    revenue: number;
    costs: number;
    parts: { name: (typeof costNames)[number][0]; value: number }[];
    quantity: number;
    price: number;
    area: number;
    quantityChange: number;
    priceChange: number;
    costChange: number;
    id: string;
    reference?: MarketReference;
  } | null>(null);
  const marginRange = budget
    ? [
        {
          name: text("Conservative", "குறைவான மதிப்பீடு"),
          value:
            budget.revenue * (1 - budget.quantityChange) * (1 - budget.priceChange) -
            budget.costs * (1 + budget.costChange),
        },
        { name: text("Reference", "கொடுத்த மதிப்பீடு"), value: budget.revenue - budget.costs },
        {
          name: text("Favorable", "சாதகமான மதிப்பீடு"),
          value:
            budget.revenue * (1 + budget.quantityChange) * (1 + budget.priceChange) -
            budget.costs * (1 - budget.costChange),
        },
      ]
    : [];
  const breakEven = budget && budget.price > 0 && budget.costs > 0 ? budget.costs / budget.price : null;
  const reach = budget && breakEven ? Math.max(breakEven, budget.quantity) * 1.25 : 0;
  const sales =
    budget && breakEven
      ? [0, breakEven, budget.quantity, reach]
          .sort((a, b) => a - b)
          .map((kg) => ({ kg, proceeds: kg * budget.price, expenses: budget.costs }))
      : [];
  const marginScale = Math.max(1, ...marginRange.map((row) => Math.abs(row.value)));
  async function saveForReview() {
    if (!farm || !budget) return;
    setSaving(true);
    setError("");
    try {
      await backendApi.post("/intelligence/" + farm.id + "/twin/notes", {
        id: budget.id,
        kind: "planning",
        text: [
          "Educational scenario",
          budget.area > 0 ? `Area ${budget.area} ha` : "",
          `Assumed sales ${budget.quantity} kg at INR ${budget.price}/kg`,
          `Entered costs INR ${budget.costs.toFixed(2)}`,
          `Reference gross margin INR ${(budget.revenue - budget.costs).toFixed(2)}`,
          `Quantity / price / cost ranges ±${(budget.quantityChange * 100).toFixed(2)}% / ±${(budget.priceChange * 100).toFixed(2)}% / ±${(budget.costChange * 100).toFixed(2)}%`,
          budget.reference
            ? `${budget.reference.source} · ${budget.reference.market} · ${budget.reference.variety} · ${budget.reference.grade} · ${budget.reference.date}`
            : "Price entered by farmer",
        ]
          .filter(Boolean)
          .join(" · ")
          .slice(0, 500),
      });
      setSaved(true);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div id="seasonal-budget" className="scroll-mt-24">
      <Panel>
        <h2 id="season-budget" className="text-xl font-semibold scroll-mt-24">
          {farm
            ? text("Farm profitability scenarios", "வயல் இலாபச் சூழல்கள்")
            : text("Seasonal farm budget exercise", "பருவ வரவு செலவுப் பயிற்சி")}
        </h2>
        {farm && <p>{[farm.name, farm.crop, farm.variety, farm.plantingDate].filter(Boolean).join(" · ")}</p>}
        <p>
          {text(
            "Enter assumptions for one harvest. The exercise assumes expenses are paid before harvest and proceeds arrive at harvest.",
            "ஒரு அறுவடைக்கான அனுமானங்களை உள்ளிடுங்கள். செலவுகள் முன்பும் வருவாய் அறுவடையின்போதும் கிடைப்பதாகக் கணக்கிடப்படுகிறது.",
          )}
        </p>
        {farm && (
          <p className="text-sm">
            {text(
              "The mapped area can be edited. Your figures stay in this tab until you explicitly save a private planning note.",
              "வரைபடப் பரப்பைத் திருத்தலாம். தனிப்பட்ட திட்டமிடல் குறிப்பைச் சேமிக்கும் வரை மதிப்புகள் இந்தத் தாவலிலேயே இருக்கும்.",
            )}
          </p>
        )}
        {farm && !farm.references.length && (
          <p>
            {text(
              "No compatible dated market price is available. Enter your own price assumption.",
              "பொருந்தும் தேதியிட்ட சந்தை விலை இல்லை. உங்கள் விலை அனுமானத்தை உள்ளிடுங்கள்.",
            )}
          </p>
        )}
        <form
          className="grid gap-4 sm:grid-cols-2"
          onChange={() => {
            setBudget(null);
            setSaved(false);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const quantity = Number(fields.get("quantity")),
              price = Number(fields.get("price"));
            const parts = costNames.map(([name]) => ({ name, value: Number(fields.get(name)) }));
            setBudget({
              quantity,
              price,
              revenue: quantity * price,
              parts,
              costs: parts.reduce((sum, part) => sum + part.value, 0),
              area: Number(fields.get("area")),
              quantityChange: Number(fields.get("quantityChange")) / 100,
              priceChange: Number(fields.get("priceChange")) / 100,
              costChange: Number(fields.get("costChange")) / 100,
              reference: selected?.price === price ? selected : undefined,
              id: crypto.randomUUID(),
            });
            setSaved(false);
          }}
        >
          {!!farm?.references.length && (
            <label className="sm:col-span-2">
              {text("Dated market price reference", "தேதியிட்ட சந்தை விலை ஆதாரம்")}
              <select
                className={fieldClass}
                value={reference}
                onChange={(event) => {
                  const value = event.target.value;
                  setReference(value);
                  setPrice(value === "" ? "" : String(farm.references[Number(value)].price));
                }}
              >
                <option value="">{text("Enter my own price", "என் விலையை உள்ளிடுகிறேன்")}</option>
                {farm.references.map((item, index) => (
                  <option key={index} value={index}>
                    {item.market} · {item.variety} · {item.grade} · {item.date} ·{" "}
                    {unitPrice.format(item.price)}/kg
                  </option>
                ))}
              </select>
            </label>
          )}
          {budgetFields.map((field) => (
            <label key={field.name}>
              {text(field.label, field.ta)}
              <input
                className={fieldClass}
                name={field.name}
                type="number"
                required
                min={0}
                max={1_000_000_000}
                step={field.step}
                {...(field.name === "price"
                  ? {
                      value: price,
                      onChange: (event: React.ChangeEvent<HTMLInputElement>) => setPrice(event.target.value),
                    }
                  : {})}
              />
            </label>
          ))}
          <details className="space-y-3 sm:col-span-2">
            <summary className="cursor-pointer font-semibold">
              {text("Area, additional costs and assumptions", "பரப்பளவு, கூடுதல் செலவுகள் மற்றும் அனுமானங்கள்")}
            </summary>
            <p className="text-sm">
              {text(
                "Only add costs that are outside production expenses. Use percentage changes you want to compare. A blank change means zero.",
                "உற்பத்திச் செலவில் சேர்க்காத செலவுகளை மட்டும் உள்ளிடுங்கள். ஒப்பிட விரும்பும் சதவீத மாற்றங்களை உள்ளிடுங்கள். காலியாக இருந்தால் மாற்றம் பூஜ்ஜியம்.",
              )}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {planningFields.map((field) => (
                <label key={field.name}>
                  {text(field.label, field.ta)}
                  <input
                    className={fieldClass}
                    name={field.name}
                    type="number"
                    min={0}
                    max={field.max}
                    step={0.01}
                    defaultValue={
                      field.name === "area" && typeof farm?.area === "number"
                        ? Math.round(farm.area * 100) / 100
                        : undefined
                    }
                  />
                </label>
              ))}
            </div>
          </details>
          <button className={actionClass}>
            {text("Calculate seasonal budget", "பருவ வரவு செலவைக் கணக்கிடு")}
          </button>
        </form>
        {!budget && (
          <div className="vision-budget-wait">
            <p>
              {text(
                "Your gross margin, expense breakdown and break-even point appear here after you calculate.",
                "கணக்கிட்ட பின் மொத்த வரவு மீதி, செலவுப் பிரிவுகள், செலவு ஈடாகும் அளவு இங்கே தோன்றும்.",
              )}
            </p>
            <svg viewBox="0 0 320 120" aria-hidden="true">
              <path d="M8 78H312M8 112 312 14" />
              <circle cx="113" cy="78" r="5" />
            </svg>
          </div>
        )}
        {budget && (
          <div className="vision-budget-result">
            <div role="status">
              <dl className="vision-readout">
                <div data-kind="money">
                  <dt>{text("Reference gross margin", "கொடுத்த மதிப்பீட்டின் வரவு மீதி")}</dt>
                  <dd data-negative={budget.revenue < budget.costs}>
                    {money.format(budget.revenue - budget.costs)}
                  </dd>
                </div>
                <div>
                  <dt>{text("Reference harvest proceeds", "அறுவடை வருவாய் மதிப்பு")}</dt>
                  <dd>{money.format(budget.revenue)}</dd>
                </div>
                <div>
                  <dt>{text("Expenses before harvest", "அறுவடைக்கு முந்தைய செலவுகள்")}</dt>
                  <dd>{money.format(budget.costs)}</dd>
                </div>
              </dl>
            </div>
            {budget.costs > 0 && (
              <figure className="space-y-2">
                <figcaption className="font-semibold">
                  {text("Where the expenses go", "செலவுகள் எங்கே செல்கின்றன")}
                </figcaption>
                <div className="vision-split-bar" aria-hidden="true">
                  {budget.parts.map(
                    (part, index) =>
                      part.value > 0 && (
                        <i
                          key={part.name}
                          style={{ flexGrow: part.value, background: `var(--data-${index + 1})` }}
                        />
                      ),
                  )}
                </div>
                <ul className="vision-breakdown">
                  {budget.parts.map(
                    (part, index) =>
                      part.value > 0 && (
                        <li key={part.name}>
                          <i aria-hidden="true" style={{ background: `var(--data-${index + 1})` }} />
                          <span>{text(costNames[index][1], costNames[index][2])}</span>
                          <strong>{money.format(part.value)}</strong>
                          <span>{Math.round((100 * part.value) / budget.costs)}%</span>
                        </li>
                      ),
                  )}
                </ul>
              </figure>
            )}
            <p className="text-sm">
              {text(
                `Your scenario assumptions: quantity ±${budget.quantityChange * 100}%, price ±${budget.priceChange * 100}%, expenses ±${budget.costChange * 100}%. These are user inputs, not probabilities or forecasts.`,
                `உங்கள் சூழல் அனுமானங்கள்: அளவு ±${budget.quantityChange * 100}%, விலை ±${budget.priceChange * 100}%, செலவு ±${budget.costChange * 100}%. இவை பயனர் உள்ளீடுகள்; நிகழ்தகவுகளோ முன்னறிவிப்புகளோ அல்ல.`,
              )}
            </p>
            {budget.quantityChange === 0 && budget.priceChange === 0 && budget.costChange === 0 && (
              <p className="text-sm text-muted-foreground">
                {text(
                  "All three outcomes match because the scenario changes are zero. Open additional costs and assumptions to enter different changes.",
                  "சூழல் மாற்றங்கள் பூஜ்ஜியம் என்பதால் மூன்று விளைவுகளும் ஒன்றாக உள்ளன. வேறு மாற்றங்களை உள்ளிட கூடுதல் செலவுகள் மற்றும் அனுமானங்களைத் திறக்கவும்.",
                )}
              </p>
            )}
            {budget.reference && (
              <p>
                {text("Reported price used as an assumption", "அனுமானமாகப் பயன்படுத்திய அறிவிக்கப்பட்ட விலை")} ·{" "}
                {budget.reference.source} · {budget.reference.date} · {budget.reference.market} ·{" "}
                {budget.reference.variety} · {budget.reference.grade}
              </p>
            )}
            <figure className="vision-scenario-chart">
              <figcaption className="font-semibold">
                {text("Compare illustrative gross margins", "எடுத்துக்காட்டு மொத்த வரவு மீதியை ஒப்பிடவும்")}
              </figcaption>
              <p className="text-sm text-muted-foreground">
                {text(
                  "The center line is zero. Losses extend left and gains extend right.",
                  "நடுக் கோடு பூஜ்ஜியம். இழப்பு இடப்புறமும் இலாபம் வலப்புறமும் காட்டப்படும்.",
                )}
              </p>
              {marginRange.map((row) => {
                const width = (50 * Math.abs(row.value)) / marginScale;
                return (
                  <div key={row.name}>
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      <span>{row.name}</span>
                      <strong>{money.format(row.value)}</strong>
                    </div>
                    <div className="vision-scenario-track" aria-hidden="true">
                      <span
                        className="vision-scenario-bar"
                        data-negative={row.value < 0}
                        style={{ left: `${row.value < 0 ? 50 - width : 50}%`, width: `${width}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </figure>
            <div
              className="overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
              tabIndex={0}
              role="region"
              aria-label={text("Hypothetical seasonal scenarios table", "கற்பனைப் பருவச் சூழல்கள் அட்டவணை")}
            >
              <table className="w-full table-fixed text-left text-sm [&_th]:break-words [&_th]:p-2 [&_td]:break-words [&_td]:p-2">
                <caption className="text-left font-semibold">
                  {text("Hypothetical seasonal scenarios", "கற்பனைப் பருவச் சூழல்கள்")}
                </caption>
                <colgroup>
                  <col className="w-1/2" />
                  <col className="w-1/4" />
                  <col className="w-1/4" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{text("Scenario", "சூழல்")}</th>
                    <th scope="col">{text("Revenue", "வருவாய்")}</th>
                    <th scope="col">{text("Gross margin", "மொத்த வரவு மீதி")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    {
                      label: text("Conservative", "குறைவான மதிப்பீடு"),
                      factor: (1 - budget.quantityChange) * (1 - budget.priceChange),
                      cost: 1 + budget.costChange,
                    },
                    { label: text("Reference", "கொடுத்த மதிப்பீடு"), factor: 1 },
                    {
                      label: text("Favorable", "சாதகமான மதிப்பீடு"),
                      factor: (1 + budget.quantityChange) * (1 + budget.priceChange),
                      cost: 1 - budget.costChange,
                    },
                    { label: text("Sale price 20% lower", "விற்பனை விலை 20% குறைந்தால்"), factor: 0.8 },
                    { label: text("Sale quantity 20% lower", "விற்பனை அளவு 20% குறைந்தால்"), factor: 0.8 },
                    {
                      label: text("Both price and quantity 20% lower", "விலையும் அளவும் 20% குறைந்தால்"),
                      factor: 0.64,
                    },
                    { label: text("Expenses 20% higher", "செலவுகள் 20% அதிகமானால்"), factor: 1, cost: 1.2 },
                  ].map(({ label, factor, cost = 1 }) => (
                    <tr key={label} className="border-t border-border">
                      <th scope="row" className="py-2">
                        {label}
                      </th>
                      <td>{money.format(budget.revenue * factor)}</td>
                      <td>{money.format(budget.revenue * factor - budget.costs * cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              {text(
                "Margins exclude financing, taxes and timing changes. Sale quantities and price scenarios are assumptions.",
                "வரவு மீதியில் நிதிச் செலவு, வரி மற்றும் கால மாற்றங்கள் சேர்க்கப்படவில்லை. விற்பனை அளவும் விலையும் அனுமானங்கள்.",
              )}
            </p>
            <h3 className="font-semibold">
              {text("Fictional break-even exercise", "கற்பனை செலவு ஈடுசெய்யும் பயிற்சி")}
            </h3>
            {breakEven && (
              <figure>
                <ul className="vision-series-key">
                  <li>
                    <i style={{ background: "var(--data-1)" }} />
                    {text("Proceeds at the entered price", "கொடுத்த விலையில் வருவாய்")}
                  </li>
                  <li>
                    <i style={{ background: "var(--data-2)" }} />
                    {text("Entered expenses", "உள்ளிட்ட செலவுகள்")}
                  </li>
                </ul>
                <div aria-hidden="true">
                  <ResponsiveContainer width="100%" height={224}>
                    <LineChart data={sales} margin={{ top: 18, right: 12, left: 4, bottom: 4 }}>
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="kg"
                        type="number"
                        domain={[0, reach]}
                        tickFormatter={(kg: number) => Math.round(kg).toLocaleString("en-IN")}
                        unit=" kg"
                      />
                      <YAxis width={64} tickFormatter={(value: number) => money.format(value)} />
                      <Tooltip
                        formatter={(value) => money.format(Number(value))}
                        labelFormatter={(kg) =>
                          Number(kg).toLocaleString("en-IN", { maximumFractionDigits: 1 }) + " kg"
                        }
                      />
                      <ReferenceLine x={breakEven} stroke="var(--gold-line)" strokeWidth={2} />
                      <Line
                        dataKey="proceeds"
                        name={text("Proceeds", "வருவாய்")}
                        stroke="var(--data-1)"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        dataKey="expenses"
                        name={text("Expenses", "செலவுகள்")}
                        stroke="var(--data-2)"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <figcaption className="text-sm text-muted-foreground">
                  {text(
                    "The lines cross where proceeds cover the entered expenses. Expenses are held constant as the quantity changes.",
                    "வருவாய் செலவை ஈடுசெய்யும் இடத்தில் கோடுகள் சந்திக்கின்றன. அளவு மாறினாலும் செலவு மாறாததாகக் கொள்ளப்படுகிறது.",
                  )}
                </figcaption>
              </figure>
            )}
            <p>
              {budget.quantity > 0 ? (
                <>
                  {text(
                    "Approximate price to cover these expenses at the entered sale quantity",
                    "கொடுத்த விற்பனை அளவில் செலவை ஈடுசெய்யத் தேவையான தோராய விலை",
                  )}
                  : {unitPrice.format(budget.costs / budget.quantity)}/kg.
                </>
              ) : (
                text(
                  "Enter a positive quantity to calculate a break-even price.",
                  "செலவை ஈடுசெய்யும் விலையைக் கணக்கிட பூஜ்ஜியத்துக்கு மேற்பட்ட அளவை உள்ளிடவும்.",
                )
              )}
            </p>
            <p>
              {budget.price > 0 ? (
                <>
                  {text(
                    "Whole kilograms needed to cover these expenses at the entered price",
                    "கொடுத்த விலையில் செலவை ஈடுசெய்யத் தேவையான முழு கிலோ அளவு",
                  )}
                  :{" "}
                  {Math.ceil(Math.round(budget.costs * 100) / Math.round(budget.price * 100)).toLocaleString(
                    "en-IN",
                  )}{" "}
                  kg.
                </>
              ) : (
                text(
                  "Enter a positive price to calculate a break-even quantity.",
                  "செலவை ஈடுசெய்யும் அளவைக் கணக்கிட பூஜ்ஜியத்துக்கு மேற்பட்ட விலையை உள்ளிடவும்.",
                )
              )}
            </p>
            {budget.area > 0 && budget.price > 0 && (
              <p>
                {text("Approximate break-even yield", "செலவை ஈடுசெய்யத் தேவையான தோராய மகசூல்")} ·{" "}
                {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(
                  budget.costs / budget.price / budget.area,
                )}{" "}
                kg/ha
              </p>
            )}
            {budget.area > 0 && (
              <p>
                {text("Assumed yield sold", "விற்பனைக்கான அனுமான மகசூல்")} ·{" "}
                {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(
                  budget.quantity / budget.area,
                )}{" "}
                kg/ha
              </p>
            )}
            {farm && (
              <button
                data-writes=""
                type="button"
                className={actionClass}
                disabled={saving || saved}
                onClick={() => void saveForReview()}
              >
                {text("Save for action-plan review", "செயல் திட்ட ஆய்வுக்காகச் சேமிக்கவும்")}
              </button>
            )}
            {saved && (
              <p>
                {text(
                  "Saved as a private planning note. Request an assessment to review it in the plan.",
                  "தனிப்பட்ட திட்டமிடல் குறிப்பாகச் சேமிக்கப்பட்டது. செயல் திட்டத்தில் பார்க்க மதிப்பீட்டைக் கோருங்கள்.",
                )}
              </p>
            )}
            <Message error={error} />
          </div>
        )}
      </Panel>
    </div>
  );
}
