export type Preview = {
  collection?: string;
  processing_method?: string;
  id: string;
  sensor: string;
  item_id: string;
  provider: string;
  acquired_at: string;
  processed_at: string;
  bounds: [number, number, number, number];
  width: number;
  height: number;
  resolution_m: number;
  layers: string[];
  quality_flags: string[];
  scene_cloud_percent?: number;
  farm_footprint_overlap?: number;
  within_field?: {
    median_ndvi: number;
    status: string;
    groups: { rank: number; pixels: number; valid_raster_area_ha: number }[];
  };
  coverage_detail?: {
    field_pixels: number;
    clear_pixel_coverage: number;
    rgb_valid_coverage: number;
    common_band_coverage: number;
  };
  indices: Record<string, { mean?: number | null; valid_pixels: number; valid_coverage: number }>;
};
export const percent = (value: number | null | undefined) =>
  typeof value === "number" ? (value * 100).toFixed(1) + "%" : "—";
export const daysSince = (timestamp: string, viewedAt: number) => {
  const elapsed = viewedAt - Date.parse(timestamp);
  return Number.isFinite(elapsed) && elapsed >= 0 ? Math.floor(elapsed / 86400000) : null;
};

export function currentPreview(scene: Preview) {
  return scene.sensor === "sentinel-2"
    ? scene.collection === "sentinel-2-c1-l2a" && scene.processing_method === "sentinel-c1-nearest-v3"
    : scene.collection === "landsat-c2-l2" && scene.processing_method === "nearest-per-index-v2";
}

export function usableLayers(scene: Preview) {
  return scene.layers.filter((name) => {
    if (name === "NDVI_DEVIATION" || name === "NDVI_ZONES")
      return (scene.indices.NDVI?.valid_pixels ?? 0) > 0;
    if (name === "RGB") return (scene.coverage_detail?.rgb_valid_coverage ?? 0) > 0;
    if (name === "QUALITY") return (scene.coverage_detail?.field_pixels ?? 0) > 0;
    return (scene.indices[name]?.valid_pixels ?? 0) > 0;
  });
}

export function hasImagery(scene: Preview) {
  return usableLayers(scene).some((name) => name !== "QUALITY");
}

export const previewPath = (farmId: string) => "/intelligence/" + farmId + "/satellite/previews";
