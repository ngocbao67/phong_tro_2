import { normalizeVietnameseMoneyWords, normalizeVietnameseSlang, stripAccents } from './vietnamese.js';
import type { landmarkLabels } from '../../shared/landmarks.js';

const landmarkAliases: Record<keyof typeof landmarkLabels, string[]> = {
  ICTU: ['cntt', 'cong nghe thong tin', 'truyen thong', 'z115', 'quyet thang'],
  TNUT: ['ky thuat cong nghiep', 'ktcn', 'tich luong', 'duong 3 2'],
  TUMP: ['y duoc', 'dh y', 'y khoa'],
  TNUE: ['su pham', 'dhsp'],
  TUEBA: ['kinh te', 'qtkd'],
  TUAF: ['nong lam'],
  TNUS: ['khoa hoc', 'tu nhien', 'tan thinh'],
  SAMSUNG: ['yen binh', 'sevt', 'pho yen'],
  KCN_SONGCONG: ['song cong'],
  KCN_DIEMTHUY: ['diem thuy', 'phu binh'],
  BVTW_TN: ['benh vien trung uong', 'bvtw', 'bv trung uong'],
  BVA_TN: ['benh vien a', 'bv a', 'bva'],
  TT_TPTN: ['trung tam', 'quang truong', 'cho thai nguyen'],
};

const locationPatterns = Object.entries(landmarkAliases).map(([code, aliases]) => ({
  code, pattern: new RegExp('\\b(?:' + [code.toLowerCase(), ...aliases].join('|') + ')\\b'),
}));

export function findLandmark(ascii: string): string | undefined {
  const value = ascii.replace(/[^a-z0-9_]+/g, ' ');
  return locationPatterns.find(({ pattern }) => pattern.test(value))?.code;
}

export function landmarkGroup(text: string) {
  const place = stripAccents(text).trim().replace(/^(?:o )?(?:gan|quanh) /, '').replace(/[.!?]+$/, '');
  if (/^(?:truong|truong dai hoc|dai hoc)$/.test(place)) return { type: 'university', label: 'trường' };
  if (/^(?:benh vien|bv)$/.test(place)) return { type: 'hospital', label: 'bệnh viện' };
  if (/^(?:khu cong nghiep|kcn)$/.test(place)) return { type: 'industrial_zone', label: 'khu công nghiệp' };
}

const amenityAliases: Record<string, string[]> = {
  air_conditioner: ['dieu hoa', 'may lanh', 'ac'],
  wifi: ['wifi', 'internet', 'mang'],
  parking: ['cho de xe', 'de xe', 'gui xe', 'bai xe', 'nha xe'],
  water_heater: ['nong lanh', 'nuoc nong'],
  private_bathroom: ['khep kin', 'wc rieng', 've sinh rieng', 'toilet rieng'],
  washing_machine: ['may giat'],
  refrigerator: ['tu lanh'],
  kitchen: ['bep', 'nau an'],
  balcony: ['ban cong'],
  elevator: ['thang may'],
  pet_allowed: ['thu cung', 'nuoi cho', 'nuoi meo', 'pet'],
  free_hours: ['gio giac tu do', 'ra vao tu do', 'tu do gio giac', '24/24', '24/7', 'khong chung chu'],
};

export const amenityPatterns = Object.entries(amenityAliases).map(([code, aliases]) => ({
  code, pattern: new RegExp('\\b(?:' + [code, ...aliases].join('|') + ')\\b'),
}));

export function isBareAmenity(text: string): boolean {
  const value = stripAccents(normalizeVietnameseSlang(text)).replace(/[.!]+$/, '').replace(/ (?:nhe|nha|a)$/, '').trim();
  return value.split(/\s*[,;+&]\s*| (?:va|voi) /).every(part =>
    amenityPatterns.some(({ pattern }) => part.match(pattern)?.[0] === part));
}

export const priceUnit = '(?:trieu|tr|cu|chai|lit|xi|loet|k|nghin|ngan|canh|ty|ti|vnd|dong)';
const amount = new RegExp('\\b(?:\\d+(?:[.,]\\d+)*\\s*(?:' + priceUnit + '\\d?|d)|\\d+\\s*(?:trieu|tr|cu|chai)?\\s*ruoi|\\d{5,11}|\\d{1,3}(?:[.,]\\d{3})+)\\b');

export function hasPrice(ascii: string): boolean {
  return amount.test(normalizeVietnameseMoneyWords(ascii));
}

export function isBudgetStatement(ascii: string): boolean {
  const normalized = normalizeVietnameseMoneyWords(ascii);
  const token = amount.exec(normalized);
  if (!token || /^0\d{8,10}$/.test(token[0])) return false;
  const prefix = normalized.slice(0, token.index).replace(/[^a-z0-9]+/g, ' ').trim();
  // An amount in a deposit question, phone number or other narrative is not a rent filter.
  if (!prefix) return /[a-z]/.test(token[0]) || !normalized.slice(token[0].length).trim();
  const qualifier = prefix
    .replace(/^(?:minh|toi|em|bon minh|tui|anh|chi)\s+/, '')
    .replace(/^(?:tai chinh|ngan sach|budget|gia(?: thue| phong)?|tien (?:thue|phong)|tong(?: chi phi)?|moi nguoi|co phong(?: nao)?)(?: (?:cua )?(?:minh|toi|em))?\b/, '').trim()
    .replace(/^(?:chi )?(?:co|con|la)\b/, '').trim();
  return !qualifier || /^(?:duoi|tren|tu|toi da|toi thieu|khong qua|tam|khoang|tang len|giam xuong)$/.test(qualifier);
}

// Short, explicit criteria must work both at the start of a chat and while
// another question is pending. Questions about a room are handled separately.
export function isFilterStatement(text: string): boolean {
  const ascii = stripAccents(normalizeVietnameseSlang(text));
  const value = ascii.replace(/[^a-z0-9_]+/g, ' ').trim();
  if (/la gi|nghia la gi|(?:khong|chua) (?:muon )?(?:tim|thue|loc) phong/.test(value)) return false;
  if (isBudgetStatement(ascii) || landmarkGroup(text)) return true;
  if (/^(?:phong (?:tro )?khep kin|gan hon|gan nhat)$/.test(value)) return true;
  if (/^(?:bo (?:ngan sach|gioi han gia|truong|dia diem|khu vuc|ban kinh|khoang cach)|khong gioi han (?:(?:muc )?gia|truong|khu vuc|khoang cach))\b/.test(value)) return true;
  if (/^(?:trong (?:vong|ban kinh) |cach |toi da )?\d+(?: \d+)?\s*(?:km|met|cay)$/.test(value)) return true;
  if (/^(?:(?:minh|toi|em|bon minh) )?(?:o |o ghep |cho )?\d+ nguoi(?: thoi| nhe| a)?$/.test(value)) return true;
  if (/^(?:(?:minh|toi|em) )?(?:them|bo|can|loc|khong can|khong yeu cau|phai co|can co|bat buoc|uu tien|khong co|loai tru)\b/.test(value)
    && amenityPatterns.some(({ pattern }) => pattern.test(ascii))) return true;
  if (!findLandmark(ascii) || /(?:o dau|the nao|bao nhieu|phong nay|phong thu|co gan|hay khong|khong$)/.test(value)) return false;
  return /^(?:(?:cho )?(?:minh|toi|em) )?(?:gan|quanh|tai|o gan|khu|khu vuc|doi sang|chuyen sang|truong|dai hoc|dh|kcn|khu cong nghiep)\b/.test(value)
    || locationPatterns.some(({ pattern }) => value.search(pattern) === 0);
}
