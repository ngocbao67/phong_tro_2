import { additionalPeopleCount, isRoomQuestion, normalizeConversationText, peopleReply } from './conversation.js';
import { isFilterStatement } from './criteria.js';
import { isHousingTrollInput, normalizeVietnameseSlang } from './vietnamese.js';

export type ChatScope = 'housing' | 'social' | 'off_topic' | 'unclear';

// Scope is checked before contextual replies, so a side question cannot consume
// a pending budget/room selection or be mistaken for a new search constraint.
export function chatScope(text: string): ChatScope {
  if (isHousingTrollInput(text)) return 'housing';
  const value = normalizeConversationText(normalizeVietnameseSlang(text));
  if (/^(?:(?:ban|hay|giup toi|giup minh|toi muon|vui long|cho toi|cho minh) )*(?:viet code|lap trinh|giai toan|giai bai tap|giai phuong trinh|lam tho|viet tho|ke chuyen|dich sang|dich tieng)\b/.test(value)) return 'off_topic';
  const housing = /phong tro|nha tro|thue tro|thue phong|tim phong|loc phong|phong nay|can nay|phong thu|phong so|gia phong|gia thue|tien thue|tien coc|dat coc|hoan coc|dien nuoc|gia dien(?! thoai)|gia nuoc|phi internet|tam tru|chu tro|chu nha|hop dong thue|chuyen tro|o ghep|ky tuc xa|chung cu mini|nha nguyen can|lua dao.*tro|tro.*lua dao|dat lich xem phong|hen xem phong|lich xem phong|muon xem phong/;
  if (housing.test(value) || /lich su (?:chat|hoi thoai)|tim bang ai|\btim tro\b/.test(value)) return 'housing';
  if (/\bmua (?:xe|sach|do|quan ao|vang|hang)\b/.test(value)) return 'off_topic';
  // These subjects remain outside scope even when they contain words such as
  // "cost", "comparison", "contract", "month" or "map" used by housing intents.
  if (/thoi tiet|du bao|bong da|the thao|ty so|chung khoan|co phieu|bitcoin|tien ao|crypto|chinh tri|bau cu|tong thong|thu tuong|chien tranh|lich su|dia ly|ban do the gioi|toan hoc|giai toan|phuong trinh|lap trinh|viet code|python|javascript|react|iphone|samsung galaxy|dien thoai|may tinh|laptop|du lich|ve may bay|khach san|cong thuc nau|cach nau|ke chuyen|lam tho|viet tho|dich sang|dich tieng|hoc tieng|bai tap|benh gi|chua benh|uong thuoc|trieu chung|dau dau|hop dong lao dong|hop dong mua ban/.test(value)) return 'off_topic';
  if (/^(?:(?:xin )?chao(?: ban|em|anh|bot|ad)?|hello(?: bot)?|hi|hey|alo|(?:ok )?cam on(?: ban|nhe)?|thanks|thank you|tam biet|bye|ok|duoc|dong y|co|khong|huy|bo qua|thoi)$/.test(value)
    || /ban la ai|ban ten gi|ban co the lam gi|ban lam duoc gi|ban dang lam gi|ban co hieu tieng viet|buon|chan qua|tam su/.test(value)) return 'social';
  if (/ictu|tnut|tump|tnue|tueba|tuaf|tnus|samsung|benh vien|z115|quyet thang|tan thinh|tich luong|gan truong|khu nao|o dau thuan tien|thu tuc|giay to|hop dong|tien nghi|tien ich|wifi|internet|dieu hoa|may lanh|may giat|nong lanh|ve sinh rieng|ban cong|thang may|gui xe|de xe|nuoi meo|nuoi cho|thu cung|nau an|gio giac|chung chu|dien tich|suc chua|ngan sach|chi phi|an ninh|tien dien|tien nuoc|tinh tien|tien phong|coc|phong|can ho|gac xep|gac lung|yen tinh|ngap|moi minh|nguoi yeu|them mot nguoi|bot mot nguoi/.test(value)) return 'housing';
  if (isFilterStatement(text) || isRoomQuestion(text) || peopleReply(text) !== undefined || additionalPeopleCount(text) !== undefined) return 'housing';
  // Short replies must remain available to the existing pending-question parser.
  if (/^(?:xem chi tiet|xem anh|so sanh|chi duong|tim duong|chua ung|khong ung|goi y lai|lam no tot hon)$/.test(value)
    || /dia chi|tong tien|rong bao nhieu|(?:\d+|bao nhieu|may) nguoi|^(?:dien|nuoc) (?:tinh|gia|bao nhieu)/.test(value)) return 'housing';
  if (/^\d+(?: \d+)?$/.test(value)) return 'housing';
  if (/^(?:ha noi|ha noi a|sai gon|tp hcm|da nang|hai phong|bac ninh|vinh phuc|nam dinh|thanh hoa|quang ninh|thai nguyen|hoi|hoi phong)$/.test(value)) return 'housing';
  if (/^(?:(?:duoi|tren|tu|toi da|toi thieu|khoang|tam|co|khong qua|cho|o) )?\d+(?:[a-z0-9 ]*(?:trieu|nghin|ngan|cu|chai|lit|xi|loet|canh|ty|ti|nguoi|m2|km|dong|vnd|tr|k|d|m))?(?: (?:quay dau|do lai|tro xuong|tro len|ruoi))?$|^(?:mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)(?: nguoi)?$|^(?:theo )?(?:thang|ngay|dem)$|re hon|re nhat|tiet kiem|khoang cach|uu tien|^loc$|^tim$|gia thap hon|quay dau|do lai/.test(value)) return 'housing';
  return 'unclear';
}

export function scopeReply(scope: Exclude<ChatScope, 'housing'>, text: string): string {
  const value = normalizeConversationText(text);
  if (scope === 'off_topic') return 'Mảng này nằm ngoài phạm vi của mình rồi bạn ơi. Còn chuyện tìm phòng trọ ở Thái Nguyên, so sánh phòng, tính chi phí hay thủ tục thuê trọ thì cứ gọi mình nhé! Bạn muốn bắt đầu từ đâu nè?';
  if (scope === 'unclear') return 'Mình chưa bắt đúng ý bạn rồi. Bạn đang muốn tìm phòng, hỏi thông tin phòng, tính chi phí hay tìm hiểu thủ tục thuê trọ nè?';
  if (/buon|chan qua|tam su/.test(value)) return 'Mình nghe bạn nè. Nếu chuyện tìm trọ, chọn phòng hay chi phí đang làm bạn lo, cứ chia sẻ từng chút nhé, mình cùng gỡ với bạn.';
  if (/cam on|thanks|thank you/.test(value)) return 'Có gì đâu nè, giúp được bạn là mình vui rồi 😊 Cần tìm phòng hay tính chi phí ở Thái Nguyên thì cứ nhắn mình nhé!';
  if (/tam biet|bye/.test(value)) return 'Tạm biệt bạn nha! Khi nào cần tìm trọ ở Thái Nguyên thì ghé gọi mình nhé 👋';
  if (/^(?:(?:xin )?chao|hello|hi|hey|alo)\b/.test(value)) return 'Chào bạn nha! 👋 Mình là bạn đồng hành tìm trọ ở Thái Nguyên: tìm phòng, so sánh, tính chi phí hay tìm hiểu thủ tục đều được nè. Hôm nay mình giúp bạn chuyện gì?';
  return 'Mình là trợ lý tìm trọ Thái Nguyên, sẵn sàng cùng bạn tìm một chỗ ở ưng ý nè! Mình có thể tìm phòng, xem thông tin, so sánh, tính chi phí và tư vấn thủ tục thuê trọ. Bạn muốn bắt đầu từ đâu?';
}
