"use client";
import FarmAccounts from "@/components/FarmAccounts";
import SeasonalBudget from "@/components/SeasonalBudget";
import DataTableRegion from "@/components/ui/DataTableRegion";
import WorkspaceLinks from "@/components/ui/WorkspaceLinks";
import { useLanguage } from "@/components/providers/Language";
import { useSession } from "@/components/providers/Session";
import { useState } from "react";
import { Workspace, Panel, quietActionClass, fieldClass } from "@/components/ui/Workspace";

const profiles = [
  {
    name: "Fictional profile A",
    tamil: "கற்பனைப் பதிவு A",
    seasons: 4,
    records: 3,
    planned: 10000,
    expected: 52000,
    expensePlan: true,
    deliveryRecords: 2,
  },
  {
    name: "Fictional profile B",
    tamil: "கற்பனைப் பதிவு B",
    seasons: 2,
    records: 1,
    planned: 18000,
    expected: 42000,
    expensePlan: false,
    deliveryRecords: 1,
  },
];
const stressScenarios = [
  { label: "Reference proceeds", tamil: "அடிப்படை வருவாய்", factor: 1 },
  { label: "Proceeds down 20%", tamil: "வருவாய் 20% குறைந்தால்", factor: 0.8 },
  { label: "Proceeds down 40%", tamil: "வருவாய் 40% குறைந்தால்", factor: 0.6 },
];
const documents = [
  { name: "Fictional production summary", tamil: "கற்பனை உற்பத்திச் சுருக்கம்" },
  { name: "Fictional expense schedule", tamil: "கற்பனைச் செலவு அட்டவணை" },
  { name: "Fictional repayment schedule", tamil: "கற்பனைத் தவணை அட்டவணை" },
];
const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const sampleSchedules = [
  { months: [1, 2, 3], amounts: [300, 300, 300], declaredTotal: 900 },
  { months: [1, 1, 3], amounts: [300, 300, 200], declaredTotal: 900 },
];

export default function Loans() {
  const { text } = useLanguage();
  const farmer = useSession().data?.role === "farmer";
  const [selected, choose] = useState(0);
  const [rate, setRate] = useState(10);
  const [months, setMonths] = useState(12);
  const [checks, setChecks] = useState<string[]>([]);
  const [sample, setSample] = useState(0);
  const [checkedSample, setCheckedSample] = useState(false);
  const profile = profiles[selected];
  const coveragePoints = Math.round((50 * profile.records) / profile.seasons);
  const planPoints = profile.expensePlan ? 30 : 0;
  const deliveryPoints = Math.min(20, 10 * profile.deliveryRecords);
  const total = profile.planned * (1 + ((rate / 100) * months) / 12);
  const schedule = sampleSchedules[sample];
  const sequential = schedule.months.every((month, index) => month === index + 1);
  const reconciled = schedule.amounts.reduce((sum, amount) => sum + amount, 0) === schedule.declaredTotal;
  return (
    <Workspace
      title={text("Finance education", "நிதிக் கல்வி")}
      description={text(
        "See what your seasons cost and earned, then practise with fictional budgets.",
        "உங்கள் பருவங்களின் செலவு, வரவைப் பார்த்து, பிறகு கற்பனைக் கணக்குகளில் பயிற்சி செய்யுங்கள்.",
      )}
    >
      <WorkspaceLinks
        label={text("Finance exercises", "நிதி")}
        links={[
          ...(farmer
            ? ([["farm-accounts", text("Your farm accounts", "உங்கள் பண்ணைக் கணக்கு")]] as [string, string][])
            : []),
          ["seasonal-budget", text("Seasonal farm budget", "பருவ வரவு செலவு")],
          ["example-repayment", text("Repayment exercise", "தவணைப் பயிற்சி")],
        ]}
      />
      {farmer && <FarmAccounts />}
      <h2 className="vision-display">{text("Practice exercises", "பயிற்சிகள்")}</h2>
      <SeasonalBudget />
      <div className="vision-finance-pair">
        <Panel>
          <label className="block">
            {text("Fictional profile", "கற்பனைப் பதிவு")}
            <select className={fieldClass} value={selected} onChange={(e) => choose(Number(e.target.value))}>
              {profiles.map((p, i) => (
                <option key={p.name} value={i}>
                  {text(p.name, p.tamil)}
                </option>
              ))}
            </select>
          </label>
          <h2 className="text-xl font-semibold">
            {text("Example record completeness", "எடுத்துக்காட்டுப் பதிவுகளின் முழுமை")}
          </h2>
          <p>
            {text(
              `${profile.records} of ${profile.seasons} fictional seasons have complete records (${Math.round((100 * profile.records) / profile.seasons)}%). This is a teaching measure for record coverage.`,
              `${profile.seasons} கற்பனைப் பருவங்களில் ${profile.records} பருவங்களுக்கு முழுப் பதிவுகள் உள்ளன (${Math.round((100 * profile.records) / profile.seasons)}%). இது பயிற்சிக்கான பதிவு முழுமை அளவீடு.`,
            )}
          </p>
          <div className="vision-score" aria-hidden="true">
            {[
              [coveragePoints, 50],
              [planPoints, 30],
              [deliveryPoints, 20],
            ].map(([value, most], index) => (
              <div key={index} style={{ flexGrow: most }}>
                <i style={{ width: `${(100 * value) / most}%` }} />
                <span>
                  {value}/{most}
                </span>
              </div>
            ))}
          </div>
          <p>
            {text("Example record score", "எடுத்துக்காட்டுப் பதிவு மதிப்பெண்")}{" "}
            <strong>{coveragePoints + planPoints + deliveryPoints}/100</strong>.{" "}
            {text(
              `Season coverage contributes ${coveragePoints}/50, the fictional expense plan ${planPoints}/30, and delivery records ${deliveryPoints}/20. The weights are teaching assumptions. This score measures records, with no credit eligibility interpretation.`,
              `பருவப் பதிவுகள் ${coveragePoints}/50, கற்பனைச் செலவுத் திட்டம் ${planPoints}/30, விநியோகப் பதிவுகள் ${deliveryPoints}/20. இந்த எடைகள் பயிற்சிக்காக அமைக்கப்பட்டவை. இந்த மதிப்பெண் பதிவு முழுமையை மட்டும் அளவிடுகிறது. இதைக் கொண்டு கடன் தகுதியைத் தீர்மானிக்க முடியாது.`,
            )}
          </p>
          <p>
            {text(
              `Fictional seasonal cash proceeds ${money.format(profile.expected)}. A scenario with proceeds 20% lower gives ${money.format(profile.expected * 0.8)}.`,
              `கற்பனைப் பருவ வருவாய் ${money.format(profile.expected)}. வருவாய் 20% குறைந்தால் ${money.format(profile.expected * 0.8)} கிடைக்கும்.`,
            )}
          </p>
        </Panel>
        <div id="example-repayment">
          <Panel treatment="form">
            <h2 className="text-xl font-semibold">
              {text("Repayment scenario", "திருப்பிச் செலுத்தும் பயிற்சி")}
            </h2>
            <dl className="vision-readout">
              <div data-kind="money">
                <dt>{text("Each month", "ஒவ்வொரு மாதமும்")}</dt>
                <dd>{money.format(total / months)}</dd>
              </div>
              <div>
                <dt>{text("Total repaid", "மொத்தம் செலுத்துவது")}</dt>
                <dd>{money.format(total)}</dd>
              </div>
              <div>
                <dt>{text("Interest in the total", "மொத்தத்தில் வட்டி")}</dt>
                <dd>{money.format(total - profile.planned)}</dd>
              </div>
            </dl>
            <label>
              {text("Annual simple interest", "ஆண்டு தனி வட்டி")} {rate}%{" "}
              <input
                className="mt-3 w-full accent-primary"
                type="range"
                min={0}
                max={30}
                step={1}
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
              />
            </label>
            <label>
              {text(`Duration ${months} months`, `காலம் ${months} மாதங்கள்`)}{" "}
              <input
                className="mt-3 w-full accent-primary"
                type="range"
                min={1}
                max={36}
                value={months}
                onChange={(e) => setMonths(Number(e.target.value))}
              />
            </label>
            <p>
              {text(
                `Fictional principal ${money.format(profile.planned)}. With simple interest and equal installments, the example total is ${money.format(total)} and the monthly amount is ${money.format(total / months)}. Fees are excluded.`,
                `கற்பனை அசல் தொகை ${money.format(profile.planned)}. தனி வட்டியுடன் சம தவணைகளில் மொத்தம் ${money.format(total)}, மாதத் தவணை ${money.format(total / months)}. கட்டணங்கள் சேர்க்கப்படவில்லை.`,
              )}
            </p>
            <figure className="space-y-2">
              <div className="vision-split-bar" aria-hidden="true">
                <i style={{ flexGrow: profile.planned }} />
                <i style={{ flexGrow: total - profile.planned }} />
              </div>
              <figcaption className="vision-key">
                <span>
                  {text("Fictional principal", "கற்பனை அசல்")} {money.format(profile.planned)}
                </span>
                <span>
                  {text("Simple interest", "தனி வட்டி")} {money.format(total - profile.planned)}
                </span>
              </figcaption>
            </figure>
            <figure>
              <div className="vision-balance" aria-hidden="true">
                {Array.from({ length: months + 1 }, (_, index) => (
                  <i key={index} style={{ height: `${(100 * (months - index)) / months}%` }} />
                ))}
              </div>
              <figcaption className="flex justify-between gap-4 text-sm text-muted-foreground">
                <span>
                  {text("Start", "தொடக்கம்")} {money.format(total)}
                </span>
                <span>{text("Balance after each payment", "ஒவ்வொரு தவணைக்குப் பின் நிலுவை")}</span>
                <span>
                  {text(`Month ${months}`, `மாதம் ${months}`)} {money.format(0)}
                </span>
              </figcaption>
            </figure>
            <details>
              <summary>
                {text("View fictional installment schedule", "கற்பனைத் தவணை அட்டவணையைப் பார்க்கவும்")}
              </summary>
              <div
                className="max-h-72 overflow-auto"
                role="region"
                aria-label={text("Fictional installment schedule", "கற்பனைத் தவணை அட்டவணை")}
                tabIndex={0}
              >
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      <th scope="col">{text("Month", "மாதம்")}</th>
                      <th scope="col">{text("Installment", "தவணை")}</th>
                      <th scope="col">{text("Balance after payment", "தவணைக்குப் பின் நிலுவை")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: months }, (_, index) => (
                      <tr key={index}>
                        <th scope="row">{index + 1}</th>
                        <td>{money.format(total / months)}</td>
                        <td>{money.format((total * (months - index - 1)) / months)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                {text(
                  "Displayed values are rounded independently to whole rupees.",
                  "ஒவ்வொரு தொகையும் தனித்தனியாக முழு ரூபாய்க்கு வட்டமிடப்பட்டுள்ளது.",
                )}
              </p>
            </details>
          </Panel>
        </div>
      </div>
      <div className="vision-finance-pair">
        <Panel>
          <h2 className="text-xl font-semibold">
            {text("Fictional institution dashboard", "கற்பனை நிதி நிறுவனப் பலகை")}
          </h2>
          <p>
            {text(
              "These examples compare total repayment with fictional proceeds before expenses. A negative balance in this exercise means the stated proceeds fall below the repayment amount. It does not represent a credit decision or probability of default.",
              "இப்பயிற்சியில் மொத்தத் தவணைத் தொகை செலவுகளைக் கழிப்பதற்கு முந்தைய கற்பனை வருவாயுடன் ஒப்பிடப்படுகிறது. எதிர்மறை இருப்பு என்றால் அந்த வருவாய் தவணைத் தொகைக்குப் போதாது. இது கடன் முடிவையோ கடனைத் திருப்பிச் செலுத்தத் தவறும் வாய்ப்பையோ காட்டாது.",
            )}
          </p>
          <DataTableRegion label={text("Fictional repayment comparison", "கற்பனைத் தவணை ஒப்பீடு")}>
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col">{text("Scenario", "சூழல்")}</th>
                  {profiles.map((item) => (
                    <th scope="col" key={item.name}>
                      {text(item.name, item.tamil)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stressScenarios.map((scenario) => (
                  <tr key={scenario.label} className="border-t border-border">
                    <th scope="row" className="py-3">
                      {text(scenario.label, scenario.tamil)}
                    </th>
                    {profiles.map((item) => {
                      const repayment = item.planned * (1 + ((rate / 100) * months) / 12);
                      const proceeds = item.expected * scenario.factor;
                      return (
                        <td key={item.name}>
                          {money.format(proceeds - repayment)}
                          <span
                            className="vision-cell-bar"
                            data-negative={proceeds < repayment}
                            aria-hidden="true"
                          >
                            <i
                              style={{
                                width: `${Math.min(100, (100 * Math.abs(proceeds - repayment)) / 52000)}%`,
                              }}
                            />
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableRegion>
        </Panel>
        <Panel>
          <h2 className="text-xl font-semibold">
            {text("Synthetic document checklist", "கற்பனை ஆவணச் சரிபார்ப்புப் பட்டியல்")}
          </h2>
          {documents.map(({ name, tamil }) => (
            <label className="flex min-h-12 items-center gap-3 border-t border-border px-1 py-2" key={name}>
              <input
                type="checkbox"
                checked={checks.includes(name)}
                onChange={(e) =>
                  setChecks((prior) =>
                    e.target.checked ? [...prior, name] : prior.filter((value) => value !== name),
                  )
                }
              />{" "}
              {text(name, tamil)}
            </label>
          ))}
          <p role="status">
            {text(
              `${checks.length} of ${documents.length} checklist items present. This exercise measures completeness only.`,
              `பட்டியலிலுள்ள ${documents.length} உருப்படிகளில் ${checks.length} உள்ளன. இப்பயிற்சி பட்டியல் முழுமையை மட்டும் அளவிடுகிறது.`,
            )}
          </p>
          <details>
            <summary className="min-h-11 cursor-pointer">
              {text("Check a fictional schedule", "கற்பனைத் தவணை அட்டவணையைச் சரிபார்")}
            </summary>
            <label>
              {text("Example schedule", "எடுத்துக்காட்டு அட்டவணை")}
              <select
                className={fieldClass}
                value={sample}
                onChange={(event) => {
                  setSample(Number(event.target.value));
                  setCheckedSample(false);
                }}
              >
                <option value={0}>{text("Example A", "எடுத்துக்காட்டு A")}</option>
                <option value={1}>{text("Example B", "எடுத்துக்காட்டு B")}</option>
              </select>
            </label>
            <p>
              {text("Declared total", "குறிப்பிட்ட மொத்தம்")} {money.format(schedule.declaredTotal)}
            </p>
            <table className="w-full text-left">
              <caption className="text-left">{text("Fictional payments", "கற்பனைத் தவணைகள்")}</caption>
              <thead>
                <tr>
                  <th scope="col">{text("Month", "மாதம்")}</th>
                  <th scope="col">{text("Amount", "தொகை")}</th>
                </tr>
              </thead>
              <tbody>
                {schedule.months.map((month, index) => (
                  <tr key={index}>
                    <th scope="row">{month}</th>
                    <td>{money.format(schedule.amounts[index])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" className={quietActionClass} onClick={() => setCheckedSample(true)}>
              {text("Check example format", "எடுத்துக்காட்டு வடிவத்தைச் சரிபார்")}
            </button>
            {checkedSample && (
              <ul role="status">
                <li>
                  {sequential
                    ? text("Months are in order.", "மாதங்கள் வரிசையில் உள்ளன.")
                    : text(
                        "Check for a repeated or missing month.",
                        "மீண்டும் வரும் அல்லது விடுபட்ட மாதத்தைச் சரிபார்க்கவும்.",
                      )}
                </li>
                <li>
                  {reconciled
                    ? text(
                        "Payments add up to the declared total.",
                        "தவணைகளின் கூட்டுத்தொகை குறிப்பிட்ட மொத்தத்துடன் பொருந்துகிறது.",
                      )
                    : text(
                        "The payments do not add up to the declared total.",
                        "தவணைகளின் கூட்டுத்தொகை குறிப்பிட்ட மொத்தத்துடன் பொருந்தவில்லை.",
                      )}
                </li>
              </ul>
            )}
          </details>
        </Panel>
      </div>
    </Workspace>
  );
}
