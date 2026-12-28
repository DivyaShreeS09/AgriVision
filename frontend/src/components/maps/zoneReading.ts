import type { BriefImage } from "@/hooks/useBrief";

/**
 * Whether ranking the parts of a field says anything. A third is always lowest, so a field whose middle 80% of
 * pixels spans less than 0.1 NDVI is reported as even. 0.1 is the step the field summary already treats as a
 * change worth mentioning; it is a display rule, not a validated anomaly threshold.
 */
export function zoneReading(image: Pick<BriefImage, "indices" | "within_field">) {
  const ndvi = image.indices.NDVI,
    pale = image.within_field?.breaks?.[0];
  if (ndvi?.p10 == null || ndvi.p90 == null || pale == null) return { kind: "unknown" as const };
  const range = { low: ndvi.p10, high: ndvi.p90, pale };
  // Ten pixels in each third is the least that can show a pattern rather than single mixed pixels.
  if (ndvi.valid_pixels < 30) return { kind: "few" as const, ...range };
  return { kind: ndvi.p90 - ndvi.p10 < 0.1 ? ("even" as const) : ("ranked" as const), ...range };
}
