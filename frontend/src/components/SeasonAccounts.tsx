"use client";
import { useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { cropInTamil } from "@/services/crops";
import { fieldClass, Panel, quietActionClass } from "@/components/ui/Workspace";
import { formatMoney } from "./diaryRecords";
import type { Season } from "./diaryRecords";

export default function SeasonAccounts({
  season,
  busy,
  download,
}: {
  season: Season;
  busy: boolean;
  download: (format: "csv" | "json") => Promise<void>;
}) {
  const { text, language } = useLanguage();
  const [scenarioPrice, setScenarioPrice] = useState("");
  const [scenarioKg, setScenarioKg] = useState("");
  const money = (value: number | null | undefined) => formatMoney(value, text, language);
  return (
    <Panel>
      <h3 className="vision-display">{season.name}</h3>
      <p>
        {season.crops
          .map(
            (c) => (language === "ta" ? cropInTamil(c.crop) : c.crop) + (c.variety ? " / " + c.variety : ""),
          )
          .join(" · ")}{" "}
        · {season.summary.areaHa.toFixed(2)} ha
      </p>
      <p className="mt-3">
        {text(
          "Cash-record basis: record each expense or income once. Enter labour, machinery and input costs as separate expense records. Unsold harvest has no assumed sale value. Family labour, depreciation and other missing costs are not invented.",
          "பணப் பதிவுகளின் அடிப்படை: ஒவ்வொரு செலவையும் வரவையும் ஒருமுறை மட்டும் பதிவு செய்யவும். தொழிலாளர், இயந்திரம் மற்றும் இடுபொருள் செலவுகளைத் தனிச் செலவுப் பதிவுகளாக உள்ளிடவும். விற்காத அறுவடைக்கு விற்பனை மதிப்பு ஊகிக்கப்படாது. பதிவு செய்யாத செலவுகள் உருவாக்கப்படாது.",
        )}
      </p>
      <dl className="my-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          [text("Recorded expenses", "பதிவு செய்யப்பட்ட செலவுகள்"), money(season.summary.expensePaise)],
          [text("Recorded receipts", "பதிவு செய்யப்பட்ட வரவுகள்"), money(season.summary.receiptPaise)],
          [text("Recorded harvest", "பதிவு செய்யப்பட்ட அறுவடை"), season.summary.harvestKg + " kg"],
          [
            text("Recorded cost / hectare", "பதிவுச் செலவு / ஹெக்டேர்"),
            money(season.summary.recordedCostPerHaPaise),
          ],
          [
            text("Recorded cost / acre", "பதிவுச் செலவு / ஏக்கர்"),
            money(season.summary.recordedCostPerAcrePaise),
          ],
          [
            text("Recorded cost / harvested kg", "பதிவுச் செலவு / அறுவடை கிலோ"),
            money(season.summary.recordedCostPerKgPaise),
          ],
          [
            text("Break-even sale price / kg", "செலவை ஈடுகட்டும் விற்பனை விலை / கிலோ"),
            money(season.summary.breakEvenPricePerKgPaise),
          ],
          [
            text("Recorded gross margin", "பதிவுகளின் மொத்த விளிம்பு வருமானம்"),
            money(season.summary.grossMarginPaise),
          ],
          [
            text("Recorded net margin", "பதிவுகளின் நிகர விளிம்பு வருமானம்"),
            money(season.summary.netMarginPaise),
          ],
        ].map(([name, value]) => (
          <div key={name}>
            <dt className="text-sm text-muted-foreground">{name}</dt>
            <dd className="agri-number text-xl">{value}</dd>
          </div>
        ))}
      </dl>
      {(!season.summary.completeness.expenses || !season.summary.completeness.receipts) && (
        <p role="status">
          {text(
            "Partial records: gross and net margins are withheld until you close the season and confirm all costs and receipts.",
            "முழுமையற்ற பதிவுகள்: பருவத்தை முடித்து அனைத்துச் செலவுகளையும் வரவுகளையும் உறுதிப்படுத்தும் வரை மொத்த, நிகர விளிம்பு வருமானங்கள் காட்டப்படாது.",
          )}
        </p>
      )}
      {season.summary.warnings.some((w) => w.startsWith("Sales and losses")) && (
        <p role="alert">
          {text(
            "Sales and losses together exceed the recorded harvest. Check for a missing or wrong entry.",
            "விற்பனையும் இழப்பும் சேர்ந்து பதிவான அறுவடையைவிட அதிகம். விடுபட்ட அல்லது தவறான பதிவைச் சரிபார்க்கவும்.",
          )}
        </p>
      )}
      {season.summary.warnings.some((w) => w.startsWith("Sales quantity")) && (
        <p role="alert">
          {text(
            "Recorded sales exceed recorded harvest. Review missing or incorrect entries.",
            "பதிவு செய்யப்பட்ட விற்பனை அளவு அறுவடையைவிட அதிகம். விடுபட்ட அல்லது தவறான பதிவுகளைச் சரிபார்க்கவும்.",
          )}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <button className={quietActionClass} disabled={busy} onClick={() => void download("csv")}>
          {text("Download report (CSV)", "அறிக்கையைப் பதிவிறக்கவும் (CSV)")}
        </button>
        <button className={quietActionClass} disabled={busy} onClick={() => void download("json")}>
          {text("Export structured records (JSON)", "கட்டமைக்கப்பட்ட பதிவுகளை ஏற்றுமதி செய்க (JSON)")}
        </button>
      </div>
      <details className="mt-5">
        <summary className="cursor-pointer underline">
          {text("How these figures are calculated", "இந்த மதிப்புகள் எவ்வாறு கணக்கிடப்படுகின்றன")}
        </summary>
        <p>
          {text(
            "Recorded gross margin = receipts minus variable costs; recorded net margin also subtracts fixed costs. These are recorded cash outcomes, not a valuation of inventory, unpaid family labour or the whole business.",
            "பதிவுகளின் மொத்த விளிம்பு வருமானம் = வரவுகள் − மாறும் செலவுகள். நிகர விளிம்பு வருமானத்தில் நிலையான செலவுகளும் கழிக்கப்படும். இவை பணப் பதிவுகளின் முடிவுகள்; இருப்பு, ஊதியமற்ற குடும்ப உழைப்பு அல்லது முழுத் தொழிலின் மதிப்பீடு அல்ல.",
          )}
        </p>
        <a className="underline" href="https://www.fao.org/4/a0812e/a0812e03.pdf">
          {text("FAO farm business analysis reference", "FAO பண்ணை வணிகப் பகுப்பாய்வு மேற்கோள்")}
        </a>
      </details>
      <details className="mt-5">
        <summary className="cursor-pointer font-semibold">
          {text("Explore a hypothetical sales scenario", "கற்பனையான விற்பனைச் சூழலை ஆராயவும்")}
        </summary>
        <p>
          {text(
            "A planning calculation only. It is not saved as actual income and is not a price or yield forecast. Missing expenses stay missing.",
            "இது திட்டமிடும் கணக்கு மட்டுமே. உண்மையான வரவாகச் சேமிக்கப்படாது; விலை அல்லது விளைச்சல் முன்னறிவிப்பு அல்ல. விடுபட்ட செலவுகள் உருவாக்கப்படாது.",
          )}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label>
            {text("Hypothetical sale quantity (kg)", "கற்பனையான விற்பனை அளவு (கிலோ)")}
            <input
              className={fieldClass}
              type="number"
              min="0"
              max="1000000000"
              step="0.001"
              value={scenarioKg}
              onChange={(e) => setScenarioKg(e.target.value)}
            />
          </label>
          <label>
            {text("Hypothetical price (INR/kg)", "கற்பனையான விலை (ரூபாய்/கிலோ)")}
            <input
              className={fieldClass}
              type="number"
              min="0"
              max="100000000"
              step="0.01"
              value={scenarioPrice}
              onChange={(e) => setScenarioPrice(e.target.value)}
            />
          </label>
        </div>
        <output className="mt-3 block" aria-live="polite">
          {scenarioPrice !== "" &&
          scenarioKg !== "" &&
          Number.isFinite(Number(scenarioPrice)) &&
          Number.isFinite(Number(scenarioKg)) &&
          Number(scenarioPrice) >= 0 &&
          Number(scenarioPrice) <= 1e8 &&
          Number(scenarioKg) >= 0 &&
          Number(scenarioKg) <= 1e9 &&
          Number(scenarioPrice) * 100 * Number(scenarioKg) <= Number.MAX_SAFE_INTEGER
            ? text(
                "Hypothetical proceeds less recorded expenses: ",
                "கற்பனையான வரவிலிருந்து பதிவுச் செலவுகளைக் கழித்த தொகை: ",
              ) + money(Number(scenarioPrice) * 100 * Number(scenarioKg) - season.summary.expensePaise)
            : text("Enter your own assumptions.", "உங்கள் சொந்தக் கருதுகோள்களை உள்ளிடவும்.")}
        </output>
      </details>
    </Panel>
  );
}
