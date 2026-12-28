export interface Profile {
  id: string;
  name: string;
  email: string;
  role: string;
  isVerified: boolean;
  district: string;
  phone: string;
  /** The shared read-only sample account. */
  demo?: boolean;
}
export interface Farm {
  _id: string;
  farmName: string;
  cropType: string;
  district?: string;
  districtSource?: string;
  soilType?: string;
  area: number;
  areaUnit?: string;
  areaSource?: string;
  createdAt: string;
  location: { type: "Point"; coordinates: [number, number] };
  boundaries: { type: "Polygon"; coordinates: [number, number][][] };
}
export interface Listing {
  _id: string;
  farmerId: { _id: string; name: string };
  farmId: { _id: string; farmName: string };
  cropName: string;
  quantity: number;
  pricePerUnit: number;
  qualityGrade: string;
  unit?: string;
}
export interface Auction {
  _id: string;
  farmerId: { _id: string; name: string };
  cropName: string;
  quantity: number;
  startingBid: number;
  currentHighestBid: number;
  highestBidderId?: { _id: string; name: string } | null;
  startTime: string;
  endTime: string;
  archivedAt?: string | null;
  status: string;
}
export interface Room {
  _id: string;
  title: string;
  description?: string;
  startTime: string;
  createdBy: { _id: string; name: string };
  participants: string[];
}
export interface ScienceResult {
  status: string;
  reason?: string;
  source?: string;
  kind?: string;
  limitations?: string;
  [key: string]: unknown;
}
export interface Acquisition {
  item_id: string;
  sensor: string;
  acquired_at: string;
  scene_cloud_percent: number;
  farm_footprint_overlap?: number | null;
  stored?: boolean;
  provider: string;
}
