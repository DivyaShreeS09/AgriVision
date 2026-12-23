"use client";

import { useLanguage } from "@/components/providers/Language";

type Property = Record<string, unknown>;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export default function SoilIntelligence({
  properties,
  texture,
  resolution,
}: {
  properties: Property[];
  texture: Record<string, unknown>;
  resolution: unknown;
}) {
  const { text } = useLanguage();

  const find = (name: string) => properties.find((p) => p.property === name && p.depth === "0-5cm");

  const sand = find("sand");
  const clay = find("clay");
  const silt = find("silt");
  const ph = find("phh2o");
  const carbon = find("soc");

  const parts = [
    { name: text("Sand", "மணல்"), value: sand?.mean, color: "#c5a16b" },
    { name: text("Clay", "களிமண்"), value: clay?.mean, color: "#946047" },
    { name: text("Silt", "வண்டல்"), value: silt?.mean, color: "#859d75" },
  ];

  const total = parts.reduce((sum, p) => sum + (finite(p.value) ? p.value : 0), 0);

  const validComposition =
    parts.every((p) => finite(p.value) && p.value >= 0 && p.value <= 100) && Math.abs(total - 100) <= 2;

  const circumference = 2 * Math.PI * 55;

  const format = (value: unknown, unit = "") =>
    finite(value) ? `${value.toFixed(1)}${unit ? " " + unit : ""}` : text("Not reported", "தரவு இல்லை");

  const range = (property?: Property, unit = "") =>
    finite(property?.["Q0.05"]) && finite(property?.["Q0.95"])
      ? `${format(property["Q0.05"])} - ${format(property["Q0.95"], unit)}`
      : text("Not reported", "தரவு இல்லை");

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-muted/20 p-5">
      <div>
        <p className="agri-eyebrow">{text("Soil intelligence", "மண் நுண்ணறிவு")}</p>
        <h3 className="text-2xl font-bold">{text("Understand your soil", "உங்கள் மண்ணைப் புரிந்துகொள்ளுங்கள்")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">ISRIC SoilGrids 2.0 | 0-5 cm</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <article className="agri-stat p-5">
          <p className="text-sm text-muted-foreground">
            {text("Estimated soil texture", "மதிப்பிடப்பட்ட மண் வகை")}
          </p>
          <p className="mt-2 text-2xl font-bold capitalize">
            {texture.status === "available" && typeof texture.class === "string"
              ? texture.class
              : text("Not reported", "தரவு இல்லை")}
          </p>
        </article>

        <article className="agri-stat p-5">
          <p className="text-sm text-muted-foreground">{text("Estimated soil pH", "மண்ணின் மதிப்பிடப்பட்ட pH")}</p>
          <p className="mt-2 text-3xl font-bold">{format(ph?.mean)}</p>
          <p className="mt-2 text-sm">
            {text("Model uncertainty range", "மாதிரி மதிப்பீட்டு வரம்பு")}: {range(ph)}
          </p>
        </article>
      </div>

      <article className="rounded-2xl border border-border bg-background p-5">
        <h4 className="text-lg font-semibold">{text("Soil composition", "மண்ணின் கலவை")}</h4>

        {validComposition ? (
          <div className="mt-4 grid items-center gap-6 sm:grid-cols-2">
            <svg
              viewBox="0 0 150 150"
              className="mx-auto w-full max-w-56"
              role="img"
              aria-label={parts.map((p) => `${p.name}: ${format(p.value, "%")}`).join(", ")}
            >
              {parts.map((part, index) => {
                const previous = parts.slice(0, index).reduce((sum, p) => sum + Number(p.value), 0);

                return (
                  <circle
                    key={part.name}
                    cx="75"
                    cy="75"
                    r="55"
                    fill="none"
                    stroke={part.color}
                    strokeWidth="22"
                    strokeDasharray={`${(Number(part.value) / total) * circumference} ${circumference}`}
                    strokeDashoffset={(-previous / total) * circumference}
                    transform="rotate(-90 75 75)"
                  />
                );
              })}
              <text x="75" y="72" textAnchor="middle" fill="currentColor" fontSize="14" fontWeight="bold">
                {text("Soil", "மண்")}
              </text>
              <text x="75" y="89" textAnchor="middle" fill="currentColor" fontSize="10">
                0-5 cm
              </text>
            </svg>

            <div className="space-y-4">
              {parts.map((part) => (
                <div key={part.name}>
                  <div className="flex justify-between gap-2">
                    <span>{part.name}</span>
                    <strong>{format(part.value, "%")}</strong>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${part.value}%`,
                        backgroundColor: part.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm">
            {text(
              "Complete and consistent soil composition data is required.",
              "முழுமையான மண் கலவைத் தரவு தேவை.",
            )}
          </p>
        )}
      </article>

      <article className="agri-stat p-5">
        <p>{text("Soil organic carbon", "மண்ணின் கரிம கார்பன்")}</p>
        <p className="mt-2 text-3xl font-bold">{format(carbon?.mean, "g/kg")}</p>
        <p className="mt-2 text-sm">
          {text("Model uncertainty range", "மாதிரி மதிப்பீட்டு வரம்பு")}: {range(carbon, "g/kg")}
        </p>
      </article>

      <article className="rounded-xl border border-border bg-background p-4">
        <h4 className="font-semibold">{text("What to check in your field", "வயலில் சரிபார்க்க வேண்டியவை")}</h4>
        <p className="mt-2">
          {text(
            "Check field drainage, actual soil moisture and laboratory soil-test results before making fertilizer or irrigation decisions.",
            "உரமிடுதல் அல்லது பாசன முடிவுகளுக்கு முன் வடிகால், மண்ணின் ஈரப்பதம் மற்றும் ஆய்வக மண் பரிசோதனை முடிவுகளைச் சரிபார்க்கவும்.",
          )}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          {text("Spatial resolution", "தரவு இடஞ்சார் தீர்மானம்")}: {format(resolution, "m")}.{" "}
          {text(
            "Regional model estimates, not direct field measurements.",
            "இவை மாதிரி மதிப்பீடுகள்; நேரடி வயல் அளவீடுகள் அல்ல.",
          )}
        </p>
      </article>
    </section>
  );
}
