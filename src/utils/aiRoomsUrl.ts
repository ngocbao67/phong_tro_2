import type { StructuredQuery } from '../../shared/ai';

export function aiRoomsUrl(query?: StructuredQuery): string {
  if (!query) return '/rooms';
  const params = new URLSearchParams({ ai_query: JSON.stringify(query) });
  for (const field of ['near_location', 'room_type', 'min_price', 'max_price', 'min_area'] as const) {
    if (query[field] !== undefined) params.set(field, String(query[field]));
  }
  if (query.near_location) params.set('radius', String(query.distance_unlimited ? 0 : query.max_distance_km ?? 0));
  if (query.amenities.length) params.set('amenities', query.amenities.join(','));
  const sort = { cheapest: 'price_asc', nearest: 'nearest', best_match: 'best_match', highest_quality: 'best_match' };
  params.set('sort', sort[query.sort_preference || 'best_match']);
  return `/rooms?${params}`;
}
