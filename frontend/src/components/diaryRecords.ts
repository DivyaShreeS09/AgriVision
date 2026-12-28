type Text = (english: string, tamil: string) => string;
export type Totals = {
  expensePaise: number;
  receiptPaise: number;
  harvestKg: number;
  areaHa: number;
  recordedCostPerHaPaise: number;
  recordedCostPerAcrePaise: number;
  recordedCostPerKgPaise: number | null;
  breakEvenPricePerKgPaise: number | null;
  grossMarginPaise: number | null;
  netMarginPaise: number | null;
  completeness: { expenses: boolean; receipts: boolean };
  warnings: string[];
};
export type RecordRow = {
  _id: string;
  kind: string;
  date: string;
  note: string;
  quantity?: number;
  unit?: string;
  amountPaise?: number;
  recordedAt: string;
  voidedAt?: string;
  voidReason?: string;
  photoSha256?: string;
  photoMime?: string;
};
export type Season = {
  _id: string;
  name: string;
  plotId: string | null;
  startDate: string;
  endDate?: string;
  status: string;
  revision: number;
  crops: { crop: string; variety: string }[];
  mode: string;
  summary: Totals;
  events: RecordRow[];
};
export type Diary = {
  plots: { _id: string; name: string; area: number }[];
  seasons: Season[];
  legacyPlantingProfile: { plantingDate: string; crop: string } | null;
  nextCursor: string | null;
};
export const kinds = [
  ["planting", "Planting", "விதைப்பு"],
  ["transplanting", "Transplanting", "நடவு"],
  ["growth_stage", "Observed growth stage", "பதிவு செய்த வளர்ச்சி நிலை"],
  ["irrigation", "Irrigation", "நீர்ப்பாசனம்"],
  ["activity", "Field activity", "வயல் பணி"],
  ["labour", "Labour", "தொழிலாளர் பணி"],
  ["machinery", "Machinery", "இயந்திரப் பணி"],
  ["input", "Input use", "இடுபொருள் பயன்பாடு"],
  ["observation", "Field observation", "வயல் கவனிப்பு"],
  ["scouting", "Pest or crop scouting", "பூச்சி அல்லது பயிர் ஆய்வு"],
  ["harvest", "Harvest", "அறுவடை"],
  ["storage", "Put into storage", "சேமிப்பில் வைத்தது"],
  ["loss", "Loss after harvest", "அறுவடைக்குப் பின் இழப்பு"],
  ["transport", "Transport", "போக்குவரத்து"],
  ["sale", "Harvest sale income", "விளைபொருள் விற்பனை வரவு"],
  ["receipt", "Other farm income", "மற்ற பண்ணை வரவு"],
  ["expense", "Expense", "செலவு"],
] as const;
export const weighed = ["harvest", "sale", "storage", "loss"];
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export type SaveRecord = (name: string, path: string, data: unknown, form?: HTMLFormElement) => Promise<void>;
export function formatMoney(value: number | null | undefined, text: Text, language: string) {
  if (value == null) return text("Not available", "தரவு இல்லை");
  return new Intl.NumberFormat(language === "ta" ? "ta-IN" : "en-IN", {
    style: "currency",
    currency: "INR",
    // Whole rupees read faster; paise appear only when there are some.
    minimumFractionDigits: value % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(value / 100);
}
