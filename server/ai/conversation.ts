import type { PendingAiQuestion, StructuredQuery, RoomQuestionTopic } from '../../shared/ai.js';
import type { Room } from '../db.js';
import { AMENITY_LABELS, costAdvice } from './search.js';
import { amenityPatterns, isBareAmenity, isFilterStatement } from './criteria.js';
import { normalizeVietnameseSlang } from './vietnamese.js';

export function normalizeConversationText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9_]+/g, ' ').trim();
}

const numberWords: Record<string, number> = {
  mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10,
};

function normalizedPeopleText(text: string): string {
  return normalizeConversationText(normalizeVietnameseSlang(text))
    .replace(/\b(?:mk|m)\b/g, 'minh')
    .replace(/\bt\b/g, 'toi')
    .replace(/\bny\b/g, 'nguoi yeu')
    .replace(/\bbn\b/g, 'ban')
    .replace(/(\d+)\s*ng\b/g, '$1 nguoi');
}

export function conversationNumber(text: string): number | undefined {
  const normalized = normalizeConversationText(text);
  const number = normalized.match(/^(?:(?:o|cho|co|phong|can|thu|so|la|chung toi|bon minh|minh)\s+)*(\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)(?:\s+(?:nguoi|ban|nhe|a))*$/);
  if (!number) return undefined;
  const value = numberWords[number[1]] ?? Number(number[1]);
  return Number.isInteger(value) && value > 0 && value <= 50 ? value : undefined;
}

export function peopleReply(text: string): number | undefined {
  const value = normalizedPeopleText(text);
  const numberValue = (word: string) => numberWords[word] ?? Number(word);
  // Natural occupancy statements may be embedded in a longer search request.
  if (/\b(?:o|song) mot minh\b/.test(value)) return 1;
  if (/\b(?:hai|2) dua(?: minh| chung minh)?\b/.test(value)) return 2;
  if (/\b(?:o|song) cung (?:nguoi yeu|ban gai|ban trai|vo|chong)\b/.test(value)) return 2;
  const embeddedFriends = value.match(/\btoi va (\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) (?:nguoi )?ban(?: nua)?\b/);
  if (embeddedFriends) return numberValue(embeddedFriends[1]) + 1;
  const embeddedGroup = value.match(/\b(?:bon minh|chung minh|chung toi|bon toi|bọn tôi) (?:co|gom) (\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) nguoi\b/);
  if (embeddedGroup) return numberValue(embeddedGroup[1]);
  if (/^(?:(?:minh|em|toi|bon minh|chung minh|chung toi) )?(?:o|song) (?:mot|1) minh(?: thoi| a| nhe)?$/.test(value)
    || /^(?:mot|1) minh$/.test(value)) return 1;
  if (/^(?:hai|2) dua (?:minh|chung minh)(?: o chung| song chung| o ghep)?$/.test(value)) return 2;
  if (/^(?:(?:minh|em|toi|bon minh|chung minh|chung toi) )?(?:o|song) cung (?:(?:mot|1) )?(?:nguoi yeu|ban gai|ban trai|vo|chong|mot nguoi ban|nguoi ban|mot ban|ban)(?: nua)?$/.test(value)) return 2;
  const friends = value.match(/^(?:toi|minh|em) va (\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) (?:nguoi )?ban(?: nua)?$/);
  if (friends) return numberValue(friends[1]) + 1;
  const group = value.match(/^(?:(?:bon minh|chung minh|chung toi|minh|em|toi) )?(?:co|gom) (\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) nguoi$/);
  if (group) return numberValue(group[1]);
  const count = value.match(/^(?:(?:minh|em|toi|bon minh|chung minh|chung toi) )?(?:o |o ghep |cho |co )?(\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) (?:nguoi|ban|dua)(?: thoi| a| nhe)?$/);
  return count ? numberValue(count[1]) : undefined;
}

/** Returns a positive delta only for explicitly additive occupancy updates. */
export function additionalPeopleCount(text: string): number | undefined {
  const value = normalizedPeopleText(text);
  const reduction = value.match(/\b(?:bot|giam) (\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) (?:nguoi|ban)(?: nua)?\b/);
  if (reduction) {
    const count = numberWords[reduction[1]] ?? Number(reduction[1]);
    return Number.isInteger(count) && count > 0 && count <= 20 ? -count : undefined;
  }
  const addition = value.match(/\bthem (\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) (?:nguoi|ban)(?: nua)?\b/);
  if (addition) {
    const count = numberWords[addition[1]] ?? Number(addition[1]);
    return Number.isInteger(count) && count > 0 && count <= 20 ? count : undefined;
  }
  const match = value.match(/^(?:them )?(\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) (?:nguoi|ban)(?: nua)?$/);
  if (!match || !/^(?:them |.* nua$)/.test(value)) return undefined;
  const count = numberWords[match[1]] ?? Number(match[1]);
  return Number.isInteger(count) && count > 0 && count <= 20 ? count : undefined;
}

export function roomOrdinal(text: string): number | undefined {
  const normalized = normalizeConversationText(text);
  if (/phong dau tien|can dau tien/.test(normalized)) return 0;
  const ordinal = normalized.match(/(?:phong|can)\s*(?:(?:thu|so)\s*)?(\d+|nhat|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)\b(?!\s*(?:nguoi|ban)\b)/);
  if (!ordinal) return undefined;
  const number = ordinal[1] === 'nhat' ? 1 : numberWords[ordinal[1]] ?? Number(ordinal[1]);
  return number - 1;
}

export function isSearchChange(text: string): boolean {
  if (isFilterStatement(text)) return true;
  const normalized = normalizeConversationText(text);
  return /\b(?:tim|loc|doi|them|bot|giam|uu tien|khong can|khong yeu cau|khong muon|phai co|can co|bat buoc|gan nhat)\b|(?:muon|can)\s+(?:(?:thue|tim|o)\s+)?(?:phong|can|khu)\b|phong khac|can khac|phong nao|re hon|tiet kiem hon|gia thap hon|cach toi da \d/.test(normalized)
    && !/chi duong|tim duong/.test(normalized);
}

export const ROOM_TOPIC_QUESTIONS: Record<RoomQuestionTopic, string> = {
  details: 'Xem chi tiết phòng này', electricity: 'Giá điện bao nhiêu?', water: 'Nước tính thế nào?',
  internet: 'Phí internet bao nhiêu?', deposit: 'Tiền cọc bao nhiêu?', capacity: 'Ở tối đa bao nhiêu người?',
  area: 'Diện tích bao nhiêu?', rent: 'Giá thuê bao nhiêu?', location: 'Địa chỉ ở đâu?',
  amenities: 'Phòng này có những tiện nghi gì?', cost: 'Tính tổng chi phí phòng này',
  directions: 'Chỉ đường đến phòng này', verification: 'Thông tin an ninh đã được xác minh chưa?',
};

function requestedAmenities(normalized: string, internetFee: boolean) {
  return amenityPatterns.filter(({ code, pattern }) => {
    if (code === 'wifi' && internetFee) return false;
    if (code === 'free_hours' && /gio giac|ra vao|chung chu/.test(normalized)) return true;
    if (code === 'private_bathroom' && /ve sinh/.test(normalized)) return true;
    return pattern.test(normalized);
  });
}

export function requestedRoomTopics(text: string): RoomQuestionTopic[] {
  const normalized = normalizeConversationText(normalizeVietnameseSlang(text));
  const topics: RoomQuestionTopic[] = [];
  if (/con phong|con (?:khong|trong)|da thue/.test(normalized)) topics.push('details');
  if (/\bdien\b(?!\s*(?:tich|thoai))/.test(normalized)) topics.push('electricity');
  if (/\bnuoc\b/.test(normalized) && (!/nuoc nong/.test(normalized) || /gia nuoc|tien nuoc|dien nuoc/.test(normalized))) topics.push('water');
  const internetPart = normalized.split(/\b(?:va|con)\b/).filter(part => /internet|wifi|\bmang\b/.test(part)).join(' ');
  const internetFee = /\b(?:gia|tien|phi|tinh)\b|bao nhieu/.test(internetPart.replace(/tien nghi|tien ich/g, ''));
  if (internetFee) topics.push('internet');
  if (/coc/.test(normalized)) topics.push('deposit');
  if (/bao nhieu nguoi|may nguoi|toi da.*nguoi|\d+\s*nguoi/.test(normalized)) topics.push('capacity');
  if (/dien tich|\brong\b|bao nhieu (?:m2|met vuong)/.test(normalized)) topics.push('area');
  if (/gia thue|gia phong|tien thue|tien phong|thue.*bao nhieu|^gia$|\bgia bao nhieu\b|bao nhieu tien (?:1|mot) thang|(?:1|mot) thang bao nhieu tien/.test(normalized)) topics.push('rent');
  if (/dia chi|vi tri|o dau/.test(normalized)) topics.push('location');
  if (/chi phi|tong tien|tinh tien|tong.*dien nuoc|tong (?:het )?bao nhieu|ca dien nuoc (?:thi )?(?:het )?bao nhieu/.test(normalized)) topics.push('cost');
  if (/an ninh|an toan|ngap|on ao|camera|gio dong cua|thoi han thue|o toi thieu|gac lung|gac xep/.test(normalized)) topics.push('verification');
  const amenities = requestedAmenities(normalized, internetFee);
  if (amenities.length || /tien nghi|tien ich/.test(normalized)) topics.push('amenities');
  return topics;
}

export function isRoomQuestion(text: string): boolean {
  const normalized = normalizeConversationText(text);
  if (/la gi|nghia la gi|hoat dong (?:ra sao|the nao|nhu the nao)/.test(normalized) && !/phong nay|can nay|phong thu|phong so/.test(normalized)) return false;
  if (isBareAmenity(text)) return true;
  const parts = normalized.replace(/ (?:a|nhe)$/, '').split(' va ');
  if (parts.every(part => /^(?:gia|gia thue|gia phong|tien thue|tien phong|dien|nuoc|dien nuoc|(?:gia|tien|phi) (?:dien|nuoc|dien nuoc|internet|wifi|mang)|tien coc|coc|dia chi|vi tri|dien tich|tien nghi|tong tien|tong chi phi|chi phi)$/.test(part))) return true;
  if (/^(?:tong tien|tong chi phi|chi phi) (?:cho )?\d+ nguoi(?: \d+ (?:kwh|so dien))?$/.test(normalized)) return true;
  return !isSearchChange(text) && requestedRoomTopics(text).length > 0
    && (/bao nhieu|may nguoi|may thang|khi nao|\bgi\b|\bco\b|\bcon\b|khong|the nao|thi sao|tinh sao|o dau|phong nay|can nay|vua xem|tinh tien|tinh tong/.test(normalized) || text.includes('?'));
}

export function answerRoomFact(text: string, room: Room, query: StructuredQuery = { province: 'Thái Nguyên', amenities: [] }): string | undefined {
  const normalized = normalizeConversationText(normalizeVietnameseSlang(text));
  const topics = requestedRoomTopics(text);
  const money = (amount: number) => `${amount.toLocaleString('vi-VN')} đ`;
  const facts: string[] = [];
  const totalCost = topics.includes('cost');
  if (!totalCost) {
    if (topics.includes('electricity')) facts.push(`Giá điện ${money(room.electricity_price)}/kWh.`);
    if (topics.includes('water')) facts.push(`Giá nước được lưu ${money(room.water_price)}/người/tháng. Bạn cần xác nhận cách tính với chủ trọ.`);
    if (topics.includes('internet')) facts.push(`Phí internet ${money(room.internet_price)}/phòng/tháng.`);
    if (topics.includes('rent')) facts.push(`Giá thuê ${money(room.price)}/tháng.`);
    if (topics.includes('deposit')) {
      if (/hoan|tra lai|mat coc/.test(normalized)) facts.push('Tin chưa lưu điều kiện hoàn cọc. Bạn cần xác nhận điều kiện này trong hợp đồng với chủ trọ.');
      else if (/may thang|bao nhieu thang/.test(normalized) && room.price > 0) facts.push(`Tiền cọc ${money(room.deposit)}, tương đương ${(room.deposit / room.price).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tháng tiền thuê.`);
      else facts.push(`Tiền cọc ${money(room.deposit)}. Điều kiện hoàn cọc cần xác nhận trong hợp đồng.`);
    }
  }
  if (topics.includes('capacity')) {
    const people = normalized.match(/(\d+)\s*nguoi/);
    facts.push(`Sức chứa tối đa ${room.max_people} người.`);
    if (people) facts.push(Number(people[1]) <= room.max_people
      ? `Theo sức chứa trên tin, ${people[1]} người đáp ứng giới hạn này.`
      : `${people[1]} người vượt giới hạn trên tin. Bạn cần chọn phòng có sức chứa phù hợp.`);
  }
  if (topics.includes('area')) facts.push(`Diện tích ${room.area} m².`);
  if (topics.includes('location')) facts.push(`Địa chỉ ${room.address}.`);
  if (/con phong|con (?:khong|trong)|da thue/.test(normalized)) facts.push('Tin hiện được chủ trọ đánh dấu còn phòng. Bạn nên xác nhận trước khi đến xem.');
  if (topics.includes('verification')) facts.push('Tin chưa có dữ liệu xác minh cho thông tin này. Bạn cần kiểm tra trực tiếp hoặc xác nhận với chủ trọ.');
  if (totalCost && topics.includes('deposit') && /hoan|tra lai|mat coc/.test(normalized)) facts.push('Tin chưa lưu điều kiện hoàn cọc. Bạn cần xác nhận điều kiện này trong hợp đồng với chủ trọ.');
  if (topics.includes('amenities')) {
    const requested = requestedAmenities(normalized, topics.includes('internet'));
    if (!requested.length) facts.push(`Tiện nghi được ghi nhận ${room.amenities.map(code => AMENITY_LABELS[code] || code).join(', ') || 'chưa cập nhật'}.`);
    for (const { code } of requested) {
      const label = AMENITY_LABELS[code];
      facts.push(room.amenities.includes(code) ? `Tin ghi nhận có ${label}.` : `Tin chưa ghi nhận ${label}, bạn cần xác nhận với chủ trọ.`);
    }
  }
  if (totalCost) {
    const details = costAdvice(room, query);
    facts.push(details.slice(details.indexOf('\n') + 1));
  }
  if (!facts.length) return undefined;
  return `**${room.title}**\n\n${facts.join('\n\n')}`;
}

export function pendingSearchQuestion(query: StructuredQuery): PendingAiQuestion | undefined {
  if (query.min_price !== undefined && query.max_price !== undefined && query.min_price > query.max_price) return undefined;
  if (query.min_area !== undefined && query.max_area !== undefined && query.min_area > query.max_area) return undefined;
  if (query.budget_scope === 'per_person' && !query.people) return { kind: 'people' };
  if (!query.near_location && !query.address_area) return { kind: 'location' };
  if (query.max_price === undefined && query.monthly_budget === undefined) return { kind: 'budget' };
  return undefined;
}

export function pendingReplyText(text: string, pending?: PendingAiQuestion): string {
  const value = conversationNumber(text);
  const ordinal = roomOrdinal(text);
  const people = peopleReply(text);
  if (people) return String(people) + ' người';
  if (pending?.kind === 'people' && value && ordinal === undefined) return `${value} người`;
  if (pending?.kind === 'budget' && ordinal === undefined) {
    if (value) return `${value} triệu`;
    if (/^\s*\d+(?:[.,]\d+)?\s*$/.test(text)) {
      const amount = Number(text.replace(',', '.'));
      let unit = 'đ';
      if (amount < 50) unit = 'triệu';
      else if (amount < 10000) unit = 'nghìn';
      return `${text.trim()} ${unit}`;
    }
  }
  if (pending?.kind === 'room' && !isSearchChange(text) && (value || ordinal !== undefined || /\b(?:phong|can|nha tro)\b/.test(normalizeConversationText(text))) && !/^(?:cam on|thanks|xin chao|chao ban)\b/.test(normalizeConversationText(text))) {
    const original = pending.request.replace(/(?:phòng|căn)\s+(?:(?:thứ|số)\s+)?(?:\d+|nhất|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười)\b/gi, 'phòng');
    return value ? `${original}. Phòng thứ ${value}` : `${original}. ${text}`;
  }
  return text;
}
