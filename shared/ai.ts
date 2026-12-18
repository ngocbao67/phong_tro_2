export type ClearAiFilter = {
  field: 'near_location' | 'max_distance_km' | 'min_price' | 'max_price' | 'min_area' | 'max_area' | 'room_type' | 'amenity' | 'excluded_amenity' | 'preferred_amenity' | 'budget' | 'people' | 'gender' | 'electricity_kwh' | 'all';
  value?: string;
};

export type PendingAiQuestion =
  | { kind: 'people' | 'location' | 'budget' | 'rental_period' | 'comparison_selection' }
  | { kind: 'room'; request: string; candidate_ids?: string[] }
  | { kind: 'action'; request: string }
  | { kind: 'comparison_priority'; room_ids: [string, string] }
  | { kind: 'comparison_location'; room_ids: [string, string] };

export type ComparisonPriority = 'cost' | 'area' | 'distance' | 'amenities' | 'deposit';

export type RoomQuestionTopic = 'details' | 'electricity' | 'water' | 'internet' | 'deposit' | 'capacity' | 'area' | 'rent' | 'location' | 'amenities' | 'cost' | 'directions' | 'verification';

export type AiChatAction =
  | { type: 'message'; text: string }
  | { type: 'answer'; question: PendingAiQuestion['kind']; value: string }
  | { type: 'select_room'; room_id: string }
  | { type: 'room_question'; room_id: string; topic: RoomQuestionTopic }
  | { type: 'compare'; room_ids: [string, string]; priority?: ComparisonPriority }
  | { type: 'add_amenity'; amenity: string }
  | { type: 'clear_filter'; filter: ClearAiFilter };

export interface SuggestedAiAction {
  id: string;
  label: string;
  action: AiChatAction;
}

export interface AiChatMessage<TRoom> {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  created_at: string;
  intent?: string;
  location_info?: any;
  client_request_id?: string;
  structured_query?: StructuredQuery;
  rooms?: TRoom[];
  suggest_rooms?: TRoom[];
  total_matched?: number;
  actions?: SuggestedAiAction[];
}

export interface AiChatResponse<TRoom, TLocation> {
  session_id: string;
  intent?: string;
  reply_text: string;
  structured_query: StructuredQuery;
  rooms: TRoom[];
  suggest_rooms?: TRoom[];
  total_matched: number;
  location_info?: TLocation | null;
  actions: SuggestedAiAction[];
  client_request_id: string;
  user_message_id: string;
  bot_message_id: string;
  replayed?: boolean;
  scope_restricted?: boolean;
}

export interface AiConversationContext {
  structured_query?: StructuredQuery;
  last_rooms?: Array<{ id: string }>;
  selected_room_id?: string;
  pending_question?: PendingAiQuestion;
  page_room_id?: string;
  comparison?: { room_ids: [string, string]; priority?: ComparisonPriority };
}

export interface StructuredQuery {
  province: string;
  near_location?: string;
  address_area?: string;
  max_distance_km?: number;
  distance_unlimited?: boolean;
  min_price?: number;
  max_price?: number;
  _price_strict_lt?: boolean;
  _price_strict_gt?: boolean;
  _min_price_strict_gt?: boolean;
  min_area?: number;
  max_area?: number;
  room_type?: string;
  amenities: string[];
  excluded_amenities?: string[];
  preferred_amenities?: string[];
  people?: number;
  gender?: 'male' | 'female';
  budget_scope?: 'rent' | 'total' | 'per_person' | 'initial';
  monthly_budget?: number;
  budget_strict?: boolean;
  electricity_kwh?: number;
  rental_period?: 'month' | 'day';
  sort_preference?: 'best_match' | 'cheapest' | 'nearest' | 'highest_quality';
  is_upgrade_request?: boolean;
  is_out_of_scope?: boolean;
  out_of_scope_message?: string;
}

export interface CostEstimate {
  people: number;
  electricity_kwh: number;
  electricity: number;
  water: number;
  rent: number;
  internet: number;
  service_fee: number;
  total: number;
  per_person: number;
  deposit: number;
  assumptions: string;
}
