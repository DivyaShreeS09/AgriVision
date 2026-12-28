"use client";
import { useRef, useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { cropInTamil } from "@/services/crops";
import { useSession } from "./providers/Session";
import { useDay } from "./FieldFindings";
import { useApi } from "@/hooks/useApi";
import { backendApi, errorMessage } from "@/services/api";
import { fieldClass, Message, quietActionClass } from "@/components/ui/Workspace";
import DataTableRegion from "@/components/ui/DataTableRegion";
import SeasonEvidence from "./SeasonEvidence";
import FarmGeography from "./FarmGeography";
import FieldSensors from "./FieldSensors";
import CropCases from "./CropCases";
import RadarCatalogue from "./RadarCatalogue";
import OfflineDiary, { useOfflineDiary } from "./OfflineDiary";
import { PlotForm, SeasonForm } from "./DiarySetup";
import { CloseSeason, RecordForm, RecordList } from "./SeasonRecords";
import SeasonAccounts from "./SeasonAccounts";
import { formatMoney } from "./diaryRecords";
import type { Diary, Season } from "./diaryRecords";
export default function FarmDiary({ farmId }: { farmId: string }) {
  const { text, language } = useLanguage();
  const base = "/farms/" + farmId + "/lifecycle";
  const [cursor, setCursor] = useState(""),
    [picked, setSelected] = useState<string | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const pending = useRef<Record<string, string>>({});
  const diary = useApi<Diary>(base + (cursor ? "?before=" + encodeURIComponent(cursor) : ""));
  // The running season opens first. An empty choice stays empty.
  const selected = picked ?? diary.data?.seasons.find((row) => row.status === "open")?._id ?? "";
  const season = useApi<Season>(selected ? base + "/seasons/" + selected : null);
  const offline = useOfflineDiary(farmId, () => {
    diary.reload();
    season.reload();
  });
  const day = useDay(),
    session = useSession();
  const money = (value: number | null | undefined) => formatMoney(value, text, language);
  const roundRupee = (paise: number | null | undefined) => paise && Math.round(paise / 100) * 100;
  const token = (name: string) => pending.current[name] || (pending.current[name] = crypto.randomUUID());
  async function mutate(name: string, path: string, data: unknown, form?: HTMLFormElement) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (name === "event" && (await offline.capture(path, data))) {
        delete pending.current[name];
        form?.reset();
        setMessage("queued");
        return;
      }
      await backendApi.post(base + path, data);
      delete pending.current[name];
      diary.reload();
      if (selected) season.reload();
      form?.reset();
      setMessage("saved");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function download(format: "csv" | "json") {
    setBusy(true);
    setError("");
    try {
      const response = await backendApi.get(
        `${base}/seasons/${selected}/export?format=${format}&language=${language}`,
        { responseType: "blob" },
      );
      const url = URL.createObjectURL(response.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `AgriVision-season-${selected}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function uploadPhoto(eventId: string, file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 1024 * 1024) {
      setError(
        text(
          "Choose a PNG or JPEG up to 1 MiB. Originals are not resized or changed.",
          "1 MiB வரை உள்ள PNG அல்லது JPEG படத்தைத் தேர்ந்தெடுக்கவும். அசல் படத்தின் அளவோ உள்ளடக்கமோ மாற்றப்படாது.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await backendApi.post(`${base}/seasons/${selected}/events/${eventId}/photo`, file, {
        headers: { "Content-Type": file.type },
      });
      season.reload();
      setMessage("saved");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={text("Farm diary and accounts", "பண்ணைக் குறிப்பேடும் கணக்குகளும்")} className="space-y-5">
      <div>
        <h2 className="vision-display">
          {text("Farm diary & seasonal accounts", "பண்ணைக் குறிப்பேடும் பருவக் கணக்குகளும்")}
        </h2>
        <p className="text-muted-foreground">
          {text(
            "Record what happened and what you spent or received. These are your entries, not satellite measurements or predictions.",
            "நடந்த பணிகள், செலவுகள் மற்றும் வரவுகளைப் பதிவு செய்யவும். இவை உங்கள் பதிவுகள்; செயற்கைக்கோள் அளவீடுகளோ முன்னறிவிப்புகளோ அல்ல.",
          )}
        </p>
      </div>
      <nav className="vision-diary-nav" aria-label={text("Field tools", "வயல் கருவிகள்")}>
        {[
          ["geography", text("Boundary & plots", "எல்லையும் நிலப் பிரிவுகளும்")],
          ["sensors", text("Sensors", "உணரிகள்")],
          ["cases", text("Private crop cases", "தனிப்பட்ட பயிர் பதிவுகள்")],
          ["radar", text("Radar", "ரேடார்")],
          ...(session.data?.demo ? [] : [["offline", text("Device drafts", "சாதன வரைவுகள்")]]),
        ].map(([id, label]) => (
          <a
            key={id}
            href={"#diary-" + farmId + "-" + id}
            onClick={() => {
              const target = document.getElementById("diary-" + farmId + "-" + id);
              const disclosure = target?.querySelector("details");
              if (disclosure) disclosure.open = true;
            }}
          >
            {label}
          </a>
        ))}
      </nav>
      <Message error={error || diary.error} loading={diary.loading} />
      <p role="status">
        {message === "saved"
          ? text("Saved as a farmer-entered record.", "விவசாயி உள்ளிட்ட பதிவாகச் சேமிக்கப்பட்டது.")
          : message === "queued"
            ? text(
                "Device draft saved; synchronize before it appears in accounts.",
                "சாதன வரைவு சேமிக்கப்பட்டது; கணக்கில் சேர ஒத்திசைக்கவும்.",
              )
            : null}
      </p>
      {diary.data?.legacyPlantingProfile && (
        <p className="vision-rail">
          {text("Planted, from crop planning", "பயிர்த் திட்டமிடலில் பதிவான நடவு")}:{" "}
          {text(diary.data.legacyPlantingProfile.crop, cropInTamil(diary.data.legacyPlantingProfile.crop))} ·{" "}
          {day(diary.data.legacyPlantingProfile.plantingDate)}
        </p>
      )}
      <PlotForm busy={busy} save={mutate} token={token} onInvalid={setError} />
      <SeasonForm busy={busy} save={mutate} token={token} diary={diary.data} />
      <label className="block">
        {text("Season history", "பருவ வரலாறு")}
        <select
          aria-label={text("Season history", "பருவ வரலாறு")}
          className={fieldClass}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">{text("Choose a season", "பருவத்தைத் தேர்ந்தெடுக்கவும்")}</option>
          {diary.data?.seasons.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name} · {day(s.startDate)} ·{" "}
              {s.status === "closed" ? text("Closed", "முடிக்கப்பட்டது") : text("Open", "நடப்பில் உள்ளது")}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-3">
        {cursor && (
          <button
            className={quietActionClass}
            onClick={() => {
              setCursor("");
              setSelected("");
            }}
          >
            {text("Latest seasons", "சமீபத்திய பருவங்கள்")}
          </button>
        )}
        {diary.data?.nextCursor && (
          <button
            className={quietActionClass}
            onClick={() => {
              setCursor(diary.data!.nextCursor!);
              setSelected("");
            }}
          >
            {text("Older seasons", "முந்தைய பருவங்கள்")}
          </button>
        )}
      </div>
      {!!diary.data?.seasons.length && (
        <DataTableRegion label={text("Season comparison", "பருவங்களின் ஒப்பீடு")}>
          <table className="w-full text-left text-sm">
            <caption className="py-3 text-left">
              {text(
                "Compare recorded outcomes. Different crops, areas and incomplete records limit interpretation.",
                "பதிவு செய்த முடிவுகளை ஒப்பிடவும். பயிர், பரப்பு மற்றும் முழுமையற்ற பதிவுகள் மாறுபடுவதால் கவனமாகப் பொருள் கொள்ளவும்.",
              )}
            </caption>
            <thead>
              <tr>
                {[
                  text("Season", "பருவம்"),
                  text("Crops", "பயிர்கள்"),
                  "ha",
                  text("Expenses", "செலவுகள்"),
                  text("Harvest kg", "அறுவடை கிலோ"),
                  text("Recorded cost / ha", "பதிவுச் செலவு / ஹெக்டேர்"),
                  text("Net margin", "நிகர வரவு மீதி"),
                ].map((h) => (
                  <th key={h} scope="col" className="p-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {diary.data.seasons.map((s) => (
                <tr key={s._id} className="border-t border-border">
                  <th scope="row" className="p-3">
                    <button className="underline" onClick={() => setSelected(s._id)}>
                      {s.name}
                    </button>
                    <p>{day(s.startDate)}</p>
                  </th>
                  <td className="p-3">
                    {s.crops.map((c) => (language === "ta" ? cropInTamil(c.crop) : c.crop)).join(", ")}
                  </td>
                  <td className="p-3">{s.summary.areaHa.toFixed(2)}</td>
                  <td className="p-3">{money(s.summary.expensePaise)}</td>
                  <td className="p-3">{s.summary.harvestKg.toLocaleString("en-IN")}</td>
                  <td className="p-3">{money(roundRupee(s.summary.recordedCostPerHaPaise))}</td>
                  <td className="p-3">{money(s.summary.netMarginPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableRegion>
      )}
      {selected && (
        <>
          <Message error={season.error} loading={season.loading} />
          {season.data && (
            <>
              {season.data.status === "open" && (
                <RecordForm
                  season={season.data}
                  busy={busy}
                  save={mutate}
                  token={token}
                  onInvalid={setError}
                />
              )}
              <SeasonEvidence
                key={selected}
                farmId={farmId}
                seasonId={selected}
                plotId={season.data.plotId}
                startDate={season.data.startDate}
                endDate={season.data.endDate}
                revision={season.data.revision}
                open={season.data.status === "open"}
                reload={season.reload}
              />
              <SeasonAccounts season={season.data} busy={busy} download={download} />
              <RecordList season={season.data} base={base} busy={busy} save={mutate} upload={uploadPhoto} />
              {season.data.status === "open" && (
                <CloseSeason season={season.data} busy={busy} save={mutate} token={token} />
              )}
            </>
          )}
        </>
      )}
      <div id={"diary-" + farmId + "-geography"}>
        <FarmGeography
          key={farmId + ":" + (diary.data?.plots.length || 0) + ":" + (diary.data?.seasons.length || 0)}
          farmId={farmId}
        />
      </div>
      <div id={"diary-" + farmId + "-sensors"}>
        <FieldSensors farmId={farmId} />
      </div>
      <div id={"diary-" + farmId + "-cases"}>
        <CropCases farmId={farmId} />
      </div>
      <div id={"diary-" + farmId + "-radar"}>
        <RadarCatalogue farmId={farmId} />
      </div>
      <div id={"diary-" + farmId + "-offline"}>
        <OfflineDiary queue={offline} />
      </div>
    </section>
  );
}
