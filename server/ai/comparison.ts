import type { ComparisonPriority, StructuredQuery } from '../../shared/ai.js';
import { landmarkLabel } from '../../shared/landmarks.js';
import type { Room, LocationItem } from '../db.js';
import { AMENITY_LABELS, evaluateAiRoom } from './search.js';
import { normalizeConversationText, roomOrdinal } from './conversation.js';

export const COMPARISON_PRIORITIES: Record<ComparisonPriority, string> = {
  cost: 'Tổng chi phí', area: 'Diện tích', distance: 'Khoảng cách', amenities: 'Tiện nghi', deposit: 'Tiền cọc',
};

export function comparisonPriorityFromText(text: string): ComparisonPriority | undefined {
  const normalized = normalizeConversationText(text)
    .replace(/^(?:toi|minh|em)\s+/, '').replace(/^(?:uu tien|chon theo|can|muon)\s+/, '')
    .replace(/\s+(?:nhe|a)$/, '');
  if (/^(?:tong chi phi|chi phi|tiet kiem|re hon|gia re|gia)$/.test(normalized)) return 'cost';
  if (/^(?:dien tich|rong|rong hon)$/.test(normalized)) return 'area';
  if (/^(?:khoang cach|gan|gan truong|gan hon)$/.test(normalized)) return 'distance';
  if (/^(?:tien nghi|nhieu tien nghi|day du tien nghi)$/.test(normalized)) return 'amenities';
  if (/^(?:tien coc|coc|it coc|coc thap)$/.test(normalized)) return 'deposit';
  return undefined;
}

export function comparisonRoomIds(text: string, snapshots: Array<{ id: string }>, available: Room[]): [string, string] | undefined {
  const normalized = normalizeConversationText(text);
  const references: Array<{ position: number; end: number; id?: string }> = [];
  for (const room of available) {
    const title = normalizeConversationText(room.title);
    const source = ` ${normalized} `;
    let position = source.indexOf(` ${title} `);
    while (position >= 0) {
      references.push({ position, end: position + title.length, id: room.id });
      position = source.indexOf(` ${title} `, position + title.length + 1);
    }
  }
  const ordinals = /(?:phong|can)\s*(?:(?:thu|so)\s*)?(\d+|nhat|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)\b|(?:^|\bva\s+)(\d+)\b/g;
  for (const match of normalized.matchAll(ordinals)) {
    if (references.some(reference => match.index! >= reference.position && match.index! < reference.end)) continue;
    const index = roomOrdinal(`phòng ${match[1] || match[2]}`);
    references.push({ position: match.index!, end: match.index! + match[0].length, id: index === undefined ? undefined : snapshots[index]?.id });
  }
  if (!references.length) {
    const first = snapshots.filter(snapshot => available.some(room => room.id === snapshot.id)).slice(0, 2);
    return first.length === 2 ? [first[0].id, first[1].id] : undefined;
  }
  references.sort((a, b) => a.position - b.position || b.end - a.end);
  const selected: string[] = [];
  let previousEnd = -1;
  for (const reference of references) {
    if (reference.position < previousEnd) continue;
    const samePosition = references.filter(other => other.position === reference.position && other.end === reference.end);
    if (!reference.id || new Set(samePosition.map(other => other.id)).size > 1) return undefined;
    if (!selected.includes(reference.id)) selected.push(reference.id);
    previousEnd = reference.end;
  }
  return selected.length === 2 ? [selected[0], selected[1]] : undefined;
}

function tableCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/[\r\n]/g, ' ');
}

export function compareRooms(rooms: [Room, Room], query: StructuredQuery, location?: LocationItem, priority?: ComparisonPriority) {
  const evaluated = rooms.map(room => evaluateAiRoom(room, query, location));
  const money = (amount: number) => `${amount.toLocaleString('vi-VN')} đ`;
  const rows = [
    ['Giá thuê/tháng', ...rooms.map(room => money(room.price))],
    ['Tổng ước tính/phòng/tháng', ...evaluated.map(room => money(room.cost_estimate.total))],
    ['Ước tính/người/tháng', ...evaluated.map(room => money(room.cost_estimate.per_person))],
    ['Diện tích', ...rooms.map(room => `${room.area} m²`)],
    ['Khoảng cách đường chim bay', ...evaluated.map(room => location
      ? room.distance_km === undefined ? 'Chưa có GPS' : `${room.distance_km.toFixed(2)} km đến ${landmarkLabel(location.short_name)}`
      : 'Chưa chọn điểm mốc')],
    ['Tiện nghi trên tin', ...rooms.map(room => room.amenities.map(code => AMENITY_LABELS[code] || code).join(', ') || 'Chưa cập nhật')],
    ['Sức chứa tối đa', ...rooms.map(room => `${room.max_people} người`)],
    ['Tiền cọc ban đầu', ...rooms.map(room => money(room.deposit))],
  ];
  let reply = `Mình đặt hai phòng cạnh nhau cho bạn dễ cân nhắc nha!\n\n| Tiêu chí | ${tableCell(rooms[0].title)} | ${tableCell(rooms[1].title)} |\n| --- | --- | --- |\n`;
  reply += rows.map(row => `| ${row.map(tableCell).join(' | ')} |`).join('\n');
  for (let index = 0; index < 2; index++) {
    const current = evaluated[index];
    const other = evaluated[1 - index];
    const differences: string[] = [];
    if (current.cost_estimate.total < other.cost_estimate.total) differences.push(`Tổng ước tính thấp hơn ${money(other.cost_estimate.total - current.cost_estimate.total)}/tháng`);
    if (current.area > other.area) differences.push(`Rộng hơn ${(current.area - other.area).toLocaleString('vi-VN')} m²`);
    if (current.deposit < other.deposit) differences.push(`Cọc thấp hơn ${money(other.deposit - current.deposit)}`);
    if (current.distance_km !== undefined && other.distance_km !== undefined && current.distance_km < other.distance_km) differences.push(`Gần ${landmarkLabel(location?.short_name)} hơn ${(other.distance_km - current.distance_km).toFixed(2)} km đường chim bay`);
    const additional = current.amenities.filter(code => !other.amenities.includes(code));
    if (additional.length) differences.push(`Tin ghi nhận thêm ${additional.map(code => AMENITY_LABELS[code] || code).join(', ')}`);
    if (current.unmet_criteria.length) differences.push(`Chưa đáp ứng tiêu chí hiện tại — ${current.unmet_criteria.join('. ')}`);
    if (differences.length) reply += `\n\n**${current.title}**\n${differences.map(item => `- ${item}`).join('\n')}`;
  }
  reply += `\n\n${evaluated[0].cost_estimate.assumptions}`;
  if (!priority) return { reply_text: `${reply}\n\nBạn ưu tiên tổng chi phí, diện tích, khoảng cách, tiện nghi hay tiền cọc nè?`, needs_priority: true, needs_location: false };
  if (priority === 'distance' && !location) return { reply_text: `${reply}\n\nBạn muốn tính khoảng cách từ trường hoặc địa điểm nào tại Thái Nguyên?`, needs_priority: false, needs_location: true };
  if (priority === 'distance' && evaluated.some(room => room.distance_km === undefined)) return { reply_text: `${reply}\n\nChưa đủ GPS của cả hai phòng để kết luận phòng nào gần hơn. Bạn muốn cân nhắc theo tiêu chí nào khác?`, needs_priority: true, needs_location: false };
  const values: Record<ComparisonPriority, number[]> = {
    cost: evaluated.map(room => room.cost_estimate.total),
    area: rooms.map(room => -room.area),
    distance: evaluated.map(room => room.distance_km ?? Infinity),
    amenities: rooms.map(room => -(query.preferred_amenities?.length
      ? query.preferred_amenities.filter(code => room.amenities.includes(code)).length
      : room.amenities.length)),
    deposit: rooms.map(room => room.deposit),
  };
  const eligible = evaluated.map((room, index) => ({ room, index })).filter(item => !item.room.unmet_criteria.length);
  if (!eligible.length) return { reply_text: `${reply}\n\nCả hai phòng đều chưa đáp ứng đầy đủ tiêu chí hiện tại. Bạn muốn điều chỉnh điều kiện nào trước khi lựa chọn?`, needs_priority: false, needs_location: false };
  if (eligible.length === 2 && values[priority][0] === values[priority][1]) return { reply_text: `${reply}\n\nHai phòng bằng nhau theo ưu tiên ${COMPARISON_PRIORITIES[priority].toLowerCase()}. Bạn muốn dùng tiêu chí nào khác để lựa chọn?`, needs_priority: true, needs_location: false };
  eligible.sort((a, b) => values[priority][a.index] - values[priority][b.index]);
  const chosen = eligible[0].room;
  reply += `\n\n**Gợi ý chọn ${chosen.title}** theo ưu tiên ${COMPARISON_PRIORITIES[priority].toLowerCase()}.`;
  if (eligible.length === 1) reply += ' Đây là phòng đáp ứng đầy đủ các điều kiện bắt buộc hiện tại.';
  if (priority === 'cost') reply += ` Tổng ước tính ${money(chosen.cost_estimate.total)}/phòng/tháng theo giả định trên.`;
  if (priority === 'area') reply += ` Diện tích ${chosen.area} m².`;
  if (priority === 'distance') reply += ` Cách ${landmarkLabel(location!.short_name)} ${chosen.distance_km!.toFixed(2)} km đường chim bay.`;
  if (priority === 'deposit') reply += ` Tiền cọc ${money(chosen.deposit)}.`;
  if (priority === 'amenities') reply += ' Kết luận dựa trên số tiện nghi được ghi nhận phù hợp với ưu tiên hiện tại.';
  return { reply_text: reply, needs_priority: false, needs_location: false };
}
