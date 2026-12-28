"use client";
import type { FormEvent } from "react";
import { useDay } from "@/components/FieldFindings";
import { useLanguage } from "@/components/providers/Language";
import { actionClass, fieldClass } from "@/components/ui/Workspace";
import type { Diary, SaveRecord } from "./diaryRecords";

type SetupProps = { busy: boolean; save: SaveRecord; token: (name: string) => string };

export function PlotForm({
  busy,
  save,
  token,
  onInvalid,
}: SetupProps & { onInvalid: (message: string) => void }) {
  const { text } = useLanguage();
  function addPlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      f = new FormData(form);
    const lines = String(f.get("boundaries"))
      .trim()
      .split("\n")
      .map((row) => row.split(",").map((x) => x.trim()));
    if (lines.some((row) => row.length !== 2 || row.some((x) => !x || !Number.isFinite(Number(x))))) {
      onInvalid(
        text(
          "Enter one longitude, latitude pair per line.",
          "ஒவ்வொரு வரியிலும் தீர்க்கரேகை, அட்சரேகை இணையை உள்ளிடவும்.",
        ),
      );
      return;
    }
    const boundaries = lines.map((row) => row.map(Number));
    void save(
      "plot",
      "/plots",
      {
        requestId: token("plot"),
        name: f.get("name"),
        boundaries,
        location: { lng: boundaries[0][0], lat: boundaries[0][1] },
      },
      form,
    );
  }
  return (
    <details data-writes="" className="vision-panel p-5">
      <summary className="cursor-pointer font-semibold">
        {text("Register a plot within this field", "இந்த வயலுக்குள் ஒரு பகுதியைப் பதிவு செய்யவும்")}
      </summary>
      <p>
        {text(
          "Coordinates are owner entered. Every edge must stay inside the existing farm. Overlapping plots are not additional land.",
          "ஆயத்தொலைவுகள் உரிமையாளர் பதிவாகும். ஒவ்வொரு விளிம்பும் தற்போதைய வயலுக்குள் இருக்க வேண்டும். ஒன்றுடன் ஒன்று பொருந்தும் பகுதிகளைச் சேர்த்துப் பரப்பளவு கணக்கிட வேண்டாம்.",
        )}
      </p>
      <form onSubmit={addPlot} className="mt-4 grid gap-3">
        <label>
          {text("Plot name", "பகுதியின் பெயர்")}
          <input className={fieldClass} name="name" required maxLength={120} />
        </label>
        <label>
          {text(
            "Boundary: one longitude, latitude pair per line",
            "எல்லை: ஒவ்வொரு வரியிலும் தீர்க்கரேகை, அட்சரேகை இணை",
          )}
          <textarea className={fieldClass} name="boundaries" required rows={4} />
        </label>
        <button className={actionClass} disabled={busy}>
          {text("Save plot", "பகுதியைச் சேமிக்கவும்")}
        </button>
      </form>
    </details>
  );
}

export function SeasonForm({ busy, save, token, diary }: SetupProps & { diary: Diary | null }) {
  const { text } = useLanguage();
  const day = useDay();
  function addSeason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      f = new FormData(form);
    const crops = String(f.get("crops"))
      .split("\n")
      .filter((x) => x.trim())
      .map((row) => {
        const [crop, ...variety] = row.split(",");
        return { crop: crop.trim(), variety: variety.join(",").trim() };
      });
    void save(
      "season",
      "/seasons",
      {
        requestId: token("season"),
        name: f.get("name"),
        startDate: f.get("startDate"),
        mode: f.get("mode"),
        crops,
        ...(f.get("plotId") ? { plotId: f.get("plotId") } : {}),
        ...(f.get("previousSeasonId") ? { previousSeasonId: f.get("previousSeasonId") } : {}),
      },
      form,
    );
  }
  return (
    <details data-writes="" className="vision-panel p-5" open={!diary?.seasons.length}>
      <summary className="cursor-pointer font-semibold">
        {text("Start or record a crop season", "பயிர்ப் பருவத்தைப் பதிவு செய்யவும்")}
      </summary>
      <form onSubmit={addSeason} className="mt-4 grid gap-4 sm:grid-cols-2">
        <label>
          {text("Season name", "பருவத்தின் பெயர்")}
          <input className={fieldClass} name="name" required maxLength={120} />
        </label>
        <label>
          {text("Season starts", "பருவத் தொடக்கம்")}
          <input className={fieldClass} name="startDate" type="date" required />
        </label>
        <label>
          {text("Plot", "வயல் பகுதி")}
          <select aria-label={text("Plot", "வயல் பகுதி")} className={fieldClass} name="plotId">
            <option value="">{text("Whole registered field", "பதிவு செய்யப்பட்ட முழு வயல்")}</option>
            {diary?.plots.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name} · {p.area.toFixed(3)} ha
              </option>
            ))}
          </select>
        </label>
        <label>
          {text("Cropping system", "பயிரிடும் முறை")}
          <select aria-label={text("Cropping system", "பயிரிடும் முறை")} className={fieldClass} name="mode">
            <option value="single_crop">{text("Single crop", "தனிப்பயிர்")}</option>
            <option value="intercrop">{text("Intercropping", "ஊடுபயிர்")}</option>
          </select>
        </label>
        <label className="sm:col-span-2">
          {text("Crop, variety — one crop per line", "பயிர், ரகம் — ஒவ்வொரு வரியிலும் ஒரு பயிர்")}
          <textarea className={fieldClass} name="crops" rows={2} required maxLength={2000} />
        </label>
        <label>
          {text("Previous season for rotation (optional)", "பயிர் சுழற்சிக்கான முந்தைய பருவம் (விருப்பம்)")}
          <select
            aria-label={text(
              "Previous season for rotation (optional)",
              "பயிர் சுழற்சிக்கான முந்தைய பருவம் (விருப்பம்)",
            )}
            className={fieldClass}
            name="previousSeasonId"
          >
            <option value="">{text("Not linked", "இணைக்கப்படவில்லை")}</option>
            {diary?.seasons.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name} · {day(s.startDate)}
              </option>
            ))}
          </select>
        </label>
        <button className={actionClass} disabled={busy}>
          {text("Save season", "பருவத்தைச் சேமிக்கவும்")}
        </button>
      </form>
    </details>
  );
}
