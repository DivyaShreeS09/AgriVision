"use client";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import type { Farm } from "@/services/types";
import { useLanguage } from "@/components/providers/Language";
import { Message, Workspace } from "@/components/ui/Workspace";
import WorkspaceLinks from "@/components/ui/WorkspaceLinks";
import FieldPicker from "@/components/ui/FieldPicker";
import { CropSuitability, ResourceRecords, SoilTests } from "@/components/CropPlanner";
import { PestGuide, StorageGuide } from "@/components/FieldGuides";

export default function Planning() {
  const { text } = useLanguage(),
    farms = useApi<Farm[]>("/farms"),
    [selected, setSelected] = useState("");
  const farm = farms.data?.find((f) => f._id === selected) ?? farms.data?.[0];
  return (
    <Workspace
      title={text("Plan the next crop", "அடுத்த பயிரைத் திட்டமிடுங்கள்")}
      description={text(
        "Compare crops for your field, keep soil tests, and see what each season used and lost.",
        "உங்கள் வயலுக்கான பயிர்களை ஒப்பிட்டு, மண் பரிசோதனைகளைப் பதிவு செய்து, ஒவ்வொரு பருவத்தின் பயன்பாட்டையும் இழப்பையும் பாருங்கள்.",
      )}
    >
      <Message error={farms.error} loading={farms.loading} />
      {farms.data && <FieldPicker farms={farms.data} value={farm?._id || ""} onChange={setSelected} />}
      {farm && (
        <div key={farm._id} className="space-y-6">
          <WorkspaceLinks
            label={text("Planning sections", "திட்டமிடல் பகுதிகள்")}
            links={[
              ["suitability", text("Crop match", "பயிர்ப் பொருத்தம்")],
              ["soil", text("Soil tests", "மண் பரிசோதனை")],
              ["pests", text("Pest guide", "பூச்சி வழிகாட்டி")],
              ["storage", text("Storage", "சேமிப்பு")],
              ["resources", text("Water and losses", "நீரும் இழப்பும்")],
            ]}
          />
          <CropSuitability farmId={farm._id} crop={farm.cropType} />
          <SoilTests farmId={farm._id} />
          <PestGuide crop={farm.cropType || ""} />
          <StorageGuide crop={farm.cropType || ""} />
          <ResourceRecords farmId={farm._id} />
        </div>
      )}
    </Workspace>
  );
}
