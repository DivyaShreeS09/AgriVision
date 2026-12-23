"use client";
import { useApi } from "@/hooks/useApi";
import { useLanguage } from "@/components/providers/Language";
import { Message, Panel } from "@/components/ui/Workspace";

type Bi = { en: string; ta: string };
type Pest = {
  id: string;
  name: Bi;
  scientific_name: string | null;
  url: string;
  signs: Bi;
  threshold: Bi | null;
  steps: { en: string[]; ta: string[] };
};
type Range = [number, number];
type Storage = { verified_on: string } & (
  | { kind: "none" }
  | {
      kind: "dry";
      source: string;
      url: string;
      moisture_percent: Range;
      months: Range;
      steps: { en: string[]; ta: string[] };
    }
  | {
      kind: "fresh";
      source: string;
      url: string;
      conditions: { form: Bi | null; celsius: Range; humidity: Range; days: Range }[];
    }
);
const range = ([low, high]: Range) => (low === high ? `${low}` : `${low}–${high}`);

export function PestGuide({ crop }: { crop: string }) {
  const { text, language } = useLanguage(),
    guide = useApi<{ pests: Pest[]; guide_url: string | null; index_url: string; verified_on: string }>(
      crop ? `/planning/pests?crop=${encodeURIComponent(crop)}` : null,
    );
  return (
    <Panel id="pests">
      <div>
        <h2 className="vision-display">{text("Pest scouting guide", "பூச்சி ஆய்வு வழிகாட்டி")}</h2>
        <p className="text-muted-foreground">
          {text(
            "Published signs and action levels for field checks. This is not a diagnosis and gives no pesticide dose.",
            "வயல் ஆய்வுக்கான வெளியிடப்பட்ட அறிகுறிகளும் நடவடிக்கை அளவுகளும். இது நோயறிதல் அல்ல; மருந்து அளவு தரப்படாது.",
          )}
        </p>
      </div>
      <Message error={guide.error} loading={guide.loading} />
      {!crop && (
        <p>
          {text("Add a crop to this field to see its guide.", "வழிகாட்டியைப் பார்க்க இந்த வயலில் பயிரைச் சேர்க்கவும்.")}
        </p>
      )}
      {guide.data?.pests.map((p) => (
        <details key={p.id} className="vision-pest">
          <summary>
            <strong>{p.name[language]}</strong>
            <span>{p.signs[language]}</span>
          </summary>
          <p>
            <strong>{text("Action level", "நடவடிக்கை அளவு")}: </strong>
            {p.threshold?.[language] ?? text("the source page gives none.", "மூலப் பக்கத்தில் குறிப்பிடப்படவில்லை.")}
          </p>
          <ul className="list-disc space-y-1 ps-5">
            {p.steps[language].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <a className="underline" href={p.url} target="_blank" rel="noopener noreferrer">
            {text("TNAU source page", "TNAU மூலப் பக்கம்")}
          </a>
        </details>
      ))}
      {guide.data && !guide.data.pests.length && (
        <p>
          {text(
            "There is no checked summary for this crop yet. Use the university guide.",
            "இந்தப் பயிருக்குச் சரிபார்த்த சுருக்கம் இன்னும் இல்லை. பல்கலைக்கழக வழிகாட்டியைப் பயன்படுத்தவும்.",
          )}{" "}
          <a
            className="underline"
            href={guide.data.guide_url || guide.data.index_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {text("Open the TNAU guide", "TNAU வழிகாட்டியைத் திறக்கவும்")}
          </a>
        </p>
      )}
      <p className="text-sm">
        {text(
          "Record what you see as a scouting entry in the farm diary, or open a crop case with a photo for review.",
          "நீங்கள் காண்பதை நாட்குறிப்பில் வயல் ஆய்வாகப் பதிவு செய்யவும், அல்லது புகைப்படத்துடன் பயிர்நலப் பதிவைத் தொடங்கவும்.",
        )}
      </p>
    </Panel>
  );
}

export function StorageGuide({ crop }: { crop: string }) {
  const { text, language } = useLanguage(),
    guide = useApi<Storage>(crop ? `/planning/storage?crop=${encodeURIComponent(crop)}` : null),
    data = guide.data;
  return (
    <Panel id="storage">
      <h2 className="vision-display">{text("Store the harvest", "அறுவடையைச் சேமித்தல்")}</h2>
      <Message error={guide.error} loading={guide.loading} />
      {(!crop || data?.kind === "none") && (
        <p>
          {text(
            "No checked storage figures are available for this crop.",
            "இந்தப் பயிருக்குச் சரிபார்த்த சேமிப்பு அளவுகள் இல்லை.",
          )}
        </p>
      )}
      {data?.kind === "dry" && (
        <>
          <p>
            {text(
              `Dry to ${range(data.moisture_percent)}% moisture. It can then be stored for ${range(data.months)} months.`,
              `ஈரப்பதம் ${range(data.moisture_percent)}% ஆகும் வரை உலர்த்தவும். பின்னர் ${range(data.months)} மாதங்கள் சேமிக்கலாம்.`,
            )}
          </p>
          <ul className="list-disc space-y-1 ps-5">
            {data.steps[language].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </>
      )}
      {data?.kind === "fresh" && (
        <>
          <ul className="list-disc space-y-1 ps-5">
            {data.conditions.map((c) => (
              <li key={c.form?.en ?? "all"}>
                {c.form && <strong>{c.form[language]}: </strong>}
                {text(
                  `about ${range(c.days)} days at ${range(c.celsius)} °C and ${range(c.humidity)}% humidity.`,
                  `${range(c.celsius)} °C, ${range(c.humidity)}% ஈரப்பதத்தில் சுமார் ${range(c.days)} நாட்கள்.`,
                )}
              </li>
            ))}
          </ul>
          <p>
            {text(
              "These are cold-store conditions. In open air at Tamil Nadu temperatures the crop keeps for less time, so sell or cool it early.",
              "இவை குளிர்பதனக் கிடங்கு நிலைகள். தமிழ்நாட்டின் திறந்தவெளி வெப்பத்தில் குறைவான நாட்களே தாங்கும்; விரைவில் விற்கவும் அல்லது குளிரூட்டவும்.",
            )}
          </p>
        </>
      )}
      {data && data.kind !== "none" && (
        <a className="underline" href={data.url} target="_blank" rel="noopener noreferrer">
          {text(`Source: ${data.source}`, `மூலம்: ${data.source}`)}
        </a>
      )}
      <p className="text-sm">
        {text(
          "Record storage and losses in the farm diary to see them under Water and losses.",
          "சேமிப்பையும் இழப்பையும் நாட்குறிப்பில் பதிவு செய்தால் நீரும் இழப்பும் பகுதியில் காணலாம்.",
        )}
      </p>
    </Panel>
  );
}
