"use client";
import { cropInTamil } from "@/services/crops";
import { useLanguage } from "@/components/providers/Language";

import { useApi } from "@/hooks/useApi";
import { translateScientific } from "@/services/scientificMessages";
import { Panel, Message, quietActionClass } from "@/components/ui/Workspace";

type CropActivity = {
  crop: string;
  available_kg: number;
  reserved_kg: number;
  dispatched_kg: number;
  received_kg: number;
  cancelled_kg: number;
  non_cancelled_kg: number;
  cancellation_share: number | null;
  orders: number;
};

type Activity = {
  status: string;
  simulation: boolean;
  generated_at: string;
  period_days: number;
  crops: CropActivity[];
  truncated: boolean;
  regional_demand: {
    status: string;
    reason?: string;
  };
  limitations: string[];
};

const format = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(value);

export default function MarketplaceIntelligence() {
  const { text, language } = useLanguage();
  const labels = {
    available: text("Available stock", "இருப்பு"),
    reserved: text("Reserved", "முன்பதிவு"),
    dispatched: text("Dispatched", "அனுப்பப்பட்டது"),
    received: text("Received", "பெறப்பட்டது"),
    cancelled: text("Cancelled", "ரத்தானது"),
  };
  const activity = useApi<Activity>("/marketplace/activity");
  const data = activity.data;
  const rows = data?.crops || [];

  const totals = rows.reduce(
    (sum, row) => ({
      available: sum.available + row.available_kg,
      reserved: sum.reserved + row.reserved_kg,
      dispatched: sum.dispatched + row.dispatched_kg,
      received: sum.received + row.received_kg,
      cancelled: sum.cancelled + row.cancelled_kg,
    }),
    {
      available: 0,
      reserved: 0,
      dispatched: 0,
      received: 0,
      cancelled: 0,
    },
  );

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">{text("Marketplace intelligence", "சந்தை நுண்ணறிவு")}</h2>
          <p className="text-sm text-muted-foreground">
            {text("Your inventory and simulated order activity", "உங்கள் கையிருப்பும் மாதிரி ஆர்டர் செயல்பாடும்")}
          </p>
        </div>
        <button className={quietActionClass} disabled={activity.loading} onClick={() => activity.reload()}>
          {text("Refresh activity", "செயல்பாட்டைப் புதுப்பிக்கவும்")}
        </button>
      </div>

      <Message loading={activity.loading} error={activity.error} />

      {data && (
        <>
          <p className="text-sm text-muted-foreground">
            {text(
              `Simulated reservations from the last ${data.period_days} days.`,
              `கடந்த ${data.period_days} நாட்களின் மாதிரி முன்பதிவுகள்.`,
            )}
          </p>

          {data.truncated && (
            <p role="alert">
              {text(
                "Results are incomplete because the listing limit was reached.",
                "பட்டியல் வரம்பை எட்டியதால் முடிவுகள் முழுமையாக இல்லை.",
              )}
            </p>
          )}

          {rows.length === 0 ? (
            <p>
              {text(
                "No marketplace activity recorded yet. Create a listing to begin tracking inventory.",
                "சந்தைச் செயல்பாடு பதிவாகவில்லை. கையிருப்பைக் கண்காணிக்க ஒரு விற்பனைப் பட்டியலை உருவாக்கவும்.",
              )}
            </p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
                  <article key={key} className="rounded-xl border border-border p-4">
                    <p className="text-sm">{labels[key]}</p>
                    <p className="text-2xl font-bold">{format(totals[key])} kg</p>
                  </article>
                ))}
              </div>

              <div
                className="overflow-x-auto"
                role="region"
                aria-label={text("Activity by crop", "பயிர் வாரியான செயல்பாடு")}
                tabIndex={0}
              >
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      {[
                        text("Crop", "பயிர்"),
                        ...Object.values(labels),
                        text("Cancellation share", "ரத்து பங்கு"),
                      ].map((label) => (
                        <th key={label} scope="col" className="p-3">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.crop} className="border-b border-border">
                        <th scope="row" className="p-3">
                          {text(row.crop, cropInTamil(row.crop))}
                        </th>
                        {[
                          row.available_kg,
                          row.reserved_kg,
                          row.dispatched_kg,
                          row.received_kg,
                          row.cancelled_kg,
                        ].map((value, index) => (
                          <td key={index} className="p-3">
                            {format(value)} kg
                          </td>
                        ))}
                        <td className="p-3">
                          {row.cancellation_share === null
                            ? text("Not available", "கிடைக்கவில்லை")
                            : format(row.cancellation_share * 100) + "%"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <section className="rounded-xl border border-border p-4">
            <h3 className="font-semibold">{text("Regional market demand", "வட்டாரச் சந்தைத் தேவை")}</h3>
            <p className="mt-2 text-sm">
              {translateScientific(language, data.regional_demand.reason || data.regional_demand.status)}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {text(
                "Wholesale prices and simulated reservations do not measure regional trading demand.",
                "மொத்த விலையும் மாதிரி முன்பதிவுகளும் வட்டாரச் சந்தைத் தேவையின் அளவீடுகள் அல்ல.",
              )}
            </p>
          </section>

          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">
              {text("Data reliability and limitations", "தரவின் நம்பகத்தன்மையும் வரம்புகளும்")}
            </summary>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              {data.limitations.map((item) => (
                <li key={item}>{translateScientific(language, item)}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </Panel>
  );
}
