"use client";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import { useLanguage } from "@/components/providers/Language";
import { actionClass, fieldClass, Panel, quietActionClass } from "@/components/ui/Workspace";
import { backendApi } from "@/services/api";
import DiarySpeech from "./DiarySpeech";
import { useDay } from "./FieldFindings";
import { formatMoney, kinds, today, weighed } from "./diaryRecords";
import type { RecordRow, SaveRecord, Season } from "./diaryRecords";

type FormProps = { season: Season; busy: boolean; save: SaveRecord; token: (name: string) => string };
type UploadPhoto = (eventId: string, file: File | undefined) => Promise<void>;

export function RecordForm({
  season,
  busy,
  save,
  token,
  onInvalid,
}: FormProps & { onInvalid: (message: string) => void }) {
  const { text, language } = useLanguage();
  const [kind, setKind] = useState("activity");
  const recordNote = useRef<HTMLTextAreaElement>(null);
  function addEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      f = new FormData(form),
      financial = ["expense", "sale", "receipt"].includes(kind),
      weight = weighed.includes(kind);
    const amount = String(f.get("amount") || "");
    if (financial && !/^\d{1,8}(\.\d{1,2})?$/.test(amount)) {
      onInvalid(
        text(
          "Enter rupees with at most two decimal places.",
          "ரூபாய் தொகையை அதிகபட்சம் இரண்டு தசம இடங்களுடன் உள்ளிடவும்.",
        ),
      );
      return;
    }
    const [whole, fraction = ""] = amount.split(".");
    void save(
      "event",
      `/seasons/${season._id}/events`,
      {
        requestId: token("event"),
        kind,
        date: f.get("date"),
        note: f.get("note"),
        ...(financial ? { amountPaise: Number(whole) * 100 + Number(fraction.padEnd(2, "0")) } : {}),
        ...(kind === "expense" ? { costClass: f.get("costClass"), category: f.get("category") } : {}),
        ...(String(f.get("quantity") || "")
          ? { quantity: Number(f.get("quantity")), unit: weight ? "kg" : f.get("unit") }
          : {}),
        ...(f.get("quality") ? { quality: f.get("quality") } : {}),
      },
      form,
    );
  }
  return (
    <Panel treatment="form" writes>
      <h3 className="text-xl font-semibold">{text("Add a dated record", "தேதியிட்ட பதிவைச் சேர்க்கவும்")}</h3>
      <form onSubmit={addEvent} className="mt-4 grid gap-4 sm:grid-cols-2">
        <label>
          {text("Record type", "பதிவு வகை")}
          <select
            aria-label={text("Record type", "பதிவு வகை")}
            className={fieldClass}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {kinds.map((k) => (
              <option key={k[0]} value={k[0]}>
                {text(k[1], k[2])}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text("Date", "தேதி")}
          <input
            className={fieldClass}
            name="date"
            type="date"
            min={season.startDate}
            max={today()}
            defaultValue={today()}
            required
          />
        </label>
        <label className="sm:col-span-2">
          {text("What happened?", "என்ன நடந்தது?")}
          <textarea ref={recordNote} name="note" className={fieldClass} maxLength={500} rows={2} />
        </label>
        <DiarySpeech key={season._id + ":" + language} input={recordNote} />
        {["sale", "receipt", "expense"].includes(kind) && (
          <label>
            {text("Actual amount (INR)", "உண்மையான தொகை (ரூபாய்)")}
            <input
              className={fieldClass}
              name="amount"
              type="number"
              min="0"
              max="99999999.99"
              step="0.01"
              required
            />
          </label>
        )}
        {kind === "expense" && (
          <>
            <label>
              {text("Cost class", "செலவு வகை")}
              <select aria-label={text("Cost class", "செலவு வகை")} className={fieldClass} name="costClass">
                <option value="variable">
                  {text("Variable (production-linked)", "உற்பத்தியுடன் மாறும் செலவு")}
                </option>
                <option value="fixed">
                  {text("Fixed / allocated overhead", "நிலையான / ஒதுக்கப்பட்ட பொதுச் செலவு")}
                </option>
              </select>
            </label>
            <label>
              {text("Category (labour, inputs, transport…)", "பிரிவு (கூலி, இடுபொருள், போக்குவரத்து…)")}
              <input className={fieldClass} name="category" maxLength={80} />
            </label>
          </>
        )}
        <label>
          {text("Quantity", "அளவு")}
          <input
            className={fieldClass}
            name="quantity"
            type="number"
            min={kind === "sale" ? "0.001" : "0"}
            max="1000000000"
            step="0.001"
            required={weighed.includes(kind)}
          />
        </label>
        <label>
          {text("Unit", "அலகு")}
          <select
            aria-label={text("Unit", "அலகு")}
            className={fieldClass}
            name="unit"
            disabled={weighed.includes(kind)}
          >
            {(weighed.includes(kind)
              ? ["kg"]
              : [...(kind === "irrigation" ? ["m3", "mm"] : []), "kg", "litre", "hour", "person_day", "count"]
            ).map((unit) => (
              <option key={unit} value={unit}>
                {unit === "m3"
                  ? text("Cubic metre", "கன மீட்டர்")
                  : unit === "mm"
                    ? text("Millimetre depth", "மி.மீ. ஆழம்")
                    : unit === "kg"
                      ? text("Kilogram", "கிலோகிராம்")
                      : unit === "litre"
                        ? text("Litre", "லிட்டர்")
                        : unit === "hour"
                          ? text("Hour", "மணி")
                          : unit === "person_day"
                            ? text("Person day", "ஒருவர் நாள்")
                            : text("Count", "எண்ணிக்கை")}
              </option>
            ))}
          </select>
        </label>
        {["harvest", "sale", "storage", "loss"].includes(kind) && (
          <label>
            {text("Quality / grade (your entry)", "தரம் (உங்கள் பதிவு)")}
            <input className={fieldClass} name="quality" maxLength={120} />
          </label>
        )}
        <button className={actionClass} disabled={busy}>
          {text("Save record", "பதிவைச் சேமிக்கவும்")}
        </button>
      </form>
    </Panel>
  );
}

function RecordPhoto({
  row,
  url,
  open,
  busy,
  upload,
}: {
  row: RecordRow;
  url: string;
  open: boolean;
  busy: boolean;
  upload: UploadPhoto;
}) {
  const { text } = useLanguage();
  if (row.photoSha256)
    return (
      <figure className="my-3">
        <Image
          unoptimized
          src={url}
          width={240}
          height={160}
          className="h-40 w-60 object-contain"
          alt={text(
            "Owner-uploaded field photo; not a diagnosis",
            "உரிமையாளர் பதிவேற்றிய வயல் படம்; நோயறிதல் அல்ல",
          )}
        />
        <figcaption>
          <a className="underline" href={url} target="_blank" rel="noopener noreferrer">
            {text("View original private photo", "தனிப்பட்ட அசல் படத்தைப் பார்க்கவும்")}
          </a>
          <p className="text-xs text-muted-foreground break-all">SHA-256: {row.photoSha256}</p>
        </figcaption>
      </figure>
    );
  if (!open || row.voidedAt) return null;
  return (
    <details data-writes="" className="my-3">
      <summary className="cursor-pointer underline">
        {text("Attach a private field photo", "தனிப்பட்ட வயல் படத்தை இணைக்கவும்")}
      </summary>
      <p className="text-sm text-muted-foreground">
        {text(
          "PNG/JPEG, up to 1 MiB and 8 million pixels (4096 per side). Up to 4 MiB per season. Stored unchanged, owner-only, never used for research or diagnosis automatically.",
          "PNG/JPEG: அதிகபட்சம் 1 MiB, 80 இலட்சம் பிக்சல்கள் (ஒரு பக்கம் 4096). ஒரு பருவத்திற்கு 4 MiB வரை. அசல் மாறாமல், உரிமையாளருக்கு மட்டும் சேமிக்கப்படும். தானாக ஆராய்ச்சி அல்லது நோயறிதலுக்குப் பயன்படுத்தப்படாது.",
        )}
      </p>
      <label data-writes="">
        {text("Photo for this record", "இந்தப் பதிவுக்கான படம்")}
        <input
          className={fieldClass}
          type="file"
          accept="image/png,image/jpeg"
          disabled={busy}
          onChange={(e) => void upload(row._id, e.target.files?.[0])}
        />
      </label>
    </details>
  );
}

export function RecordList({
  season,
  base,
  busy,
  save,
  upload,
}: {
  season: Season;
  base: string;
  busy: boolean;
  save: SaveRecord;
  upload: UploadPhoto;
}) {
  const { text, language } = useLanguage();
  const day = useDay();
  const money = (value: number) => formatMoney(value, text, language);
  const label = (code: string) => {
    const row = kinds.find((entry) => entry[0] === code);
    return row ? text(row[1], row[2]) : code;
  };
  const photoUrl = (eventId: string) =>
    `${backendApi.defaults.baseURL || "/api"}${base}/seasons/${season._id}/events/${eventId}/photo`;
  return (
    <Panel>
      <h3 className="text-xl font-semibold">
        {text("Chronological season diary", "பருவத்தின் காலவரிசைக் குறிப்பேடு")}
      </h3>
      {season.events.length === 0 && (
        <p>
          {text(
            "No entries yet. Nothing has been inferred.",
            "இதுவரை பதிவுகள் இல்லை. எந்த மதிப்பும் ஊகிக்கப்படவில்லை.",
          )}
        </p>
      )}
      <ol className="mt-4 divide-y divide-border">
        {season.events.map((row) => (
          <li key={row._id} className="py-4">
            <p>
              <time dateTime={row.date}>{day(row.date)}</time> · {label(row.kind)}{" "}
              {row.voidedAt &&
                text("— corrected; excluded from totals", "— திருத்தப்பட்டது; மொத்தத்தில் சேர்க்கப்படவில்லை")}
            </p>
            <p className="whitespace-pre-wrap break-words">{row.note}</p>
            <p>
              {[
                row.quantity !== undefined && `${row.quantity.toLocaleString("en-IN")} ${row.unit}`,
                row.amountPaise !== undefined && money(row.amountPaise),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <RecordPhoto
              row={row}
              url={photoUrl(row._id)}
              open={season.status === "open"}
              busy={busy}
              upload={upload}
            />
            {row.voidReason && <p>{row.voidReason}</p>}
            {!row.voidedAt && season.status === "open" && (
              <details data-writes="">
                <summary className="cursor-pointer underline">
                  {text("Correct this record", "இந்தப் பதிவைத் திருத்தவும்")}
                </summary>
                <form
                  className="mt-2 flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save("void", `/seasons/${season._id}/events/${row._id}/void`, {
                      reason: new FormData(e.currentTarget).get("reason"),
                    });
                  }}
                >
                  <label>
                    {text("Reason", "காரணம்")}
                    <input className={fieldClass} name="reason" required maxLength={120} />
                  </label>
                  <button className={quietActionClass} disabled={busy}>
                    {text("Void and retain original", "அசலைப் பாதுகாத்துத் திருத்தவும்")}
                  </button>
                </form>
              </details>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function CloseSeason({ season, busy, save, token }: FormProps) {
  const { text } = useLanguage();
  return (
    <details data-writes="" className="vision-panel p-5">
      <summary className="cursor-pointer font-semibold">
        {text(
          "Close season and confirm accounting completeness",
          "பருவத்தை முடித்துக் கணக்குகளின் முழுமையை உறுதிப்படுத்தவும்",
        )}
      </summary>
      <p>
        {text(
          "Closure locks records. Review corrections first. Tick only what is complete; missing costs are not estimated.",
          "பருவத்தை முடித்த பின் பதிவுகளை மாற்ற முடியாது. திருத்தங்களை முதலில் சரிபார்க்கவும். முழுமையானவற்றை மட்டும் உறுதிப்படுத்தவும்; விடுபட்ட செலவுகள் மதிப்பிடப்படாது.",
        )}
      </p>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void save("close", `/seasons/${season._id}/close`, {
            requestId: token("close"),
            revision: season.revision,
            endDate: f.get("endDate"),
            expensesComplete: f.get("expensesComplete") === "on",
            receiptsComplete: f.get("receiptsComplete") === "on",
          });
        }}
      >
        <label className="block">
          {text("Season ended", "பருவம் முடிந்த தேதி")}
          <input
            className={fieldClass}
            name="endDate"
            type="date"
            min={season.startDate}
            max={today()}
            defaultValue={today()}
            required
          />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="expensesComplete" />
          {text(
            "All expenses, including allocated fixed costs, are recorded",
            "ஒதுக்கப்பட்ட நிலையான செலவுகள் உட்பட அனைத்துச் செலவுகளும் பதிவாகியுள்ளன",
          )}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="receiptsComplete" />
          {text("All season receipts are recorded once", "அனைத்துப் பருவ வரவுகளும் ஒருமுறை பதிவாகியுள்ளன")}
        </label>
        <button className={actionClass} disabled={busy}>
          {text("Close this season", "இந்தப் பருவத்தை முடிக்கவும்")}
        </button>
      </form>
    </details>
  );
}
