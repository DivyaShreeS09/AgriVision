"use client";
import { cropInTamil } from "@/services/crops";
import Link from "next/link";
import { useLanguage } from "@/components/providers/Language";
import { actionClass, fieldClass } from "./Workspace";
import type { Farm } from "@/services/types";
export default function FieldPicker({
  farms,
  value,
  onChange,
}: {
  farms: Farm[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { text } = useLanguage();
  if (!farms.length)
    return (
      <div className="vision-panel p-6">
        <p className="mb-4">
          {text(
            "Add a field first. These tools use its location and records.",
            "முதலில் ஒரு வயலைச் சேர்க்கவும். இக்கருவிகள் அதன் இடத்தையும் பதிவுகளையும் பயன்படுத்துகின்றன.",
          )}
        </p>
        <Link className={actionClass} href="/farms">
          {text("Add a field", "வயலைச் சேர்க்கவும்")}
        </Link>
      </div>
    );
  return (
    <label className="block max-w-md">
      {text("Field", "வயல்")}
      <select className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {farms.map((f) => (
          <option key={f._id} value={f._id}>
            {f.farmName}
            {f.cropType ? " · " + text(f.cropType, cropInTamil(f.cropType)) : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
