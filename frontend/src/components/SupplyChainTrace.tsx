"use client";

import { cropInTamil } from "@/services/crops";
import { useLanguage } from "@/components/providers/Language";
import { useState } from "react";
import { useDay } from "@/components/FieldFindings";
import type { FormEvent } from "react";
import { backendApi, errorMessage } from "@/services/api";
import { actionClass, quietActionClass, Message } from "@/components/ui/Workspace";

type Inspection = {
  condition: string;
  notes: string;
  at: string;
  verification: string;
};

type Trace = {
  status: string;
  simulation: boolean;
  batch_reference: string;
  order_reference: string;
  crop: string;
  listed_at?: string | null;
  delisted_at?: string | null;
  quantity_kg: number | null;
  harvest_date: string | null;
  quality: {
    grade: string | null;
    verification: string;
    seller_inspection: Inspection | null;
    buyer_inspection: Inspection | null;
  };
  fulfillment_status: string;
  events: { status: string; at: string; inventory_delta_kg?: number }[];
  issues: string[];
  limitations: string[];
};

const labels: Record<string, [string, string]> = {
  listed: ["Listing created", "விற்பனைப் பட்டியல் உருவாக்கப்பட்டது"],
  delisted: ["Listing withdrawn by seller", "விற்பனையாளர் பட்டியலைத் திரும்பப் பெற்றார்"],
  reserved: ["Order reserved", "ஆர்டர் ஒதுக்கப்பட்டது"],
  dispatched: ["Dispatched by seller", "விற்பனையாளர் அனுப்பினார்"],
  received: ["Receipt confirmed by buyer", "வாங்குபவர் பெறுதலை உறுதிசெய்தார்"],
  cancelled: ["Reservation cancelled", "ஒதுக்கீடு ரத்து செய்யப்பட்டது"],
};

export default function SupplyChainTrace({
  orderId,
  participant,
}: {
  orderId: string;
  participant: "seller" | "buyer";
}) {
  const [trace, setTrace] = useState<Trace | null>(null);
  const { t, text, language } = useLanguage();
  const day = useDay();
  const timestamp = (value: string) =>
    new Date(value).toLocaleString(language === "ta" ? "ta-IN" : "en-IN", { timeZone: "Asia/Kolkata" });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setOpen(true);
    setBusy(true);
    setError("");
    setTrace(null);

    try {
      const response = await backendApi.get("/marketplace/orders/" + orderId + "/trace");
      setTrace(response.data.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function recordInspection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    setBusy(true);
    setError("");

    try {
      await backendApi.post("/marketplace/orders/" + orderId + "/inspection", {
        condition: form.get("condition"),
        notes: form.get("notes"),
      });

      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!trace) return;

    const blob = new Blob([JSON.stringify(trace, null, 2)], { type: "application/json" });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `agrivision-trace-${orderId}.json`;
    link.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="space-y-4 agri-insight">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="font-semibold">{t("supplyRecord")}</h4>

        <button
          type="button"
          className={quietActionClass}
          disabled={busy}
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : void load())}
        >
          {t(open ? "closeRecord" : "openRecord")}
        </button>
      </div>

      {open && (
        <>
          <Message error={error} loading={busy} />

          {trace && (
            <>
              <p className="border-s-2 border-primary/50 ps-3 text-sm text-muted-foreground">
                {t("supplyNotice")}
              </p>
              <p className="text-sm font-medium">
                {trace.status === "available" ? t("recordValid") : t("recordReview")}
              </p>

              <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-muted-foreground">{t("crop")}</dt>
                  <dd>{text(trace.crop, cropInTamil(trace.crop))}</dd>
                </div>

                <div>
                  <dt className="text-sm text-muted-foreground">{text("Quantity", "அளவு")}</dt>
                  <dd>{trace.quantity_kg ?? "Not recorded"} kg</dd>
                </div>

                <div>
                  <dt className="text-sm text-muted-foreground">{text("Harvest date", "அறுவடை தேதி")}</dt>
                  <dd>{trace.harvest_date ? day(trace.harvest_date) : text("Not recorded", "பதிவு இல்லை")}</dd>
                </div>

                <div>
                  <dt className="text-sm text-muted-foreground">
                    {text("Declared quality", "தெரிவித்த தரம்")}
                  </dt>
                  <dd>{trace.quality.grade ?? text("Not recorded", "பதிவு இல்லை")}</dd>
                </div>

                <div className="sm:col-span-2">
                  <dt className="text-sm text-muted-foreground">
                    {text("Batch reference", "சரக்குத் தொகுப்பு குறிப்பு")}
                  </dt>
                  <dd className="break-all font-mono text-xs">{trace.batch_reference}</dd>
                </div>

                <div className="sm:col-span-2">
                  <dt className="text-sm text-muted-foreground">{text("Order reference", "ஆர்டர் குறிப்பு")}</dt>
                  <dd className="break-all font-mono text-xs">{trace.order_reference}</dd>
                </div>
              </dl>

              <h5 className="font-semibold">{text("Quality inspection history", "தர ஆய்வு வரலாறு")}</h5>

              {(
                [
                  ["Seller inspection", trace.quality.seller_inspection],
                  ["Buyer receipt inspection", trace.quality.buyer_inspection],
                ] as const
              ).map(([label, record]) => (
                <div key={label} className="rounded-lg border border-border p-3">
                  <h6 className="font-medium">{label}</h6>

                  {record ? (
                    <>
                      <p>{record.condition.replaceAll("_", " ")}</p>
                      <p className="text-sm">{record.notes || "No notes"}</p>
                      <p className="text-xs text-muted-foreground">{new Date(record.at).toLocaleString()}</p>
                      <p className="text-xs">
                        {text("Participant-declared condition", "பங்கேற்பாளர் தெரிவித்த நிலை")}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm">{text("Not recorded", "பதிவு செய்யப்படவில்லை")}</p>
                  )}
                </div>
              ))}

              {(participant === "seller"
                ? trace.fulfillment_status === "reserved" && !trace.quality.seller_inspection
                : trace.fulfillment_status === "received" && !trace.quality.buyer_inspection) && (
                <form data-writes="" onSubmit={recordInspection} className="space-y-3">
                  <label className="block">
                    {text("Observed condition", "கண்டறிந்த நிலை")}
                    <select
                      name="condition"
                      required
                      className="block w-full rounded-lg border border-border bg-background p-2"
                    >
                      <option value="">{text("Select condition", "நிலையைத் தேர்ந்தெடுக்கவும்")}</option>
                      <option value="satisfactory">{text("Satisfactory", "திருப்திகரமானது")}</option>
                      <option value="damaged">{text("Damaged", "சேதமடைந்தது")}</option>
                      <option value="mixed">{text("Mixed condition", "கலப்பான நிலை")}</option>
                      <option value="not_assessed">{text("Not assessed", "மதிப்பிடப்படவில்லை")}</option>
                    </select>
                  </label>

                  <label className="block">
                    {text("Inspection notes", "ஆய்வுக் குறிப்புகள்")}
                    <textarea
                      name="notes"
                      maxLength={500}
                      className="block w-full rounded-lg border border-border bg-background p-2"
                    />
                  </label>

                  <p className="text-xs text-muted-foreground">
                    {text(
                      "Submitted records cannot be edited. This is not independent quality certification.",
                      "சமர்ப்பித்த பதிவுகளைத் திருத்த முடியாது. இது சுயாதீனத் தரச் சான்றிதழ் அல்ல.",
                    )}
                  </p>

                  <button className={actionClass} disabled={busy}>
                    {text("Record inspection", "ஆய்வைப் பதிவு செய்யவும்")}
                  </button>
                </form>
              )}

              <h5 className="font-semibold">{text("Fulfillment timeline", "ஆர்டர் நிகழ்வுகளின் காலவரிசை")}</h5>

              <ol className="ml-2 space-y-4 border-l-2 border-primary pl-5">
                {[
                  ...(trace.listed_at
                    ? [{ status: "listed", at: trace.listed_at, inventory_delta_kg: undefined }]
                    : []),
                  ...trace.events,
                  ...(trace.delisted_at
                    ? [{ status: "delisted", at: trace.delisted_at, inventory_delta_kg: undefined }]
                    : []),
                ]
                  .sort((a, b) => a.at.localeCompare(b.at))
                  .map((event, index) => (
                    <li key={`${event.at}-${index}`}>
                      <p className="font-medium">
                        {labels[event.status] ? text(...labels[event.status]) : event.status}
                      </p>
                      <time dateTime={event.at} className="text-sm text-muted-foreground">
                        {timestamp(event.at)} IST
                      </time>
                      {typeof event.inventory_delta_kg === "number" && (
                        <p className="text-sm">
                          {text("Available listing stock change", "விற்பனைப் பட்டியலின் கையிருப்பு மாற்றம்")}:{" "}
                          {event.inventory_delta_kg > 0 ? "+" : ""}
                          {event.inventory_delta_kg} kg
                        </p>
                      )}
                    </li>
                  ))}
              </ol>

              {trace.issues.length > 0 && (
                <div role="alert">
                  <h5 className="font-semibold">{text("Record issues", "பதிவுச் சிக்கல்கள்")}</h5>
                  {trace.issues.map((issue, index) => (
                    <p key={index}>{issue}</p>
                  ))}
                </div>
              )}

              <div className="space-y-1 text-xs text-muted-foreground">
                {trace.limitations.map((item) => (
                  <p key={item}>{item}</p>
                ))}
              </div>

              <div className="flex flex-wrap gap-3">
                <button type="button" className={quietActionClass} onClick={() => void load()}>
                  {text("Refresh record", "பதிவைப் புதுப்பிக்கவும்")}
                </button>

                <button type="button" className={quietActionClass} onClick={download}>
                  {t("exportRecord")}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
