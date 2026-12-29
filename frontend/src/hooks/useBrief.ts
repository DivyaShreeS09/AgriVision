"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/providers/Language";
import { sampleIn } from "@/services/sampleTamil";
import { backendApi, errorMessage } from "@/services/api";
import { remember, saved } from "@/services/apiCache";

export type BriefItem = {
  code: string;
  category: string;
  tone: "act" | "watch" | "ok" | "info";
  values: Record<string, unknown>;
  source?: string;
  date?: string | null;
};
export type PlanStatus = "proposed" | "accepted" | "dismissed" | "completed" | "in_progress";
export type PlanAction = {
  id: string;
  category: string;
  title: string;
  suggestion: string;
  status: PlanStatus;
  timing: string;
  source?: string;
  at?: string;
};
export type BriefPlan = { revision: string; publishedAt: string; reviewedAt: string; actions: PlanAction[] };
export type BriefImage = {
  id: string;
  sensor: string;
  acquired_at: string;
  processed_at: string;
  bounds: [number, number, number, number];
  resolution_m: number;
  indices: Record<
    string,
    {
      mean?: number | null;
      p10?: number | null;
      p90?: number | null;
      valid_pixels: number;
      valid_coverage: number;
    }
  >;
  within_field?: { breaks: [number, number] };
  urls: { RGB: string | null; NDVI: string | null; NDVI_ZONES?: string | null };
};
export type BriefDay = {
  date: string;
  rain_mm: number;
  high_c: number | null;
  low_c: number | null;
  /** The backup forecast covers only the hours left today. */
  partial?: boolean;
};
type Source = {
  status?: string;
  reason?: string;
  source?: string;
  retrieved_at?: string;
  limitations?: string;
  [key: string]: unknown;
};
export type Brief = {
  status: string;
  reason?: string;
  generated_at?: string;
  pending: string[];
  items: BriefItem[];
  days: BriefDay[];
  image: BriefImage | null;
  plan: BriefPlan | null;
  tasks: { _id: string; title: string; deadline?: string; status: string }[];
  crop_development?: { stage: string | null; planting_date: string } | null;
  lifecycle?: { recent_records: { event_id: string; kind: string; date: string; note?: string }[] }[];
  crop_water?: { status: string; rainfall_minus_crop_et_mm?: number };
  findings?: { title: string; category: string }[];
  uncertainty?: { crop_context_withheld: boolean };
  sources?: {
    weather?: Source & {
      rainfall_mm?: number;
      reference_et_mm?: number;
      period_start?: string;
      period_end?: string;
      current?: { temperature_2m?: number; relative_humidity_2m?: number; time?: string } | null;
    };
    vegetation?: Source & { latest_acquisition?: string; cloudy_since?: number };
    soil?: Source;
    market?: Source & { report_date?: string };
  };
};

// Checks every few seconds while sources are still arriving, for about 45 seconds, then says what is missing.
const waits = [1200, 1500, 2000, 2500, 3000, 4000, 5000, 7000, 9000, 10000];

/** The daily brief for one field. Answers for a field that is no longer selected are dropped. */
export function useBrief(farmId: string | null, preparePlan = false) {
  const path = farmId ? `/intelligence/${farmId}/brief${preparePlan ? "?plan=1" : ""}` : null;
  const [state, setState] = useState<{
    path: string | null;
    brief: Brief | null;
    checking: boolean;
    error: string;
  }>({ path: null, brief: null, checking: true, error: "" });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function load(attempt: number) {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      const known = saved<Brief>(path!)?.data ?? null;
      if (!attempt) setState({ path, brief: known, checking: true, error: "" });
      try {
        const { data } = await backendApi.get<{ data: Brief }>(path!, {
          signal: controller.signal,
          timeout: 30000,
        });
        if (controller.signal.aborted) return;
        const brief = data.data,
          again = brief.pending.length > 0 && attempt < waits.length;
        remember(path!, { data: brief });
        setState({ path, brief, checking: again, error: "" });
        if (again) timer = window.setTimeout(() => void load(attempt + 1), waits[attempt]);
      } catch (error) {
        if (!controller.signal.aborted)
          setState({
            path,
            brief: saved<Brief>(path!)?.data ?? null,
            checking: false,
            error: errorMessage(error),
          });
      }
    }
    void load(0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, version]);
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  const current =
    state.path === path
      ? state
      : { brief: path ? (saved<Brief>(path)?.data ?? null) : null, checking: !!path, error: "" };
  const { language } = useLanguage();
  const brief = useMemo(() => sampleIn(language, current.brief), [language, current.brief]);
  return { brief, checking: current.checking, error: current.error, reload };
}
