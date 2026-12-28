"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useLanguage } from "@/components/providers/Language";
import { quietActionClass, fieldClass } from "@/components/ui/Workspace";
import { backendApi } from "@/services/api";

function imageType(header: Uint8Array) {
  const begins = (bytes: number[]) => bytes.every((byte, index) => header[index] === byte);
  if (begins([255, 216, 255])) return "image/jpeg";
  if (begins([137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
  if (begins([82, 73, 70, 70]) && [87, 69, 66, 80].every((byte, index) => header[index + 8] === byte))
    return "image/webp";
}

type Sample = {
  status: "available";
  index: number;
  total: number;
  expected: string;
  preview_jpeg: string;
  result: { decision: "candidate" | "abstained"; label?: string };
  source: string;
  licence: string;
  evaluation: {
    rows: string[];
    columns: string[];
    confusion: number[][];
    accepted: number;
    counts: { test: number };
  };
};

export default function CropPhotoCheck({ farmId }: { farmId: string }) {
  const { text } = useLanguage();
  const [file, setFile] = useState<File>();
  const [result, setResult] = useState<{ file: File; error?: string; width?: number; height?: number }>();
  const [sample, setSample] = useState<Sample>();
  const [researchStatus, setResearchStatus] = useState<"idle" | "loading" | "unavailable" | "unsupported">(
    "idle",
  );
  const label = (value: string) =>
    (
      ({
        "Bacterial leaf blight": text("Bacterial leaf blight", "பாக்டீரியா இலைக் கருகல்"),
        "Brown spot": text("Brown spot", "பழுப்பு புள்ளி"),
        "Leaf smut": text("Leaf smut", "இலைக் கரிப்பூட்டை"),
        Abstained: text("Abstained", "முடிவு வழங்கப்படவில்லை"),
      }) as Record<string, string>
    )[value] || value;
  async function loadSample(index: number) {
    setResearchStatus("loading");
    try {
      const { data } = await backendApi.post<{ data: Sample | { status: "unavailable"; reason?: string } }>(
        "/intelligence/" + farmId + "/rice-research",
        { index },
      );
      if (data.data.status === "available") {
        setSample(data.data);
        setResearchStatus("idle");
      } else {
        setSample(undefined);
        setResearchStatus(data.data.reason === "unsupported_crop" ? "unsupported" : "unavailable");
      }
    } catch {
      setSample(undefined);
      setResearchStatus("unavailable");
    }
  }
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    async function inspect(input: File) {
      if (input.size > 8 * 1024 * 1024) return { error: "size" };
      const type = imageType(new Uint8Array(await input.slice(0, 12).arrayBuffer()));
      if (!type || (input.type && input.type !== type)) return { error: "type" };
      const bitmap = await createImageBitmap(input);
      const { width, height } = bitmap;
      bitmap.close();
      return { width, height, error: Math.min(width, height) < 320 ? "small" : undefined };
    }
    void inspect(file).then(
      (data) => {
        if (!cancelled) setResult({ file, ...data });
      },
      () => {
        if (!cancelled) setResult({ file, error: "decode" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [file]);
  const checked = result?.file === file ? result : undefined;
  const errors: Record<string, string> = {
    size: text("Choose a file no larger than 8 MB.", "8 MB அளவுக்குள் உள்ள கோப்பைத் தேர்ந்தெடுங்கள்."),
    type: text("Choose a JPEG, PNG or WebP photo.", "JPEG, PNG அல்லது WebP படத்தைத் தேர்ந்தெடுங்கள்."),
    small: text(
      "Retake the photo at a larger size. Each side needs at least 320 pixels for this file check.",
      "பெரிய அளவில் மீண்டும் படம் எடுங்கள். இந்தக் கோப்புச் சோதனைக்கு இரு பக்கங்களிலும் குறைந்தது 320 பிக்சல்கள் தேவை.",
    ),
    decode: text("The browser could not open this photo.", "இந்தப் படத்தை உலாவியால் திறக்க முடியவில்லை."),
  };
  return (
    <details className="agri-panel space-y-3 p-5 md:p-7">
      <summary className="cursor-pointer text-xl font-semibold">
        {text("Crop photo preparation", "பயிர் படம் தயாரித்தல்")}
      </summary>
      <p className="text-sm">
        {text(
          "Check the file before showing it to an agricultural expert. The browser keeps the photo on this device.",
          "வேளாண் நிபுணரிடம் காட்டுவதற்கு முன் கோப்பைச் சோதியுங்கள். படம் இந்தச் சாதனத்திலேயே இருக்கும்.",
        )}
      </p>
      <label className="block">
        {text("Choose a crop or leaf photo", "பயிர் அல்லது இலைப் படத்தைத் தேர்ந்தெடுக்கவும்")}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className={fieldClass}
          onChange={(event) => setFile(event.target.files?.[0])}
        />
      </label>
      {file && !checked && (
        <p role="status">{text("Checking the photo file…", "படக் கோப்பு சோதிக்கப்படுகிறது…")}</p>
      )}
      {checked?.error && <p role="alert">{errors[checked.error]}</p>}
      {checked && !checked.error && (
        <p role="status">
          {text("Readable photo file", "படக் கோப்பைப் படிக்க முடிகிறது")} · {checked.width} × {checked.height} px
        </p>
      )}
      <p>
        {text(
          "Disease screening is unavailable. AgriVision has no field-validated classifier for this workflow. Ask an agricultural expert if you see symptoms.",
          "நோய் ஆய்வு கிடைக்கவில்லை. இந்தப் பணிக்கு வயல் தரவில் சரிபார்க்கப்பட்ட மாதிரி AgriVision-இல் இல்லை. அறிகுறிகள் இருந்தால் வேளாண் நிபுணரை அணுகவும்.",
        )}
      </p>
      <details className="space-y-3 border-t border-border pt-3">
        <summary className="cursor-pointer font-semibold">
          {text("Rice photo research demonstration", "நெல் பட ஆய்வு விளக்கம்")}
        </summary>
        <p>
          {text(
            "Uses held-out UCI rice-leaf images only. The candidate distinguishes three known disease labels on controlled backgrounds. Healthy leaves and field photographs are outside this benchmark.",
            "பயிற்சிக்குப் பயன்படுத்தாத UCI நெல் இலைப் படங்கள் மட்டுமே இதில் உள்ளன. கட்டுப்படுத்தப்பட்ட பின்னணியில் மூன்று அறியப்பட்ட நோய் வகைகள் உள்ளன. ஆரோக்கியமான இலைகளும் வயல் படங்களும் இந்த மதிப்பீட்டில் இல்லை.",
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {(!sample || sample.index > 0) && (
            <button
              type="button"
              className={quietActionClass}
              disabled={researchStatus === "loading"}
              onClick={() => void loadSample(sample ? sample.index - 1 : 0)}
            >
              {sample
                ? text("Previous sample", "முந்தைய மாதிரி")
                : text("Load research sample", "ஆய்வு மாதிரியை ஏற்றவும்")}
            </button>
          )}
          {sample && sample.index + 1 < sample.total && (
            <button
              type="button"
              className={quietActionClass}
              disabled={researchStatus === "loading"}
              onClick={() => void loadSample(sample.index + 1)}
            >
              {text("Next sample", "அடுத்த மாதிரி")}
            </button>
          )}
        </div>
        {researchStatus === "loading" && (
          <p role="status">{text("Running the benchmark candidate…", "ஆய்வு மாதிரி இயக்கப்படுகிறது…")}</p>
        )}
        {researchStatus === "unsupported" && (
          <p role="status">
            {text(
              "The available research corpus covers rice only.",
              "கிடைக்கும் ஆய்வுத் தொகுப்பு நெல்லுக்கு மட்டுமே பொருந்தும்.",
            )}
          </p>
        )}
        {researchStatus === "unavailable" && (
          <p role="status">
            {text("The local research artifact is unavailable.", "உள்ளூர் ஆய்வு மாதிரித் தொகுப்பு கிடைக்கவில்லை.")}
          </p>
        )}
        {sample && (
          <div className="space-y-3">
            <Image
              width={96}
              height={96}
              unoptimized
              src={"data:image/jpeg;base64," + sample.preview_jpeg}
              alt={text("Held-out UCI rice leaf research image", "UCI நெல் இலை ஆய்வுப் படம்")}
              className="size-36 rounded-lg border border-border object-contain"
            />
            <p role="status">
              {sample.index + 1}/{sample.total} · {text("Dataset label", "தரவுத்தொகுப்பு வகை")}{" "}
              {label(sample.expected)} ·{text("Candidate result", "ஆய்வு மாதிரி முடிவு")}{" "}
              {label(sample.result.label || "Abstained")}
            </p>
            <p className="text-sm">
              {text("Prajapati, Shah and Dabhi", "பிரஜாபதி, ஷா மற்றும் தாபி")} ·{" "}
              <a className="underline" href={sample.source}>
                UCI Rice Leaf Diseases
              </a>{" "}
              ·{" "}
              <a className="underline" href={sample.licence}>
                CC BY 4.0
              </a>
            </p>
            <div
              className="overflow-x-auto"
              role="region"
              aria-label={text("Holdout results", "சோதனை முடிவுகள்")}
              tabIndex={0}
            >
              <table className="text-left text-sm">
                <caption>
                  {text("Holdout confusion matrix, including abstentions", "விலகல்களுடன் சோதனைக் குழப்ப அணி")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="p-2">
                      {text("Dataset label", "தரவுத்தொகுப்பு வகை")}
                    </th>
                    {sample.evaluation.columns.map((value) => (
                      <th scope="col" className="p-2" key={value}>
                        {label(value)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sample.evaluation.rows.map((value, index) => (
                    <tr key={value}>
                      <th scope="row" className="p-2">
                        {label(value)}
                      </th>
                      {sample.evaluation.confusion[index].map((count, column) => (
                        <td className="p-2" key={column}>
                          {count}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              {text("Accepted benchmark samples", "ஏற்றுக்கொண்ட சோதனை மாதிரிகள்")} · {sample.evaluation.accepted}/
              {sample.evaluation.counts.test}
            </p>
          </div>
        )}
      </details>
    </details>
  );
}
