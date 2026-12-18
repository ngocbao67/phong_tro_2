/**
 * Application Type Definitions
 */

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  avatar?: string;
  role: 'USER' | 'OWNER' | 'ADMIN';
  status: 'active' | 'locked';
  created_at: string;
}

export interface LocationItem {
  id: string;
  name: string;
  short_name: string;
  type: 'university' | 'college' | 'hospital' | 'industrial_zone' | 'landmark' | 'other';
  address: string;
  latitude: number;
  longitude: number;
}

export interface Amenity {
  id: string;
  name: string;
  code: string;
  icon: string;
}

export interface RoomImage {
  id: string;
  room_id: string;
  storage_path?: string;
  image_url: string;
  url?: string;
  is_cover: boolean;
  sort_order: number;
  created_at: string;
}

export interface Room {
  id: string;
  owner_id: string;
  owner_name?: string;
  owner_phone?: string;
  owner_zalo?: string;
  title: string;
  description: string;
  price: number;
  area: number;
  floor?: number;
  roommate_needed?: boolean;
  room_type: 'ktx' | 'tro_khep_kin' | 'chung_cu_mini' | 'nha_nguyen_can' | 'homestay';
  province: string; // "Thái Nguyên"
  district: string;
  ward: string;
  street: string;
  address: string;
  latitude: number;
  longitude: number;
  max_people: number;
  gender_requirement: 'all' | 'male_only' | 'female_only';
  deposit: number;
  electricity_price: number;
  water_price: number;
  internet_price: number;
  service_fee: number;
  status: 'available' | 'rented' | 'pending' | 'rejected' | 'hidden';
  view_count: number;
  contact_count: number;
  amenities: string[];
  images: string[];
  image_items?: RoomImage[];
  created_at: string;
  updated_at: string;
  location_verified?: boolean;
  location_updated_at?: string;

  match_reasons?: string[];
  unmet_criteria?: string[];
  cost_estimate?: import('../shared/ai').CostEstimate;

  // Dynamically enriched fields
  distance_to_target?: number;
  distance_km?: number;
  distances?: Array<{ location: LocationItem; distance_km: number }>;
  match_score?: number;
  score_breakdown?: Record<string, number>;
}

export interface Review {
  id: string;
  user_id: string;
  user_name: string;
  user_avatar?: string;
  room_id: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface Report {
  id: string;
  user_id: string;
  user_name: string;
  room_id: string;
  room_title: string;
  reason: string;
  details: string;
  status: 'pending' | 'resolved' | 'dismissed';
  created_at: string;
}

export type { StructuredQuery, ClearAiFilter, CostEstimate } from '../shared/ai';

export interface AdminStats {
  total_users: number; total_owners: number; total_rooms: number; active_rooms: number;
  pending_rooms: number; pending_reports: number; total_accounts: number; locked_users: number; total_reports: number;
}
