import type { StructuredQuery } from '../../shared/ai.js';
import type { Room } from '../db.js';
import { formatPriceVND } from '../../src/utils/formatPrice.js';

export interface TrollDetectionResult {
  kind: 'free_or_zero' | 'negative_price' | 'too_cheap' | 'too_expensive' | 'absurd_area' | 'absurd_people' | 'absurd_distance' | 'fantasy';
  reply_text: string;
  suggested_actions: Array<{ id: string; label: string; text: string }>;
}

/**
 * Strip Vietnamese diacritics while keeping punctuation/numbers for flexible pattern matching.
 */
export function stripAccents(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/²/g, '2');
}

/**
 * Parse a Vietnamese money token into VND integer.
 * Properly handles:
 * - "3000k", "3.000k", "2.500k", "2,500k" => 3_000_000, 2_500_000
 * - "900k", "850 cành", "900 nghìn" => 900_000, 850_000
 * - "8 lít", "15 lít", "9 xị", "12 loét" => 800_000, 1_500_000, 900_000, 1_200_000
 * - "2tr", "2.5tr", "2,5 triệu", "2 củ", "2 chai", "2m" => 2_000_000, 2_500_000
 * - "1 tỷ", "2 tỉ" => 1_000_000_000, 2_000_000_000
 * - "500.000", "1.500.000", "2000000" => 500_000, 1_500_000, 2_000_000
 */
export function parseVietnamesePriceToken(numStr: string, unitStr?: string): number {
  const raw = (numStr || '').trim();
  const unit = stripAccents(unitStr || '').trim();

  const isThousandGrouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(raw);
  const numericValue = isThousandGrouped
    ? parseInt(raw.replace(/[.,]/g, ''), 10)
    : parseFloat(raw.replace(',', '.'));

  if (!Number.isFinite(numericValue)) return 0;

  if (unit === 'ty' || unit === 'ti') return Math.round(numericValue * 1_000_000_000);
  if (unit === 'trieu' || unit === 'tr' || unit === 'cu' || unit === 'chai' || unit === 'm') {
    return Math.round(numericValue * 1_000_000);
  }
  if (unit === 'lit' || unit === 'xi' || unit === 'loet') {
    return Math.round(numericValue * 100_000);
  }
  if (unit === 'k' || unit === 'nghin' || unit === 'ngan' || unit === 'canh') {
    return Math.round(numericValue * 1_000);
  }
  if (unit === 'd' || unit === 'dong' || unit === 'vnd') {
    return Math.round(numericValue);
  }

  // No explicit unit
  if (isThousandGrouped) return Math.round(numericValue);
  if (numericValue === 0) return 0;
  if (numericValue < 50) return Math.round(numericValue * 1_000_000);
  if (numericValue >= 100 && numericValue <= 9_999) return Math.round(numericValue * 1_000);
  return Math.round(numericValue);
}

const smallNumberWords = ['khong', 'mot', 'hai', 'ba', 'bon', 'nam', 'sau', 'bay', 'tam', 'chin'];
const vietnameseNumberPhrases = new Map<string, number>();

function addVietnameseNumberPhrase(phrase: string, value: number) {
  vietnameseNumberPhrases.set(phrase, value);
}

function numberWordForms(value: number): string[] {
  if (value < 10) return [smallNumberWords[value]];
  if (value < 20) return value === 10 ? ['muoi'] : [`muoi ${smallNumberWords[value - 10]}`];
  if (value < 100) {
    const tens = Math.floor(value / 10);
    const units = value % 10;
    const prefix = `${smallNumberWords[tens]} muoi`;
    if (!units) return [prefix];
    const word = units === 1 ? ['mot', 'mot'] : units === 4 ? ['tu', 'bon'] : units === 5 ? ['lam', 'nam'] : [smallNumberWords[units]];
    return [...new Set(word.map(unit => `${prefix} ${unit}`))];
  }
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  const prefix = `${smallNumberWords[hundreds]} tram`;
  if (!remainder) return [prefix];
  if (remainder < 10) return [`${prefix} linh ${smallNumberWords[remainder]}`, `${prefix} le ${smallNumberWords[remainder]}`];
  return numberWordForms(remainder).map(rest => `${prefix} ${rest}`);
}

for (let value = 0; value <= 999; value++) {
  for (const phrase of numberWordForms(value)) addVietnameseNumberPhrase(phrase, value);
}
const numberPhrasePattern = [...vietnameseNumberPhrases.keys()]
  .sort((a, b) => b.length - a.length)
  .map(phrase => phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const writtenAmountPart = `(?:\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?|${numberPhrasePattern})`;
const writtenMillionAmountPattern = new RegExp(`\\b(${writtenAmountPart})\\s+trieu(?:\\s+(ruoi|${writtenAmountPart})(?:\\s+(nghin|ngan))?)?\\b`, 'g');

function parseWrittenNumber(value: string): number {
  const words = value.trim();
  if (vietnameseNumberPhrases.has(words)) return vietnameseNumberPhrases.get(words)!;
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(words)) return Number(words.replace(/[.,]/g, ''));
  return Number(words.replace(',', '.'));
}

/** Converts money phrases such as "hai triệu rưỡi" and "một triệu 500 nghìn"
 * to explicit VND tokens so both the normal parser and its LLM-free fallback agree.
 */
export function normalizeVietnameseMoneyWords(text: string): string {
  const value = stripAccents(text);
  return value.replace(writtenMillionAmountPattern, (_match, baseText: string, suffixText?: string, suffixUnit?: string) => {
    let amount = parseWrittenNumber(baseText) * 1_000_000;
    if (suffixText === 'ruoi') amount += 500_000;
    else if (suffixText) {
      const suffixValue = parseWrittenNumber(suffixText);
      amount += suffixUnit ? suffixValue * 1_000 : suffixValue <= 9 ? suffixValue * 100_000 : suffixValue * 1_000;
    }
    return `${Math.round(amount)} dong`;
  });
}

/**
 * Normalize common Vietnamese chat abbreviations & unaccented price/filter phrasing
 * into canonical Vietnamese patterns so downstream parsers handle both formal and casual chat.
 */
export function normalizeVietnameseSlang(text: string): string {
  let s = text.toLowerCase().normalize('NFC').trim();

  // Map accented "cỡ" (approx.) before accent stripping so it never collides with "có" (have)
  s = s.replace(/\bcỡ(?=\s*\d)/gi, 'khoảng');

  // Common Vietnamese chat abbreviations
  s = s
    .replace(/\b(?:ko|k0|hk|hong|hông)\s+(?=quá|qua|cần|can|có|co|muốn|muon|chung|mất|mat|yêu cầu|yeu cau|giới hạn|gioi han)/gi, 'không ')
    .replace(/\bk\s+(?=quá|qua|cần|can|chung\s*chủ|chung\s*chu|yêu cầu|yeu cau)/gi, 'không ')
    .replace(/\bkcc\b/gi, 'không chung chủ')
    .replace(/\b(?:nvs|vs)\s*(?:riêng|rieng|khép kín|khep kin)\b/gi, 'vệ sinh riêng')
    .replace(/\bkk\b/gi, 'khép kín')
    .replace(/\bnl\b/gi, 'nóng lạnh')
    .replace(/\bwf\b|wi-?fi/gi, 'wifi')
    .replace(/\bmg\b/gi, 'máy giặt')
    .replace(/\btl\b/gi, 'tủ lạnh')
    .replace(/\bbc\b/gi, 'ban công')
    .replace(/\b(?:đh|dh)\b(?=\s*(?:[,;.+/]|$|và|va|nóng|nong|wifi|wf|khép|khep|tủ|tu|máy|may|chỗ|cho|để|de))/gi, 'điều hòa')
    .replace(/(?<=(?:có|co|cần|can|thêm|them|phòng|phong|bỏ|bo|ưu tiên|uu tien)\s+)(?:đh|dh)\b(?!\s*(?:y|cntt|sư phạm|su pham|kinh tế|kinh te|nông lâm|nong lam|kỹ thuật|ky thuat|khoa học|khoa hoc|thái nguyên|thai nguyen|sp|cn|kt|nl|kh))/gi, 'điều hòa');

  // Contextual "2m5" / "1m5" (million shorthand) -> "2tr5" / "1tr5"
  s = s.replace(/\b(\d{1,2})\s*m\s*(\d)(?!\d)/gi, '$1tr$2');
  // Contextual "2m" / "2.5m" after price/room cues (not distance cues like "cách 500m")
  s = s.replace(
    /(?<=(?:phòng|phong|giá|gia|dưới|duoi|trên|tren|tầm|tam|khoảng|khoang|tối đa|toi da|không quá|khong qua|ngân sách|ngan sach|tài chính|tai chinh|budget|thuê|thue|tìm|tim|từ|tu)\s+)(\d{1,2}(?:[.,]\d+)?)\s*m(?![a-zà-ỹ0-9²])/gi,
    '$1tr'
  );
  // "2c5" / "2 củ 5" -> "2tr5"
  s = s.replace(/\b(\d{1,2})\s*(?:củ|cu|chai)\s*(\d)(?!\d)/gi, '$1tr$2');
  s = s.replace(/\b(\d{1,2})c(\d)(?!\d)/gi, '$1tr$2');

  return s;
}

/**
 * Quick check whether a message looks like a housing-domain troll / extreme query
 * so chatScope & detectIntent route it into our housing handler instead of 'unclear'.
 */
export function isHousingTrollInput(text: string): boolean {
  const ascii = stripAccents(text);
  const mentionsHousing = /\b(?:phong|tro|nha tro|thue|o ghep|ktx|chung cu|can ho|chu tro)\b/.test(ascii);
  if (!mentionsHousing) return false;

  if (/\b(?:0\s*(?:d|dong|k|tr|trieu|cu|chai|nghin|ngan|vnd)|mien phi|free|o chua|khong mat tien|ko mat tien)\b/.test(ascii)) return true;
  if (/(?:^|\s)-\s*\d+\s*(?:k|tr|trieu|cu|d|dong|nghin|ngan)\b|\bgia am\b/.test(ascii)) return true;
  if (/\b\d+(?:[.,]\d+)?\s*(?:ty|ti)\b/.test(ascii)) return true;
  if (/\b(?:sao hoa|mat trang|vu tru|thien duong|am phu|lau dai|biet thu trieu do|du thuyen|penthouse)\b/.test(ascii)) return true;
  if (/\b(?:0|1|2)\s*(?:m2|met vuong)\b|\b\d{4,}\s*(?:m2|met vuong)\b|\bhecta\b/.test(ascii)) return true;
  if (/\b(?:0|[5-9]\d|\d{3,})\s*(?:nguoi|ban)\b/.test(ascii)) return true;
  if (/\b(?:[5-9]\d|\d{3,})\s*(?:km|cay)\b/.test(ascii)) return true;
  return false;
}

function formatMoneyShort(price: number): string {
  if (price >= 1_000_000_000) {
    const billions = price / 1_000_000_000;
    const text = Number.isInteger(billions)
      ? billions.toString()
      : billions.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
    return `${text} tỷ/tháng`;
  }
  return formatPriceVND(price);
}

/**
 * Inspect both raw user text and parsed query against real DB bounds to catch troll
 * or unrealistic requests (0 đồng, miễn phí, giá âm, 100 triệu, 1 tỷ, 1000m², 100 người, sao Hỏa...).
 */
export function detectTrollQuery(
  rawText: string,
  query: StructuredQuery,
  availableRooms: Room[]
): TrollDetectionResult | undefined {
  const ascii = stripAccents(rawText);
  const prices = availableRooms.map(r => r.price).filter(p => p > 0);
  const minDbPrice = prices.length ? Math.min(...prices) : 900_000;
  const maxDbPrice = prices.length ? Math.max(...prices) : 4_500_000;
  const areas = availableRooms.map(r => r.area).filter(a => a > 0);
  const minDbArea = areas.length ? Math.min(...areas) : 14;
  const maxDbArea = areas.length ? Math.max(...areas) : 45;
  const maxDbPeople = availableRooms.length ? Math.max(...availableRooms.map(r => r.max_people || 1)) : 4;

  const priceRangeText = `từ **${formatPriceVND(minDbPrice)}** đến **${formatPriceVND(maxDbPrice)}**`;

  // 1. Fantasy locations / luxury castles
  if (/\b(?:sao hoa|mat trang|vu tru|thien duong|am phu|lau dai|biet thu trieu do|du thuyen|penthouse)\b/.test(ascii)) {
    return {
      kind: 'fantasy',
      reply_text: `Mình chỉ có phòng trọ thực tế tại **Tỉnh Thái Nguyên** thôi bạn ơi (giá hiện có ${priceRangeText}) 😄 Bạn muốn tìm phòng quanh trường đại học hay khu công nghiệp nào ở Thái Nguyên?`,
      suggested_actions: [
        { id: 'troll-ictu', label: 'Phòng gần ICTU', text: 'Tìm phòng gần ICTU dưới 2,5 triệu' },
        { id: 'troll-cheap', label: 'Phòng giá rẻ nhất', text: 'Tìm phòng giá rẻ nhất tại Thái Nguyên' },
        { id: 'troll-nice', label: 'Phòng đầy đủ tiện nghi', text: 'Tìm phòng có điều hòa, nóng lạnh, máy giặt tại Thái Nguyên' },
      ],
    };
  }

  // 2. Negative price
  if (/(?:^|\s)-\s*\d+(?:[.,]\d+)?\s*(?:k|tr|trieu|cu|chai|lit|xi|d|dong|nghin|ngan|vnd)\b|\bgia am\b|\bam \d+/.test(ascii)) {
    return {
      kind: 'negative_price',
      reply_text: `Giá thuê âm thì chủ trọ chắc không trả thêm tiền cho mình ở đâu 😅 Hiện các phòng còn trống tại Thái Nguyên có giá ${priceRangeText}. Bạn muốn tìm trong tầm giá nào?`,
      suggested_actions: [
        { id: 'troll-u15', label: 'Dưới 1,5 triệu', text: 'Tìm phòng dưới 1,5 triệu tại Thái Nguyên' },
        { id: 'troll-u20', label: 'Dưới 2 triệu', text: 'Tìm phòng dưới 2 triệu tại Thái Nguyên' },
        { id: 'troll-cheap', label: 'Phòng rẻ nhất', text: 'Tìm phòng giá rẻ nhất tại Thái Nguyên' },
      ],
    };
  }

  // 3. Zero VND / Free / "ở chùa"
  const mentionsFree = /\b(?:0\s*(?:d|dong|k|tr|trieu|cu|chai|lit|xi|nghin|ngan|vnd)|mien phi|free|o chua|khong mat tien|ko mat tien)\b/.test(ascii)
    || /\b(?:gia|phong|thue|tim)\s+0\b(?!\s*(?:km|m|m2|nguoi))/.test(ascii);
  if (mentionsFree || query.max_price === 0 || query.monthly_budget === 0) {
    return {
      kind: 'free_or_zero',
      reply_text: `Phòng trọ **0 đồng / miễn phí** thì hiện tại hệ thống không có rồi bạn ơi 😅 Giá thuê thực tế các phòng còn trống tại Thái Nguyên đang ${priceRangeText}. Bạn có muốn xem các phòng tiết kiệm nhất không?`,
      suggested_actions: [
        { id: 'troll-cheap', label: 'Xem phòng rẻ nhất', text: 'Tìm phòng giá rẻ nhất tại Thái Nguyên' },
        { id: 'troll-u15', label: 'Phòng dưới 1,5 triệu', text: 'Tìm phòng dưới 1,5 triệu tại Thái Nguyên' },
        { id: 'troll-ktx', label: 'Ký túc xá / ở ghép', text: 'Tìm ký túc xá giá rẻ tại Thái Nguyên' },
      ],
    };
  }

  // 4. Absurdly tiny price (< 50,000đ, e.g., "1 đồng", "5k", "10k", "1000 đồng")
  const explicitTinyPrice = (query.max_price !== undefined && query.max_price > 0 && query.max_price < 50_000)
    || (query.monthly_budget !== undefined && query.monthly_budget > 0 && query.monthly_budget < 50_000);
  if (explicitTinyPrice) {
    const val = query.max_price ?? query.monthly_budget ?? 0;
    return {
      kind: 'too_cheap',
      reply_text: `Mức **${val.toLocaleString('vi-VN')} đ** chưa đủ thuê phòng trọ thực tế tại Thái Nguyên đâu bạn ơi (chưa bằng một bữa cơm sinh viên nữa 😄). Hiện các phòng còn trống trên hệ thống có giá ${priceRangeText}. Bạn muốn điều chỉnh ngân sách lên mức nào?`,
      suggested_actions: [
        { id: 'troll-cheap', label: 'Xem phòng rẻ nhất', text: 'Tìm phòng giá rẻ nhất tại Thái Nguyên' },
        { id: 'troll-u15', label: 'Dưới 1,5 triệu', text: 'Tìm phòng dưới 1,5 triệu tại Thái Nguyên' },
        { id: 'troll-u20', label: 'Dưới 2 triệu', text: 'Tìm phòng dưới 2 triệu tại Thái Nguyên' },
      ],
    };
  }

  // 5. Absurdly high price (>= 25,000,000đ/tháng: 50tr, 100tr, 1 tỷ...)
  const HIGH_PRICE_THRESHOLD = 25_000_000;
  const highAmount = [query.min_price, query.max_price, query.monthly_budget]
    .filter((v): v is number => typeof v === 'number' && v >= HIGH_PRICE_THRESHOLD)
    .sort((a, b) => b - a)[0];

  if (highAmount !== undefined) {
    const isUpperBoundOnly = query.min_price === undefined && (query.max_price === highAmount || query.monthly_budget === highAmount)
      && /\b(?:duoi|khong qua|toi da|nho hon|<=?|quay dau|do lai|tro xuong)\b/.test(ascii);
    const intro = isUpperBoundOnly
      ? `Mức trần **${formatMoneyShort(highAmount)}** cao vượt xa phân khúc phòng trọ tại Thái Nguyên luôn đó bạn 😄`
      : `Ngân sách **${formatMoneyShort(highAmount)}** thuộc phân khúc cao cấp vượt xa mặt bằng phòng trọ rồi bạn ơi 😄`;
    return {
      kind: 'too_expensive',
      reply_text: `${intro} Hệ thống hiện tập trung phòng trọ, chung cư mini và nhà cho thuê tại Thái Nguyên với mức giá thực tế ${priceRangeText}. Bạn có muốn xem các phòng tiện nghi cao cấp nhất hiện có hoặc đặt lại ngân sách phù hợp hơn không?`,
      suggested_actions: [
        { id: 'troll-top', label: 'Phòng tiện nghi nhất', text: 'Tìm phòng đầy đủ tiện nghi điều hòa nóng lạnh máy giặt tại Thái Nguyên' },
        { id: 'troll-ccmn', label: 'Chung cư mini', text: 'Tìm chung cư mini tại Thái Nguyên' },
        { id: 'troll-u40', label: 'Phòng dưới 4 triệu', text: 'Tìm phòng dưới 4 triệu tại Thái Nguyên' },
      ],
    };
  }

  // 6. Absurd area (0m2, < 5m2, > 500m2, hecta)
  const zeroOrTinyArea = /\b(?:0|1|2|3|4)\s*(?:m2|m²|met vuong)\b/.test(ascii)
    || (query.max_area !== undefined && query.max_area < 5);
  const giantArea = /\bhecta\b/.test(ascii)
    || (query.min_area !== undefined && query.min_area > 500)
    || (query.max_area !== undefined && query.max_area > 500);
  if (zeroOrTinyArea || giantArea) {
    return {
      kind: 'absurd_area',
      reply_text: `Diện tích bạn nhập chưa phù hợp với thực tế phòng trọ tại Thái Nguyên. Hiện các phòng còn trống trên hệ thống rộng từ **${minDbArea} m²** đến **${maxDbArea} m²**. Bạn muốn tìm phòng khoảng bao nhiêu m²?`,
      suggested_actions: [
        { id: 'troll-area-20', label: 'Phòng trên 20m²', text: 'Tìm phòng rộng trên 20m2 tại Thái Nguyên' },
        { id: 'troll-area-25', label: 'Phòng trên 25m²', text: 'Tìm phòng rộng trên 25m2 tại Thái Nguyên' },
      ],
    };
  }

  // 7. Absurd occupancy (0 người or > 15 người)
  const zeroPeople = /\b0\s*(?:nguoi|ban)\b/.test(ascii);
  const crowdMatch = ascii.match(/\b(\d{2,})\s*(?:nguoi|ban)\b/);
  const crowdNum = query.people ?? (crowdMatch ? Number(crowdMatch[1]) : undefined);
  if (zeroPeople || (crowdNum !== undefined && crowdNum > 15)) {
    return {
      kind: 'absurd_people',
      reply_text: zeroPeople
        ? 'Phòng cho 0 người ở thì khó chọn quá 😅 Bạn dự định ở 1, 2 hay mấy người để mình tìm phòng phù hợp?'
        : `Số người ở (${crowdNum} người) vượt quá sức chứa của phòng trọ sinh viên/gia đình nhỏ rồi bạn ơi. Hiện các phòng trên hệ thống hỗ trợ tối đa **${maxDbPeople} người/phòng**. Bạn cần tìm phòng cho mấy người?`,
      suggested_actions: [
        { id: 'troll-p1', label: 'Ở 1 người', text: 'Tìm phòng cho 1 người tại Thái Nguyên' },
        { id: 'troll-p2', label: 'Ở 2 người', text: 'Tìm phòng cho 2 người tại Thái Nguyên' },
        { id: 'troll-p4', label: 'Ở 3–4 người', text: 'Tìm phòng cho 4 người tại Thái Nguyên' },
      ],
    };
  }

  // 8. Absurd distance (> 50 km)
  if (query.max_distance_km !== undefined && query.max_distance_km > 50) {
    return {
      kind: 'absurd_distance',
      reply_text: `Bán kính **${query.max_distance_km} km** rộng hơn cả phạm vi tìm trọ quanh TP. Thái Nguyên rồi bạn ơi. Thông thường sinh viên hay tìm trong bán kính **500m – 5km** quanh trường hoặc nơi làm việc. Bạn muốn đặt lại bán kính bao nhiêu km?`,
      suggested_actions: [
        { id: 'troll-d1', label: 'Trong 1 km', text: 'Tìm phòng trong bán kính 1km gần ICTU' },
        { id: 'troll-d3', label: 'Trong 3 km', text: 'Tìm phòng trong bán kính 3km gần ICTU' },
      ],
    };
  }

  return undefined;
}
