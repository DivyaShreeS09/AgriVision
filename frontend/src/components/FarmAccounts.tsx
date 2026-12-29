"use client";
import { cropInTamil } from "@/services/crops";
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { useLanguage } from "@/components/providers/Language";
import { Message, Panel, actionClass, fieldClass } from "@/components/ui/Workspace";
import { useDay } from "./FieldFindings";
import type { Farm } from "@/services/types";
type Season = {
  _id: string;
  name: string;
  startDate: string;
  crops: { crop: string }[];
  summary: {
    expensePaise: number;
    receiptPaise: number;
    netMarginPaise: number | null;
    harvestKg: number;
    recordedCostPerKgPaise: number | null;
    completeness: { expenses: boolean; receipts: boolean };
  };
};

/** Money the farmer actually recorded, kept apart from the practice exercises below it. */
export default function FarmAccounts() {
  const { text } = useLanguage(),
    day = useDay(),
    farms = useApi<Farm[]>("/farms"),
    [chosen, setChosen] = useState("");
  const farm = farms.data?.find((f) => f._id === chosen) ?? farms.data?.[0];
  const diary = useApi<{ seasons: Season[]; nextCursor: string | null }>(
    farm ? `/farms/${farm._id}/lifecycle` : null,
  );
  const seasons = diary.data?.seasons ?? [],
    most = Math.max(1, ...seasons.flatMap((s) => [s.summary.expensePaise, s.summary.receiptPaise]));
  const money = (paise: number, digits = 0) =>
    (paise / 100).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: digits,
    });
  return (
    <Panel id="farm-accounts">
      <div className="farm-accounts-head">
        <div>
          <h2 className="vision-display">{text("Your farm accounts", "உங்கள் பண்ணைக் கணக்கு")}</h2>
          <p className="text-muted-foreground">
            {text(
              "Amounts recorded in the farm diary. Everything below this section is practice.",
              "பண்ணை நாட்குறிப்பில் பதிவு செய்த தொகைகள். இதற்குக் கீழே உள்ளவை பயிற்சி மட்டுமே.",
            )}
          </p>
        </div>
        {(farms.data?.length ?? 0) > 1 && (
          <label>
            {text("Field for these accounts", "கணக்குக்கான வயல்")}
            <select className={fieldClass} value={farm?._id} onChange={(e) => setChosen(e.target.value)}>
              {farms.data!.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.farmName}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Message loading={farms.loading || diary.loading} error={farms.error || diary.error} />
      {farms.data && !farm && (
        <p>
          {text(
            "Register a field first. Its costs and sales will appear here.",
            "முதலில் வயலைப் பதிவு செய்யவும். அதன் செலவும் விற்பனையும் இங்கே வரும்.",
          )}
        </p>
      )}
      {diary.data && !seasons.length && (
        <p>
          {text(
            "No season is recorded for this field. Start one in the diary, then add each cost and sale.",
            "இந்த வயலுக்குப் பருவம் பதிவாகவில்லை. நாட்குறிப்பில் தொடங்கி, ஒவ்வொரு செலவையும் விற்பனையையும் சேர்க்கவும்.",
          )}
        </p>
      )}
      <ul className="farm-accounts">
        {seasons.map(({ _id, name, startDate, crops, summary: s }) => {
          const complete = s.completeness.expenses && s.completeness.receipts && s.netMarginPaise !== null;
          return (
            <li key={_id}>
              <h3>
                {name}
                <small>
                  {crops.map((c) => text(c.crop, cropInTamil(c.crop))).join(", ")} · {text("from", "தொடக்கம்")}{" "}
                  {day(startDate)}
                </small>
              </h3>
              <dl>
                {(
                  [
                    [text("Spent", "செலவு"), s.expensePaise, "spent"],
                    [text("Received", "வரவு"), s.receiptPaise, "received"],
                  ] as const
                ).map(([label, value, kind]) => (
                  <div key={kind} data-kind={kind}>
                    <dt>{label}</dt>
                    <dd>{money(value)}</dd>
                    <i aria-hidden="true" style={{ width: (100 * value) / most + "%" }} />
                  </div>
                ))}
              </dl>
              <p>
                {complete ? (
                  <>
                    <strong>
                      {s.netMarginPaise! < 0 ? text("Short by", "பற்றாக்குறை") : text("Left over", "மீதி")}{" "}
                      {money(Math.abs(s.netMarginPaise!))}
                    </strong>
                  </>
                ) : (
                  text(
                    "Profit is not shown yet. It appears once the diary confirms that all costs and sales are entered.",
                    "லாபம் இன்னும் காட்டப்படவில்லை. எல்லாச் செலவும் விற்பனையும் சேர்க்கப்பட்டதை நாட்குறிப்பில் உறுதி செய்யவும்.",
                  )
                )}
                {s.recordedCostPerKgPaise !== null && (
                  <>
                    {" "}
                    {text(
                      `Recorded costs come to ${money(s.recordedCostPerKgPaise, 2)} for each kg harvested${s.completeness.expenses ? ". Selling below that loses money." : ", so far."}`,
                      `அறுவடை செய்த ஒவ்வொரு கிலோவுக்கும் பதிவான செலவு ${money(s.recordedCostPerKgPaise, 2)}. ${s.completeness.expenses ? "அதற்குக் கீழே விற்றால் நட்டம்." : "இது இதுவரையிலான கணக்கு."}`,
                    )}
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      {diary.data?.nextCursor && (
        <p>{text("Older seasons are in the diary.", "பழைய பருவங்கள் நாட்குறிப்பில் உள்ளன.")}</p>
      )}
      {farms.data && (
        <Link href="/farms#field-diary" className={actionClass}>
          {text("Open the diary", "நாட்குறிப்பைத் திறக்கவும்")}
        </Link>
      )}
    </Panel>
  );
}
