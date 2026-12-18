import type { StructuredQuery, CostEstimate, ClearAiFilter } from '../../shared/ai.js';
import { calculateMatchScore, type Room, type LocationItem } from '../db.js';
import { formatPriceVND } from '../../src/utils/formatPrice.js';
import { landmarkLabel, landmarkLabels } from '../../shared/landmarks.js';
import { stripAccents } from './vietnamese.js';

export const AMENITY_LABELS: Record<string, string> = {
  air_conditioner: 'điều hòa', wifi: 'wifi', parking: 'chỗ để xe', water_heater: 'nóng lạnh',
  private_bathroom: 'vệ sinh riêng', washing_machine: 'máy giặt', refrigerator: 'tủ lạnh',
  kitchen: 'bếp', balcony: 'ban công', elevator: 'thang máy', pet_allowed: 'cho nuôi thú cưng', free_hours: 'giờ giấc tự do',
};

export function validateExtractedQuery(value: unknown, context: Partial<StructuredQuery> = {}): StructuredQuery {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid AI criteria');
  const data = value as Record<string, unknown>;
  const query: StructuredQuery = { ...context, province: 'Thái Nguyên', amenities: [...(context.amenities || [])] };
  const limits: Record<string, number> = {
    min_price: 100_000_000_000, max_price: 100_000_000_000, min_area: 10000, max_area: 10000,
    max_distance_km: 1000, people: 500, monthly_budget: 100_000_000_000, electricity_kwh: 100000,
  };
  for (const [field, maximum] of Object.entries(limits)) {
    if (data[field] === undefined || data[field] === null) continue;
    if (typeof data[field] !== 'number' || !Number.isFinite(data[field]) || data[field] < 0 || data[field] > maximum) throw new Error('Invalid numeric AI criteria');
    if (field === 'people' && (!Number.isInteger(data[field]) || data[field] < 1)) throw new Error('Invalid occupancy');
    (query as any)[field] = data[field];
  }
  for (const field of ['amenities', 'excluded_amenities', 'preferred_amenities'] as const) {
    if (data[field] === undefined || data[field] === null) continue;
    if (!Array.isArray(data[field]) || data[field].some(code => typeof code !== 'string' || !AMENITY_LABELS[code])) throw new Error('Invalid amenity codes');
    query[field] = [...new Set(data[field] as string[])];
  }
  const enums = {
    near_location: Object.keys(landmarkLabels),
    room_type: ['ktx', 'tro_khep_kin', 'chung_cu_mini', 'nha_nguyen_can', 'homestay'],
    gender: ['male', 'female'], budget_scope: ['rent', 'total', 'per_person', 'initial'],
    rental_period: ['month', 'day'],
    sort_preference: ['best_match', 'cheapest', 'nearest', 'highest_quality'],
  };
  for (const [field, allowed] of Object.entries(enums)) {
    if (data[field] === undefined || data[field] === null) continue;
    if (typeof data[field] !== 'string' || !allowed.includes(data[field])) throw new Error('Invalid AI criteria code');
    (query as any)[field] = data[field];
  }
  for (const field of ['_price_strict_lt', '_price_strict_gt', '_min_price_strict_gt', 'budget_strict', 'is_out_of_scope', 'distance_unlimited'] as const) {
    if (data[field] === undefined) continue;
    if (typeof data[field] !== 'boolean') throw new Error('Invalid comparison operator');
    query[field] = data[field];
  }
  return query;
}

export function clearAiFilter(query: StructuredQuery, action?: ClearAiFilter): StructuredQuery {
  const next = structuredClone(query);
  if (!action) return next;
  if (action.field === 'all') return { province: 'Thái Nguyên', amenities: [] };
  if (action.field === 'amenity') next.amenities = next.amenities.filter(code => code !== action.value);
  else if (action.field === 'excluded_amenity') next.excluded_amenities = next.excluded_amenities?.filter(code => code !== action.value);
  else if (action.field === 'preferred_amenity') next.preferred_amenities = next.preferred_amenities?.filter(code => code !== action.value);
  else if (action.field === 'budget') {
    delete next.monthly_budget;
    delete next.budget_scope;
    delete next.budget_strict;
  } else {
    delete next[action.field];
    if (action.field === 'max_price') delete next._price_strict_lt;
    if (action.field === 'min_price') {
      delete next._price_strict_gt;
      delete next._min_price_strict_gt;
    }
    if (action.field === 'near_location') {
      delete next.max_distance_km;
      delete next.address_area;
      next.distance_unlimited = true;
    }
    if (action.field === 'max_distance_km') next.distance_unlimited = true;
  }
  return next;
}

export function estimateRoomCost(room: Room, query: StructuredQuery): CostEstimate {
  const people = query.people ?? 1;
  const electricity_kwh = query.electricity_kwh ?? 50 * people;
  const electricity = electricity_kwh * room.electricity_price;
  const water = people * room.water_price;
  const total = Math.round(room.price + electricity + water + room.internet_price + room.service_fee);
  return {
    people, electricity_kwh, electricity, water, rent: room.price,
    internet: room.internet_price, service_fee: room.service_fee, total,
    per_person: Math.ceil(total / people), deposit: room.deposit,
    assumptions: `${people} người, ${electricity_kwh} kWh/phòng/tháng${query.electricity_kwh === undefined ? ' (ước tính 50 kWh/người)' : ' theo mức bạn cung cấp'}, nước tính theo người theo đơn vị hiện có trên trang chi tiết. Xác nhận đơn giá và mức dùng thực tế với chủ trọ.`,
  };
}

export interface AiRoom extends Room {
  match_score: number;
  distance_km?: number;
  score_breakdown: Record<string, number>;
  match_reasons: string[];
  unmet_criteria: string[];
  cost_estimate: CostEstimate;
}

export function evaluateAiRoom(room: Room, query: StructuredQuery, location?: LocationItem): AiRoom {
  const match = calculateMatchScore(room, query, location);
  const unmet: string[] = [];
  const reasons: string[] = [];
  const money = (value: number) => value === 0 ? '0 đ' : formatPriceVND(value, { perMonth: false });
  const costs = estimateRoomCost(room, query);
  if (query.address_area) {
    const requestedArea = stripAccents(query.address_area).replace(/[^a-z0-9]+/g, ' ').trim();
    const recordedAddress = stripAccents([room.address, room.ward, room.district, room.street].filter(Boolean).join(' '))
      .replace(/[^a-z0-9]+/g, ' ').trim();
    if (!recordedAddress.includes(requestedArea)) unmet.push(`Địa chỉ trong tin không ghi nhận khu vực ${query.address_area}`);
    else reasons.push(`Địa chỉ trong tin ghi nhận khu vực ${query.address_area}`);
  }
  if (query.max_price !== undefined && (query._price_strict_lt ? room.price >= query.max_price : room.price > query.max_price)) {
    unmet.push(`Giá thuê ${money(room.price)}, yêu cầu ${query._price_strict_lt ? '<' : '≤'} ${money(query.max_price)} (chênh ${money(Math.abs(room.price - query.max_price))})`);
  }
  if (query.min_price !== undefined && ((query._price_strict_gt || query._min_price_strict_gt) ? room.price <= query.min_price : room.price < query.min_price)) unmet.push('Giá thuê dưới cận tối thiểu yêu cầu');
  if (query.min_area !== undefined && room.area < query.min_area) unmet.push(`Diện tích ${room.area} m², cần ít nhất ${query.min_area} m²`);
  if (query.max_area !== undefined && room.area > query.max_area) unmet.push(`Diện tích ${room.area} m², tối đa ${query.max_area} m²`);
  if (query.room_type && room.room_type !== query.room_type) unmet.push('Khác loại phòng yêu cầu');
  if (location && query.max_distance_km !== undefined) {
    if (match.distance === undefined) unmet.push('Chưa có GPS để kiểm tra bán kính');
    else if (match.distance > query.max_distance_km) unmet.push(`Cách ${landmarkLabel(location.short_name)} ${match.distance.toFixed(2)} km, vượt bán kính ${(match.distance - query.max_distance_km).toFixed(2)} km`);
    else reasons.push(`Cách ${landmarkLabel(location.short_name)} ${match.distance.toFixed(2)} km đường chim bay`);
  }
  for (const code of query.amenities) {
    if (!room.amenities.includes(code)) unmet.push(`Thiếu ${AMENITY_LABELS[code] || code}`);
    else reasons.push(`Có ${AMENITY_LABELS[code] || code}`);
  }
  for (const code of query.excluded_amenities || []) {
    if (room.amenities.includes(code)) unmet.push(`Có ${AMENITY_LABELS[code] || code} trong tiêu chí loại trừ`);
  }
  if (query.people && room.max_people < query.people) unmet.push(`Tối đa ${room.max_people} người, cần ${query.people} người`);
  if (query.gender && room.gender_requirement !== 'all' && room.gender_requirement !== `${query.gender}_only`) unmet.push('Không phù hợp yêu cầu giới tính');
  if (query.monthly_budget !== undefined) {
    const amount = query.budget_scope === 'per_person' ? costs.per_person : query.budget_scope === 'initial' ? costs.total + costs.deposit : costs.total;
    if (query.budget_strict ? amount >= query.monthly_budget : amount > query.monthly_budget) unmet.push(`${query.budget_scope === 'initial' ? 'Chi phí ban đầu ước tính' : 'Tổng ước tính'} ${money(amount)}${query.budget_scope === 'per_person' ? '/người' : '/phòng'}, ngân sách ${query.budget_strict ? '<' : '≤'} ${money(query.monthly_budget)}`);
  }
  if (query.max_price !== undefined && !unmet.some(item => item.startsWith('Giá thuê'))) reasons.push('Giá thuê trong ngân sách');
  if (query.people && room.max_people >= query.people) reasons.push(`Đủ sức chứa ${query.people} người`);
  if (query.min_area !== undefined && room.area >= query.min_area) reasons.push(`Diện tích ${room.area} m² đạt yêu cầu`);
  for (const code of query.preferred_amenities || []) {
    if (room.amenities.includes(code)) reasons.push(`Đáp ứng ưu tiên ${AMENITY_LABELS[code] || code}`);
  }
  const preferred = query.preferred_amenities || [];
  const preferenceScore = preferred.length ? Math.round(10 * preferred.filter(code => room.amenities.includes(code)).length / preferred.length) : 0;
  return {
    ...room, match_score: Math.min(100, match.score - (preferred.length ? 10 : 0) + preferenceScore),
    distance_km: match.distance, score_breakdown: { ...match.breakdown, preference: preferenceScore },
    match_reasons: unmet.length
      ? ['Phương án tham khảo, chưa đáp ứng đủ tiêu chí', ...reasons]
      : reasons.length ? reasons : ['Đáp ứng các tiêu chí đã kiểm tra'],
    unmet_criteria: unmet, cost_estimate: costs,
  };
}

export function queryClarification(query: StructuredQuery): string | undefined {
  if (query.min_price !== undefined && query.max_price !== undefined &&
    (query.min_price > query.max_price || (query.min_price === query.max_price && (query._price_strict_lt || query._price_strict_gt || query._min_price_strict_gt)))) return 'Khoảng giá đang mâu thuẫn. Bạn muốn đặt lại giá tối thiểu và tối đa bao nhiêu?';
  if (query.min_area !== undefined && query.max_area !== undefined && query.min_area > query.max_area) return 'Khoảng diện tích đang mâu thuẫn. Bạn muốn phòng rộng từ bao nhiêu đến bao nhiêu m²?';
  if (query.max_distance_km !== undefined && !query.near_location) return 'Bạn muốn tính bán kính từ trường hoặc địa điểm nào tại Thái Nguyên?';
  if (query.budget_scope === 'per_person' && !query.people) return 'Ngân sách này tính mỗi người. Bạn dự định ở mấy người để mình tính tổng chi phí?';
  return undefined;
}

export function costAdvice(room: Room, query: StructuredQuery): string {
  const cost = estimateRoomCost(room, query);
  const money = (value: number) => `${value.toLocaleString('vi-VN')} đ`;
  return `**${room.title}**\n- Tiền thuê ${money(cost.rent)}/tháng\n- Điện ${cost.electricity_kwh} kWh × ${money(room.electricity_price)} = ${money(cost.electricity)}\n- Nước ${cost.people} người × ${money(room.water_price)} = ${money(cost.water)}\n- Internet ${money(cost.internet)}, phí dịch vụ ${money(cost.service_fee)}\n- **Tổng ước tính ${money(cost.total)}/phòng/tháng, ${money(cost.per_person)}/người/tháng**\n- Tiền cọc ban đầu ${money(cost.deposit)}\n\n${cost.assumptions}`;
}

export function searchReply(query: StructuredQuery, rooms: AiRoom[], suggestions: AiRoom[], total: number, diagnostics: string[]): string {
  const area = query.address_area ? ' tại ' + query.address_area : query.near_location ? ' gần ' + landmarkLabel(query.near_location) : '';
  const price = (vnd: number, perMonth = true) => vnd % 100_000 === 0
    ? formatPriceVND(vnd, { perMonth })
    : vnd.toLocaleString('vi-VN') + (perMonth ? ' đ/tháng' : ' đ');
  let reply = total
    ? `Mình tìm thấy **${total} phòng**${area}`
    : `Mình chưa tìm thấy phòng${area} đáp ứng đủ các tiêu chí`;
  if (query.monthly_budget !== undefined) {
    const scope = query.budget_scope === 'per_person' ? 'mỗi người' : query.budget_scope === 'initial' ? '(tháng đầu + cọc)' : 'cả phòng';
    reply += ` với ${query.budget_scope === 'initial' ? 'ngân sách ban đầu' : 'tổng chi phí ước tính'} ${scope} ${query.budget_strict ? 'dưới' : 'tối đa'} **${price(query.monthly_budget, query.budget_scope !== 'initial')}**.`;
    if (query.budget_scope === 'initial') reply += ' Ước tính gồm tiền thuê tháng đầu, điện nước/dịch vụ theo dữ liệu tin và tiền cọc; khoản thu ban đầu chưa được ghi trên tin chưa thể tính.';
  } else if (query.max_price !== undefined) {
    reply += ` với giá thuê ${query._price_strict_lt ? 'dưới' : 'tối đa'} **${price(query.max_price)}**, chưa gồm điện nước.`;
  } else reply += total ? ' phù hợp với bạn.' : ' của bạn.';
  if (total > rooms.length) reply += ` Mình gửi bạn ${rooms.length} phòng đầu tiên.`;
  if (total && rooms[0] && (query.monthly_budget !== undefined || query.people)) {
    const room = rooms[0];
    const cost = room.cost_estimate;
    if (query.budget_scope === 'initial') {
      const initialTotal = cost.total + cost.deposit;
      reply += `\n\nVới **${room.title}**: tiền thuê ${cost.rent.toLocaleString('vi-VN')} đ/tháng; chi phí hàng tháng ước tính ${cost.total.toLocaleString('vi-VN')} đ/phòng; tiền cọc ${cost.deposit.toLocaleString('vi-VN')} đ; **tổng chi phí ban đầu ước tính ${initialTotal.toLocaleString('vi-VN')} đ** (tháng đầu và cọc).\n${cost.assumptions}`;
    } else {
      reply += `\n\nVới **${room.title}**, tổng ước tính là ${cost.total.toLocaleString('vi-VN')} đ/phòng, ${cost.per_person.toLocaleString('vi-VN')} đ/người/tháng.\n${cost.assumptions}`;
    }
  }
  if (!total && suggestions.length) {
    reply += '\n\n**Phương án tham khảo** (chưa đáp ứng đủ tiêu chí)';
    for (const room of suggestions) {
      const initial = query.budget_scope === 'initial'
        ? `; tổng chi phí ban đầu ước tính ${(room.cost_estimate.total + room.cost_estimate.deposit).toLocaleString('vi-VN')} đ (chi phí tháng đầu ${room.cost_estimate.total.toLocaleString('vi-VN')} đ + cọc ${room.cost_estimate.deposit.toLocaleString('vi-VN')} đ)`
        : '';
      reply += `\n- **${room.title}** — ${room.unmet_criteria.join('. ')}${initial}`;
    }
    if (query.monthly_budget !== undefined) reply += '\n\n' + suggestions[0].cost_estimate.assumptions;
  } else if (!total && diagnostics.length) {
    reply += '\n\n' + diagnostics.join('. ');
  }
  if (!query.near_location && !query.address_area) reply += '\n\nBạn muốn ở gần trường hay chỗ làm nào để tiện đi lại?';
  else if (query.max_price === undefined && query.monthly_budget === undefined) reply += '\n\nBạn dự tính dành bao nhiêu mỗi tháng cho tiền thuê phòng?';
  else if (!total) reply += '\n\nBạn muốn điều chỉnh tiêu chí nào để mình tìm thêm phòng cho bạn?';
  return reply;
}
