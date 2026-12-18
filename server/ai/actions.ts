import type { AiChatAction, AiConversationContext, ClearAiFilter, SuggestedAiAction, RoomQuestionTopic, PendingAiQuestion } from '../../shared/ai.js';
import { getRoomById, listLocations, type Room } from '../db.js';
import { AMENITY_LABELS } from './search.js';
import { ROOM_TOPIC_QUESTIONS, requestedRoomTopics } from './conversation.js';
import { COMPARISON_PRIORITIES } from './comparison.js';
import { landmarkLabel } from '../../shared/landmarks.js';
import { landmarkGroup } from './criteria.js';

const filterFields = new Set(['near_location', 'max_distance_km', 'min_price', 'max_price', 'min_area', 'max_area', 'room_type', 'amenity', 'excluded_amenity', 'preferred_amenity', 'budget', 'people', 'gender', 'electricity_kwh', 'all']);
const questionKinds = new Set(['people', 'location', 'budget', 'rental_period', 'room', 'action', 'comparison_priority', 'comparison_location', 'comparison_selection']);
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const validText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 2000;

export function isClearAiFilter(value: unknown): value is ClearAiFilter {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  if (typeof data.field !== 'string' || !filterFields.has(data.field)) return false;
  if (data.field.includes('amenity')) return typeof data.value === 'string' && Object.hasOwn(AMENITY_LABELS, data.value);
  return true;
}

export function parseChatAction(value: unknown): AiChatAction | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Hành động không hợp lệ.');
  const data = value as Record<string, unknown>;
  switch (data.type) {
    case 'message':
      if (validText(data.text)) return { type: 'message', text: data.text.trim() };
      break;
    case 'answer':
      if (typeof data.question === 'string' && questionKinds.has(data.question) && validText(data.value)) return { type: 'answer', question: data.question as PendingAiQuestion['kind'], value: data.value };
      break;
    case 'select_room':
      if (validId(data.room_id)) return { type: 'select_room', room_id: data.room_id };
      break;
    case 'room_question':
      if (validId(data.room_id) && typeof data.topic === 'string' && Object.hasOwn(ROOM_TOPIC_QUESTIONS, data.topic)) return { type: 'room_question', room_id: data.room_id, topic: data.topic as RoomQuestionTopic };
      break;
    case 'compare':
      if (Array.isArray(data.room_ids) && data.room_ids.length === 2 && data.room_ids.every(validId)
        && data.room_ids[0] !== data.room_ids[1] && (data.priority === undefined || (typeof data.priority === 'string' && Object.hasOwn(COMPARISON_PRIORITIES, data.priority)))) return { type: 'compare', room_ids: [data.room_ids[0], data.room_ids[1]], priority: data.priority as keyof typeof COMPARISON_PRIORITIES | undefined };
      break;
    case 'add_amenity':
      if (typeof data.amenity === 'string' && Object.hasOwn(AMENITY_LABELS, data.amenity)) return { type: 'add_amenity', amenity: data.amenity };
      break;
    case 'clear_filter':
      if (isClearAiFilter(data.filter)) return { type: 'clear_filter', filter: { field: data.filter.field, value: data.filter.value } };
      break;
  }
  throw new Error('Hành động không hợp lệ.');
}

interface ActionResult extends AiConversationContext {
  structured_query: NonNullable<AiConversationContext['structured_query']>;
  rooms: Room[];
  suggest_rooms?: Room[];
}

export async function suggestedChatActions(result: ActionResult, lastQuestion: string): Promise<SuggestedAiAction[]> {
  const pending = result.pending_question;
  const publicRoom = (room: Room | null): room is Room => Boolean(room && room.status === 'available' && room.province === 'Thái Nguyên');
  const answer = (label: string, value: string): SuggestedAiAction => ({
    id: `answer-${pending!.kind}-${value}`, label, action: { type: 'answer', question: pending!.kind, value },
  });
  if (pending?.kind === 'people') return [1, 2, 3].map(count => answer(`${count} người`, `${count} người`));
  if (pending?.kind === 'rental_period') return [answer('Theo tháng', 'Theo tháng'), answer('Theo ngày', 'Theo ngày')];
  if (pending?.kind === 'location' || pending?.kind === 'comparison_location') {
    const group = landmarkGroup(lastQuestion);
    const locations = (await listLocations()).filter(location => !group || location.type === group.type);
    return locations.slice(0, 4).map(location =>
      answer('Gần ' + landmarkLabel(location.short_name), 'Gần ' + location.short_name));
  }
  if (pending?.kind === 'budget') {
    const prices = [...new Set(result.rooms.filter(publicRoom).map(room => room.price))].sort((a, b) => a - b).slice(0, 3);
    return prices.map(price => answer(`Tối đa ${price.toLocaleString('vi-VN')} đ`, `Tối đa ${price}đ`));
  }
  let ids = result.last_rooms?.map(room => room.id) || [];
  if (pending?.kind === 'room' && pending.candidate_ids) ids = pending.candidate_ids;
  const snapshots = await Promise.all(ids.map(id => getRoomById(id)));
  const available = snapshots.filter(publicRoom);
  if (pending?.kind === 'comparison_selection') {
    if (available.length >= 2) return [{ id: 'compare-first-two', label: 'So sánh hai phòng đầu', action: { type: 'compare', room_ids: [available[0].id, available[1].id] } }];
    return [{ id: 'find-rooms', label: 'Tìm thêm phòng', action: { type: 'message', text: 'Tìm phòng còn trống' } }];
  }
  if (pending?.kind === 'room' || pending?.kind === 'action') {
    const choices = snapshots.flatMap((room, index): SuggestedAiAction[] => publicRoom(room) ? [{
      id: `select-${room.id}`, label: `Phòng ${index + 1} — ${room.title}`,
      action: { type: 'select_room', room_id: room.id },
    }] : []).slice(0, 3);
    if (pending.kind === 'action') choices.unshift(answer('Lọc danh sách', 'lọc'));
    if (!choices.length) choices.push({ id: 'find-rooms', label: 'Tìm phòng còn trống', action: { type: 'message', text: 'Tìm phòng còn trống' } });
    return choices;
  }
  if (result.comparison) {
    const entries = Object.entries(COMPARISON_PRIORITIES) as Array<[keyof typeof COMPARISON_PRIORITIES, string]>;
    return entries.filter(([priority]) => priority !== result.comparison?.priority || pending?.kind === 'comparison_priority')
      .map(([priority, label]) => ({ id: `priority-${priority}`, label, action: { type: 'compare', room_ids: result.comparison!.room_ids, priority } }));
  }
  const selected = result.selected_room_id ? await getRoomById(result.selected_room_id) : null;
  if (publicRoom(selected)) {
    const alreadyAnswered = requestedRoomTopics(lastQuestion);
    const topics: Array<[RoomQuestionTopic, string]> = [
      ['electricity', 'Giá điện'], ['water', 'Giá nước'], ['deposit', 'Tiền cọc'], ['cost', 'Tổng chi phí'], ['directions', 'Chỉ đường'],
    ];
    return topics.filter(([topic]) => !alreadyAnswered.includes(topic)).slice(0, 4)
      .map(([topic, label]) => ({ id: `${topic}-${selected.id}`, label, action: { type: 'room_question', room_id: selected.id, topic } }));
  }
  const rooms = result.rooms.filter(publicRoom);
  const actions: SuggestedAiAction[] = [];
  if (rooms[0]) actions.push({ id: `cost-${rooms[0].id}`, label: 'Tính tổng chi phí', action: { type: 'room_question', room_id: rooms[0].id, topic: 'cost' } });
  if (result.structured_query.max_price !== undefined) actions.push({ id: 'clear-max-price', label: 'Bỏ giới hạn giá', action: { type: 'clear_filter', filter: { field: 'max_price' } } });
  if (result.structured_query.monthly_budget !== undefined) actions.push({ id: 'clear-budget', label: 'Bỏ ngân sách tổng', action: { type: 'clear_filter', filter: { field: 'budget' } } });
  for (const code of result.structured_query.amenities) actions.push({
    id: `clear-amenity-${code}`, label: `Bỏ ${AMENITY_LABELS[code] || code}`,
    action: { type: 'clear_filter', filter: { field: 'amenity', value: code } },
  });
  if (rooms[0]) actions.push({ id: `select-${rooms[0].id}`, label: `Xem ${rooms[0].title}`, action: { type: 'select_room', room_id: rooms[0].id } });
  if (rooms.length >= 2) actions.push({ id: 'compare-rooms', label: 'So sánh 2 phòng', action: { type: 'compare', room_ids: [rooms[0].id, rooms[1].id] } });
  if (rooms.length) actions.push({ id: 'cheaper', label: 'Tìm phòng rẻ hơn', action: { type: 'message', text: 'Có phòng nào rẻ hơn không?' } });
  if (!result.structured_query.amenities.includes('air_conditioner') && rooms.some(room => room.amenities.includes('air_conditioner'))) actions.push({ id: 'require-ac', label: 'Lọc thêm điều hòa', action: { type: 'add_amenity', amenity: 'air_conditioner' } });
  if (!rooms.length && result.suggest_rooms?.some(publicRoom)) {
    const query = result.structured_query;
    if (query.max_price !== undefined) actions.push({ id: 'clear-max-price', label: 'Bỏ giá thuê tối đa', action: { type: 'clear_filter', filter: { field: 'max_price' } } });
    if (query.monthly_budget !== undefined) actions.push({ id: 'clear-budget', label: 'Bỏ ngân sách tổng', action: { type: 'clear_filter', filter: { field: 'budget' } } });
    if (query.max_distance_km !== undefined) actions.push({ id: 'clear-radius', label: 'Bỏ giới hạn khoảng cách', action: { type: 'clear_filter', filter: { field: 'max_distance_km' } } });
    const alternative = result.suggest_rooms.find(publicRoom)!;
    actions.push({ id: `select-${alternative.id}`, label: `Xem ${alternative.title}`, action: { type: 'select_room', room_id: alternative.id } });
  }
  if (!actions.length && !available.length) {
    actions.push({ id: 'find-rooms', label: 'Tìm phòng còn trống', action: { type: 'message', text: 'Tìm phòng còn trống' } });
    actions.push({ id: 'procedure', label: 'Thủ tục thuê phòng', action: { type: 'message', text: 'Thủ tục thuê phòng cần những gì?' } });
  }
  return [...new Map(actions.map(action => [action.id, action])).values()].slice(0, 6);
}
