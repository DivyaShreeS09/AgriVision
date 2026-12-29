"use client";

import { landArea } from "@/services/area";
import { cropInTamil } from "@/services/crops";
import dynamic from "next/dynamic";
import Link from "next/link";
import FarmIntelligence from "@/components/FarmIntelligence";
import { useState, useEffect } from "react";
import { useApi } from "@/hooks/useApi";
import { useLanguage } from "@/components/providers/Language";
import type { Farm } from "@/services/types";
import { Workspace, Panel, Message, fieldClass } from "@/components/ui/Workspace";

const FarmMap = dynamic(() => import("@/components/maps/FarmMap"), { ssr: false });

export default function Monitoring() {
  const { language, text } = useLanguage();
  const farms = useApi<Farm[]>("/farms");
  const [selected, setSelected] = useState("");
  const [fieldMapOpened, setFieldMapOpened] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("farm");
    if (id) queueMicrotask(() => setSelected(id));
  }, []);

  const farmId = farms.data?.find((f) => f._id === selected)?._id || farms.data?.[0]?._id;

  const currentFarm = farms.data?.find((f) => f._id === farmId);

  return (
    <Workspace
      title={text("Farm Monitoring", "வயல் கண்காணிப்பு")}
      description={text(
        "Review satellite observations, modeled weather and soil estimates for a selected field.",
        "தேர்ந்தெடுத்த வயலுக்கான செயற்கைக்கோள் பதிவுகள், வானிலை மாதிரி மற்றும் மண் மதிப்பீடுகளைப் பாருங்கள்.",
      )}
      actions={
        !!farms.data?.length && (
          <label className="vision-field-switch">
            <span>{text("Selected farm", "தேர்ந்தெடுத்த வயல்")}</span>
            <select
              name="monitoringFarm"
              className={fieldClass}
              value={farmId || ""}
              onChange={(e) => setSelected(e.target.value)}
            >
              {farms.data.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.farmName}
                </option>
              ))}
            </select>
          </label>
        )
      }
    >
      <Message loading={farms.loading} empty={farms.data?.length === 0} error={farms.error} />

      {farmId ? (
        <FarmIntelligence
          key={farmId}
          farmId={farmId}
          crop={currentFarm?.cropType ?? ""}
          district={currentFarm?.district ?? ""}
          farm={currentFarm}
        />
      ) : (
        !farms.loading && (
          <Panel>
            <Link href="/farms" className="font-semibold text-primary underline">
              {text("Register a field to begin monitoring.", "கண்காணிப்பைத் தொடங்க வயலைப் பதிவு செய்யுங்கள்.")}
            </Link>
          </Panel>
        )
      )}

      {currentFarm && (
        <section
          className="vision-monitor-field"
          aria-label={text("Selected field and boundary", "தேர்ந்தெடுத்த வயலும் அதன் எல்லையும்")}
        >
          <h2 className="sr-only">{currentFarm.farmName}</h2>
          <dl>
            <div>
              <dt>{text("Crop", "பயிர்")}</dt>
              <dd>{text(currentFarm.cropType, cropInTamil(currentFarm.cropType))}</dd>
            </div>
            <div>
              <dt>{text("Boundary area", "எல்லைப் பரப்பளவு")}</dt>
              <dd>
                {currentFarm.areaUnit === "hectares" && Number.isFinite(currentFarm.area)
                  ? landArea(language, currentFarm.area!)
                  : text("Unavailable", "கிடைக்கவில்லை")}
              </dd>
            </div>
          </dl>
          <details className="vision-field-guidance">
            <summary>{text("Field context and guidance", "வயல் விவரங்களும் வழிகாட்டுதலும்")}</summary>
            <p>
              {text(
                "Open Satellite intelligence to inspect saved imagery and pixel quality.",
                "சேமித்த படங்களையும் படப்புள்ளித் தரத்தையும் பார்க்க செயற்கைக்கோள் ஆய்வைத் திறக்கவும்.",
              )}
            </p>
            <p>
              <Link href="/farms" className="vision-text-action">
                {text("Manage registered fields", "பதிவு செய்யப்பட்ட வயல்களை நிர்வகிக்கவும்")}
              </Link>
            </p>
            <p>
              <Link href="/#goal-6" className="vision-text-action">
                {text(
                  "How water balance supports responsible water use",
                  "நீர் சமநிலை பொறுப்பான நீர் பயன்பாட்டிற்கு எவ்வாறு உதவுகிறது",
                )}
              </Link>
            </p>
          </details>
          <details
            className="vision-boundary-preview"
            onToggle={(event) => {
              if (event.currentTarget.open) setFieldMapOpened(true);
            }}
          >
            <summary>{text("Field boundary map", "வயல் எல்லை வரைபடம்")}</summary>
            {fieldMapOpened && (
              <FarmMap
                key={currentFarm._id}
                farms={[currentFarm]}
                readOnly
                height="clamp(255px,34vw,420px)"
              />
            )}
          </details>
        </section>
      )}
    </Workspace>
  );
}
