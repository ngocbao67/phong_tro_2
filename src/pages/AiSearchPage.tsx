import { useTextToSpeech, useSpeechInput } from '../hooks/useSpeech';
import { useAuth } from '../context/AuthContext';
import type { AiChatMessage, ClearAiFilter } from '../../shared/ai';
import { landmarkLabel } from '../../shared/landmarks';
import React, { useState, useRef, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Send,
  Code,
  MapPin,
  RotateCcw,
  Check,
  X,
  SlidersHorizontal,
  Compass,
  Volume2,
  Mic,
  AlertCircle,
  Lightbulb,
  LoaderCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { Room, StructuredQuery, LocationItem } from '../types';
import { RoomCard } from '../components/rooms/RoomCard';
import { LeafletMap } from '../components/rooms/LeafletMap';
import { AiMarkdownRenderer } from '../components/ai/AiMarkdownRenderer';
import { useToast } from '../context/ToastContext';
import { formatPriceVND } from '../utils/formatPrice';

export const AiSearchPage: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) return null;
  const identity = user ? `user:${user.id}` : 'guest';
  return <AiSearchContent key={identity} storageKey={`ai-search:p2:${identity}`} />;
};
type PendingSearch = { id: string; text: string; sessionId: string; filter?: ClearAiFilter };
type SavedSearch = { sessionId?: string; draft?: string; pending?: PendingSearch };
function readSavedSearch(key: string): SavedSearch {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') || {}; } catch { return {}; }
}
const AMENITY_LABELS: Record<string, string> = {
  wifi: 'Wifi',
  air_conditioner: 'Điều hòa',
  water_heater: 'Nóng lạnh',
  parking: 'Chỗ để xe',
  private_bathroom: 'Khép kín',
  washing_machine: 'Máy giặt',
  refrigerator: 'Tủ lạnh',
  kitchen: 'Khu bếp',
  balcony: 'Ban công',
  elevator: 'Thang máy',
  pet_allowed: 'Nuôi thú cưng',
  free_hours: 'Giờ giấc tự do',
};

const ROOM_TYPE_LABELS: Record<string, string> = {
  tro_khep_kin: 'Phòng trọ khép kín',
  chung_cu_mini: 'Chung cư mini',
  ktx: 'Ký túc xá',
  nha_nguyen_can: 'Nhà nguyên căn',
  homestay: 'Homestay sinh viên',
};

const formatAmenityLabel = (code: string) =>
  AMENITY_LABELS[code.toLowerCase()] || code.replace(/_/g, ' ');

const formatRoomTypeLabel = (code?: string) =>
  code ? ROOM_TYPE_LABELS[code] || code.replace(/_/g, ' ') : '';

const AiSearchContent: React.FC<{ storageKey: string }> = ({ storageKey }) => {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const initialQuery = searchParams.get('q') || '';
  const showDebugTab = searchParams.get('debug') === '1';

  const saved = useRef(readSavedSearch(storageKey));
  const [input, setInput] = useState(saved.current.draft ?? initialQuery);
  const [sessionId, setSessionId] = useState<string | undefined>(saved.current.sessionId);
  const busy = useRef(false), mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(!!saved.current.sessionId);
  const [pending, setPending] = useState(saved.current.pending);
  const persist = (patch: Partial<SavedSearch>) => {
    saved.current = { ...saved.current, ...patch };
    try { sessionStorage.setItem(storageKey, JSON.stringify(saved.current)); } catch { /* Storage unavailable. */ }
  };
  useEffect(() => { persist({ draft: input }); }, [input]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loading, setLoading] = useState(false);

  const [reasoningStep, setReasoningStep] = useState<string>('');
  const [structuredQuery, setStructuredQuery] = useState<StructuredQuery | null>(null);
  const [replyText, setReplyText] = useState<string>('');
  const [matchedRooms, setMatchedRooms] = useState<Room[]>([]);
  const [suggestRooms, setSuggestRooms] = useState<Room[]>([]);
  const [locationInfo, setLocationInfo] = useState<LocationItem | null>(null);
  const [activeTab, setActiveTab] = useState<'rooms' | 'map' | 'json'>('rooms');
  const [conversationHistory, setConversationHistory] = useState<AiChatMessage<Room>[]>([]);
  const tts = useTextToSpeech();
  const speech = useSpeechInput(text => { if (mounted.current) { setInput(text); void handleExecuteAiSearch(text); } });
  const { isSpeaking } = tts;
  const { isListening } = speech;
  const speakText = (text: string) => {
    if (!tts.supported) { showToast('Trình duyệt chưa hỗ trợ giọng nói', 'info'); return; }
    if (isSpeaking) tts.stop(); else tts.speak(text);
  };
  const startVoiceInput = () => {
    if (!speech.supported) { showToast('Trình duyệt chưa hỗ trợ nhận diện giọng nói', 'info'); return; }
    if (isListening) speech.stop(); else speech.start();
  };
  const applySearch = (message: AiChatMessage<Room>) => {
    if (message.intent !== 'ROOM_SEARCH') return;
    setStructuredQuery(message.structured_query || null);
    setTotalMatched(message.total_matched || 0);
    setMatchedRooms(message.rooms || []); setSuggestRooms(message.suggest_rooms || []);
    setLocationInfo(message.location_info || null);
  };
  const restore = async () => {
    if (busy.current) return;
    busy.current = true; setRestoring(true); setRestoreError('');
    const abort = new AbortController(); controller.current = abort;
    try {
      if (saved.current.sessionId) {
        const history = await api.getAiChat(saved.current.sessionId, abort.signal);
        if (!mounted.current || abort.signal.aborted) return;
        if (saved.current.pending && history.messages.some(message => message.sender === 'bot' && message.client_request_id === saved.current.pending?.id)) {
          persist({ pending: undefined }); setPending(undefined);
        }
        setConversationHistory(history.messages);
        const latest = [...history.messages].reverse().find(message => message.sender === 'bot' && message.intent === 'ROOM_SEARCH');
        if (latest) applySearch(latest);
      }
    } catch (error: any) {
      if (!abort.signal.aborted && mounted.current) {
        if (error.status === 404 && saved.current.pending) setConversationHistory([]);
        else setRestoreError(error.message || 'Chưa thể tải hội thoại');
      }
    } finally { busy.current = false; if (mounted.current) setRestoring(false); }
  };
  useEffect(() => {
    mounted.current = true; void restore();
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);

  const sampleQueries = [
    'Gần ICTU dưới 2,5 triệu, có điều hòa và wifi',
    'Gần ĐH Y Dược dưới 3 triệu, khép kín',
    'Phòng giá rẻ dưới 1,5 triệu gần TNUT',
    'Gần Samsung Phổ Yên có chỗ để xe',
    'Tư vấn khu trọ đường Z115 Quyết Thắng',
  ];

  const handleExecuteAiSearch = async (textToRun?: string, clearFilter?: ClearAiFilter) => {
    const text = textToRun || input;
    if (!text.trim() || busy.current || restoring || restoreError) return;
    if (saved.current.pending && textToRun !== saved.current.pending.text) {
      showToast('Hãy gửi lại lượt chưa hoàn tất hoặc làm mới hội thoại.', 'info'); return;
    }
    const turn = saved.current.pending || { id: crypto.randomUUID(), text: text.trim(), sessionId: sessionId || crypto.randomUUID(), filter: clearFilter };
    busy.current = true;
    persist({ sessionId: turn.sessionId, pending: turn, draft: '' }); setPending(turn); setSessionId(turn.sessionId); setInput('');
    setLoading(true); setReplyText(''); setReasoningStep('Đang xử lý yêu cầu');
    const abort = new AbortController(); controller.current = abort;
    try {
      const res = await api.sendAiChat(turn.text, turn.sessionId, turn.filter, undefined, undefined, turn.id, abort.signal, {
        onDelta: chunk => { if (mounted.current && !abort.signal.aborted) { setReplyText(previous => previous + chunk); setReasoningStep('Đang trả lời'); } },
        onReset: () => { if (mounted.current && !abort.signal.aborted) { setReplyText(''); setReasoningStep('Đang xử lý yêu cầu'); } },
      });
      if (!mounted.current || abort.signal.aborted) return;
      const bot: AiChatMessage<Room> = { id: res.bot_message_id, sender: 'bot', text: res.reply_text, created_at: new Date().toISOString(), client_request_id: turn.id, intent: res.intent, structured_query: res.structured_query, rooms: res.rooms, suggest_rooms: res.suggest_rooms, total_matched: res.total_matched, location_info: res.location_info };
      const user: AiChatMessage<Room> = { id: res.user_message_id, sender: 'user', text: turn.text, created_at: bot.created_at, client_request_id: turn.id };
      setConversationHistory(previous => [...previous.filter(message => message.client_request_id !== turn.id), user, bot]);
      applySearch(bot);
      persist({ pending: undefined, sessionId: res.session_id }); setPending(undefined); setReplyText('');
      if (res.intent === 'ROOM_SEARCH') showToast(res.total_matched ? `Tìm thấy ${res.total_matched} phòng đáp ứng điều kiện` : 'Chưa tìm thấy phòng phù hợp, thử mở rộng điều kiện tìm kiếm', res.total_matched ? 'success' : 'info');
    } catch (error: any) {
      if (mounted.current && !abort.signal.aborted) { setReplyText(''); showToast(error.message || 'Phản hồi bị gián đoạn. Hãy gửi lại.', 'error'); }
    } finally {
      busy.current = false;
      if (mounted.current) { setLoading(false); setReasoningStep(''); }
    }
  };
  const handleReset = async () => {
    if (busy.current) return;
    busy.current = true; setLoading(true); tts.stop(); speech.stop();
    const abort = new AbortController(); controller.current = abort;
    try {
      if (sessionId) await api.clearAiChat(sessionId, abort.signal);
      if (!mounted.current) return;
      persist({ sessionId: undefined, pending: undefined, draft: '' }); setPending(undefined);
      setSessionId(undefined); setTotalMatched(0); setStructuredQuery(null); setReplyText('');
      setMatchedRooms([]); setSuggestRooms([]); setLocationInfo(null); setConversationHistory([]); setInput(''); setRestoreError('');
    } catch (error: any) { if (mounted.current) showToast(error.message || 'Chưa thể làm mới phiên', 'error'); }
    finally { busy.current = false; if (mounted.current) setLoading(false); }
  };

  // Remove a filter chip directly from structuredQuery
  const handleRemoveChip = (type: string, val?: string) => {
    if (!structuredQuery) return;
    let nextMsg = `Bỏ tiêu chí ${type}`;
    if (type === 'near_location') {
      nextMsg = 'Tìm phòng tại Thái Nguyên không giới hạn trường học';
    } else if (type === 'max_price') {
      nextMsg = 'Không giới hạn mức giá tối đa';
    } else if (type === 'max_distance_km') {
      nextMsg = 'Mở rộng bán kính không giới hạn khoảng cách';
    } else if (type === 'amenity' && val) {
      nextMsg = `Bỏ tiêu chí ${val}`;
    }
    handleExecuteAiSearch(nextMsg, { field: type as ClearAiFilter['field'], value: val });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Compact Header */}
      <div className="max-w-3xl mx-auto text-center space-y-1.5">
        <h1 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
          Mô tả nhu cầu tìm phòng tại Thái Nguyên
        </h1>
        <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
          Nhập mức giá, khu vực gần trường hoặc tiện ích bạn cần — hệ thống sẽ tự lọc và gợi ý các phòng phù hợp.
        </p>
      </div>

      {restoring && (
        <div role="status" className="max-w-3xl mx-auto flex items-center justify-center gap-2 text-xs text-stone-500 py-2">
          <LoaderCircle className="w-4 h-4 animate-spin text-emerald-700" />
          <span>Đang tải hội thoại...</span>
        </div>
      )}

      {restoreError && (
        <div role="alert" className="max-w-3xl mx-auto p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-center justify-between gap-3">
          <span>{restoreError}</span>
          <button
            type="button"
            onClick={() => void restore()}
            className="px-3 py-1.5 bg-white hover:bg-rose-100 border border-rose-200 rounded-lg font-semibold text-xs shrink-0 cursor-pointer"
          >
            Tải lại hội thoại
          </button>
        </div>
      )}

      {(conversationHistory.length > 0 || pending) && (
        <div className="max-w-4xl mx-auto space-y-3" aria-live="polite">
          {conversationHistory.map(message => (
            <div
              key={message.id}
              className={`p-4 rounded-xl text-sm ${
                message.sender === 'user'
                  ? 'bg-emerald-50/80 border border-emerald-200/70 ml-6 sm:ml-16'
                  : 'bg-white border border-stone-200/90 mr-4 sm:mr-12'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <p className="text-xs font-semibold text-stone-500">
                  {message.sender === 'user' ? 'Bạn' : 'Trợ lý'}
                </p>
                {message.sender === 'bot' && (
                  <button
                    type="button"
                    onClick={() => speakText(message.text)}
                    aria-label="Đọc câu trả lời"
                    className="p-1 text-stone-400 hover:text-emerald-700 rounded-md hover:bg-stone-100 transition cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <AiMarkdownRenderer content={message.text} />
            </div>
          ))}
          {pending && (
            <div className="p-4 bg-emerald-50/80 border border-emerald-200/80 rounded-xl ml-6 sm:ml-16 space-y-2">
              <p className="text-sm text-stone-800">{pending.text}</p>
              {!loading && !restoring && (
                <button
                  type="button"
                  onClick={() => void handleExecuteAiSearch(pending.text)}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
                >
                  Gửi lại lượt chưa hoàn tất
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* INPUT CARD */}
      <div className="max-w-4xl mx-auto bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-xs space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleExecuteAiSearch();
          }}
          className="space-y-4"
        >
          <div className="relative">
            <textarea
              rows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening
                  ? 'Đang lắng nghe giọng nói... Hãy nói yêu cầu của bạn'
                  : "VD: Tìm phòng gần ICTU dưới 2,5 triệu, cách trường dưới 2km, có điều hòa và chỗ để xe..."
              }
              className="w-full p-4 pr-44 bg-stone-50/70 border border-stone-200 rounded-xl text-sm sm:text-base text-stone-900 placeholder-stone-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 focus:bg-white transition"
            />
            <div className="absolute bottom-3.5 right-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={startVoiceInput}
                className={`p-2.5 rounded-lg border transition flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                  isListening
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white hover:bg-stone-50 text-stone-700 border-stone-300'
                }`}
                title="Nói bằng giọng nói tiếng Việt"
              >
                <Mic className={`w-4 h-4 ${isListening ? 'text-white' : 'text-stone-600'}`} />
                <span className="hidden sm:inline">Giọng nói</span>
              </button>
              <button
                type="submit"
                disabled={loading || restoring || !!restoreError || !!pending || !input.trim()}
                className="px-4 sm:px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-semibold rounded-lg text-xs sm:text-sm transition flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? (
                  <>
                    <LoaderCircle className="w-4 h-4 animate-spin" />
                    <span>Đang tìm...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Tìm phòng bằng AI</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Quick preset chips */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-stone-600 font-semibold">
              <span>Ví dụ tìm nhanh:</span>
              <button
                type="button"
                onClick={handleReset}
                className="text-xs text-stone-500 hover:text-stone-800 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Làm mới
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sampleQueries.map((query, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => {
                    setInput(query);
                    handleExecuteAiSearch(query);
                  }}
                  className="text-xs px-3 py-1.5 rounded-full border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700 transition text-left font-medium cursor-pointer"
                >
                  {query}
                </button>
              ))}
            </div>
          </div>
        </form>

        {/* LOADING STEP */}
        {loading && (
          <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200 flex items-center gap-2.5 text-stone-700 text-xs sm:text-sm">
            <LoaderCircle className="w-4 h-4 text-emerald-700 animate-spin shrink-0" />
            <p className="font-medium">{reasoningStep}</p>
          </div>
        )}

        {replyText && (
          <div role="status" className="p-4 rounded-xl bg-white border border-stone-200 text-sm">
            <AiMarkdownRenderer content={replyText} />
          </div>
        )}

        {/* ACTIVE EXTRACTED FILTERS CHIPS */}
        {structuredQuery && (
          <div className="pt-3 border-t border-stone-100 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
              <span className="flex items-center gap-1.5 text-emerald-800">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Tiêu chí đang áp dụng (Bấm × để bỏ bớt):
              </span>
              <span className="text-[11px] text-stone-400">
                Khu vực: {structuredQuery.province}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {structuredQuery.near_location && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-900 text-xs font-semibold border border-emerald-200">
                  <MapPin className="w-3 h-3 text-emerald-700" />
                  Gần {landmarkLabel(structuredQuery.near_location)}
                  <button
                    type="button"
                    onClick={() => handleRemoveChip('near_location')}
                    className="hover:text-rose-600 transition ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}

              {structuredQuery.max_price && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-900 text-xs font-semibold border border-emerald-200 tabular-nums">
                  Giá: {structuredQuery._price_strict_lt ? '<' : '≤'} {formatPriceVND(structuredQuery.max_price)}
                  <button
                    type="button"
                    onClick={() => handleRemoveChip('max_price')}
                    className="hover:text-rose-600 transition ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}

              {structuredQuery.max_distance_km && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-stone-100 text-stone-800 text-xs font-semibold border border-stone-200 tabular-nums">
                  Khoảng cách: ≤ {structuredQuery.max_distance_km} km
                  <button
                    type="button"
                    onClick={() => handleRemoveChip('max_distance_km')}
                    className="hover:text-rose-600 transition ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}

              {structuredQuery.amenities.map((amenity) => (
                <span
                  key={amenity}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-stone-100 text-stone-800 text-xs font-medium border border-stone-200"
                >
                  <Check className="w-3 h-3 text-emerald-700" />
                  {formatAmenityLabel(amenity)}
                  <button
                    type="button"
                    onClick={() => handleRemoveChip('amenity', amenity)}
                    className="hover:text-rose-600 transition ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {([
                { field: 'people', value: structuredQuery.people, label: `${structuredQuery.people} người` },
                { field: 'gender', value: structuredQuery.gender, label: structuredQuery.gender === 'male' ? 'Cho nam' : 'Cho nữ' },
                { field: 'electricity_kwh', value: structuredQuery.electricity_kwh, label: `${structuredQuery.electricity_kwh} kWh/phòng/tháng` },
                { field: 'min_price', value: structuredQuery.min_price, label: `Giá tối thiểu ${structuredQuery._price_strict_gt || structuredQuery._min_price_strict_gt ? '>' : '≥'} ${formatPriceVND(structuredQuery.min_price)}` },
                { field: 'min_area', value: structuredQuery.min_area, label: `Diện tích ≥ ${structuredQuery.min_area} m²` },
                { field: 'max_area', value: structuredQuery.max_area, label: `Diện tích ≤ ${structuredQuery.max_area} m²` },
                { field: 'room_type', value: structuredQuery.room_type, label: formatRoomTypeLabel(structuredQuery.room_type) },
                { field: 'budget', value: structuredQuery.monthly_budget, label: `Tổng ${structuredQuery.budget_strict ? '<' : '≤'} ${formatPriceVND(structuredQuery.monthly_budget)}${structuredQuery.budget_scope === 'per_person' ? '/người' : '/phòng'}` },
              ] as const).filter(chip => chip.value !== undefined).map(chip => (
                <span key={chip.field} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-stone-100 text-stone-800 border border-stone-200 text-xs font-medium">
                  {chip.label}
                  <button type="button" disabled={loading} onClick={() => handleRemoveChip(chip.field)} aria-label={`Bỏ ${chip.label}`} className="hover:text-rose-600 ml-0.5 cursor-pointer"><X className="w-3 h-3" /></button>
                </span>
              ))}
              {(['excluded_amenities', 'preferred_amenities'] as const).flatMap(field => (structuredQuery[field] || []).map(code => (
                <span key={`${field}-${code}`} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-stone-100 text-stone-800 border border-stone-200 text-xs font-medium">
                  {field === 'excluded_amenities' ? 'Không cần' : 'Ưu tiên'} {formatAmenityLabel(code)}
                  <button type="button" disabled={loading} onClick={() => handleRemoveChip(field === 'excluded_amenities' ? 'excluded_amenity' : 'preferred_amenity', code)} aria-label={`Bỏ ${code}`} className="hover:text-rose-600 ml-0.5 cursor-pointer"><X className="w-3 h-3" /></button>
                </span>
              )))}
            </div>
          </div>
        )}
      </div>

      {/* VIEW TABS & RESULTS CONTAINER */}
      {structuredQuery && (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('rooms')}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 cursor-pointer ${
                activeTab === 'rooms'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white hover:bg-stone-100 text-stone-700 border border-stone-200'
              }`}
            >
              <span>
                Danh sách phòng ({matchedRooms.length > 0 ? `${matchedRooms.length}/${totalMatched}` : (suggestRooms.length > 0 ? `${suggestRooms.length} gợi ý` : 0)})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('map')}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 cursor-pointer ${
                activeTab === 'map'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white hover:bg-stone-100 text-stone-700 border border-stone-200'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>Xem trên bản đồ</span>
            </button>
            {showDebugTab && (
              <button
                type="button"
                onClick={() => setActiveTab('json')}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 cursor-pointer ${
                  activeTab === 'json'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white hover:bg-stone-100 text-stone-700 border border-stone-200'
                }`}
              >
                <Code className="w-4 h-4" />
                <span>Chi tiết kỹ thuật</span>
              </button>
            )}
          </div>

          {locationInfo && (
            <div className="hidden md:flex items-center gap-1.5 text-xs text-stone-600 bg-white px-3 py-1.5 rounded-lg border border-stone-200 font-medium">
              <MapPin className="w-3.5 h-3.5 text-emerald-700" />
              <span>Điểm mốc: {locationInfo.name}</span>
            </div>
          )}
        </div>

        {/* TAB 1: ROOMS GRID */}
        {activeTab === 'rooms' && (
          <div className="space-y-6">
            {matchedRooms.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {matchedRooms.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    targetLocationName={landmarkLabel(locationInfo?.short_name)}
                  />
                ))}
              </div>
            ) : suggestRooms.length > 0 ? (
              <div className="space-y-6">
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/90 border border-amber-200/90 text-amber-900 shadow-2xs space-y-1">
                  <div className="flex items-center gap-2 font-bold text-sm text-amber-800">
                    <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Chưa có phòng đáp ứng đồng thời các tiêu chí</span>
                  </div>
                  <p className="text-xs text-amber-700 leading-relaxed">
                    Mỗi phương án bên dưới ghi rõ điều kiện cần điều chỉnh để bạn cân nhắc.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {suggestRooms.map((room) => (
                    <RoomCard
                      key={room.id}
                      room={room}
                      targetLocationName={landmarkLabel(locationInfo?.short_name)}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-white p-10 text-center rounded-2xl border border-stone-200 space-y-4">
                <AlertCircle className="w-10 h-10 text-stone-400 mx-auto" />
                <h3 className="text-base sm:text-lg font-bold text-stone-800">
                  Chưa tìm thấy phòng khớp tất cả tiêu chí này
                </h3>
                <p className="text-sm text-stone-500 max-w-md mx-auto">
                  Bạn có thể thử nới rộng khoảng cách hoặc điều chỉnh mức giá để xem thêm các lựa chọn gần đó.
                </p>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-lg transition cursor-pointer"
                >
                  Đặt lại tìm kiếm
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: INTERACTIVE LEAFLET MAP */}
        {activeTab === 'map' && (
          <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-3">
            <div className="flex items-center justify-between text-xs text-stone-600">
              <span className="font-semibold flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-700" />
                Vị trí phòng trên bản đồ Thái Nguyên
              </span>
              <span className="text-stone-400">Khoảng cách ước tính theo tọa độ thực tế</span>
            </div>
            <div className="h-[520px] rounded-xl overflow-hidden border border-stone-200">
              <LeafletMap
                rooms={matchedRooms}
                selectedLocation={locationInfo}
                radiusKm={structuredQuery?.max_distance_km || 3}
              />
            </div>
          </div>
        )}

        {/* TAB 3: DEBUG PAYLOAD (only when ?debug=1) */}
        {showDebugTab && activeTab === 'json' && (
          <div className="bg-stone-900 text-emerald-300 p-5 rounded-2xl font-mono text-xs overflow-x-auto space-y-2">
            <div className="text-stone-400 border-b border-stone-800 pb-2">
              Structured Query Payload
            </div>
            <pre className="leading-relaxed">
              {JSON.stringify(structuredQuery || {}, null, 2)}
            </pre>
          </div>
        )}
      </div>
      )}
    </div>
  );
};
