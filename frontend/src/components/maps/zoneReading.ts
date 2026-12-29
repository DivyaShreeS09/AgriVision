import type { BriefImage } from "@/hooks/useBrief";

/** The share of a field an image must show before it may describe the field. The server applies the same floor. */
export const enoughCover = 0.5;

/**
 * How far one image can speak for a field. Below a tenth of the field, or nine pixels, a value describes a
 * fragment. These are display rules explained in docs/satellite-method.md, not a measure of accuracy.
 */
export function evidenceGrade(coverage: number | null | undefined, pixels: number | null | undefined) {
  if (!coverage || !pixels || coverage < 0.1 || pixels < 9) return "insufficient" as const;
  return coverage < enoughCover || pixels < 30 ? ("limited" as const) : ("adequate" as const);
}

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
  // Ranking the visible half of a field would point at the wrong third of the whole.
  if (ndvi.valid_coverage < enoughCover) return { kind: "partial" as const, ...range };
  return { kind: ndvi.p90 - ndvi.p10 < 0.1 ? ("even" as const) : ("ranked" as const), ...range };
}
