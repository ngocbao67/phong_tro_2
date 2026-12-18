import { useTextToSpeech, useSpeechInput } from '../../hooks/useSpeech';
import type { AiChatAction, AiChatMessage } from '../../../shared/ai';
import { landmarkLabel } from '../../../shared/landmarks';
import React, { useState, useRef, useEffect } from 'react';
import { Link, useMatch } from 'react-router-dom';
import {
  Sparkles,
  X,
  Send,
  User as UserIcon,
  MapPin,
  ChevronRight,
  RotateCcw,
  Volume2,
  Mic,
  Phone,
  ThumbsUp,
  ArrowRight,
  Compass,
} from 'lucide-react';
import { ApiError, api } from '../../services/api';
import { Room, StructuredQuery } from '../../types';
import { useToast } from '../../context/ToastContext';
import { AiMarkdownRenderer } from './AiMarkdownRenderer';
import { useAuth } from '../../context/AuthContext';
import { aiRoomsUrl } from '../../utils/aiRoomsUrl';
import { formatPriceVND } from '../../utils/formatPrice';

function distanceToLandmark(km: number, code?: string) {
  const distance = km < 0.1 ? '< 100 m' : `~${km.toFixed(1)} km`;
  return `${distance} đến ${landmarkLabel(code)}`;
}

interface PendingTurn {
  id: string; message: string; sessionId: string; pageRoomId?: string; action?: AiChatAction; created_at: string; error?: string; retryable?: boolean;
}
interface SavedChat { sessionId?: string; draft: string; pending?: PendingTurn }
function readSaved(key: string): SavedChat {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') || { draft: '' }; }
  catch { return { draft: '' }; }
}
interface Message extends AiChatMessage<Room> {
  error?: string;
  retryable?: boolean;
}

export const FloatingAiChat: React.FC = () => {
  const { user, loading } = useAuth();
  const adminPage = useMatch('/admin');
  if (loading || adminPage) return null;
  const identity = user ? `user:${user.id}` : 'guest';
  return <FloatingAiChatWidget key={identity} storageKey={`ai-chat:p2:${identity}`} />;
};

const FloatingAiChatWidget: React.FC<{ storageKey: string }> = ({ storageKey }) => {
  const roomPage = useMatch('/rooms/:id');
  const { showToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'init-1',
      sender: 'bot',
      text: 'Xin chào! Bạn đang tìm phòng trọ ở khu vực nào tại Thái Nguyên và tầm giá khoảng bao nhiêu?',
      created_at: new Date().toISOString(),
    },
  ]);
  const saved = useRef(readSaved(storageKey));
  const [input, setInput] = useState(saved.current.draft || '');
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(!!saved.current.sessionId);
  const mounted = useRef(true);
  const busy = useRef(false);
  const controller = useRef<AbortController | null>(null);

  const persist = (patch: Partial<SavedChat>) => {
    saved.current = { ...saved.current, ...patch };
    try { sessionStorage.setItem(storageKey, JSON.stringify(saved.current)); } catch { /* Storage may be disabled. */ }
  };
  useEffect(() => { persist({ draft: input }); }, [input]);
  const pendingMessage = (turn: PendingTurn): Message => ({
    id: turn.id, client_request_id: turn.id, sender: 'user', text: turn.message, created_at: turn.created_at,
    error: turn.error || 'Tin nhắn chưa được xác nhận. Bạn có thể gửi lại.', retryable: turn.retryable ?? true,
  });
  const restore = async () => {
    if (busy.current) return;
    busy.current = true;
    setRestoring(true);
    setRestoreError('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      if (saved.current.sessionId) {
        const data = await api.getAiChat(saved.current.sessionId, abort.signal);
        if (!mounted.current) return;
        const turn = saved.current.pending;
        if (turn && data.messages.some(message => message.client_request_id === turn.id)) persist({ pending: undefined });
        setMessages([...data.messages, ...(saved.current.pending ? [pendingMessage(saved.current.pending)] : [])]);
      }
    } catch (error) {
      if (!mounted.current || abort.signal.aborted) return;
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        persist({ sessionId: undefined, pending: undefined, draft: '' });
        setSessionId(undefined); setInput('');
        setMessages([]);
      } else if (error instanceof ApiError && error.status === 404) {
        if (!saved.current.pending) { persist({ sessionId: undefined }); setSessionId(undefined); }
        else setMessages([pendingMessage(saved.current.pending)]);
      } else setRestoreError(error instanceof ApiError
        ? `${error.message} Hãy bấm tải lại hội thoại để thử lại.`
        : 'Chưa thể kết nối máy chủ để tải hội thoại. Hãy kiểm tra kết nối rồi tải lại.');
    } finally {
      if (controller.current === abort) {
        busy.current = false;
        if (mounted.current) setRestoring(false);
      }
    }
  };
  useEffect(() => {
    mounted.current = true;
    void restore();
    return () => {
      mounted.current = false;
      controller.current?.abort();
      busy.current = false;

    };
  }, []);
  const [loading, setLoading] = useState(false);
  const [thinkingStep, setThinkingStep] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [sessionId, setSessionId] = useState<string | undefined>(saved.current.sessionId);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const latestReplyRef = useRef<HTMLDivElement>(null);

  const tts = useTextToSpeech();
  const speech = useSpeechInput(text => { if (mounted.current) { setInput(text); void handleSend(text); } });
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

  useEffect(() => {
    if (!isOpen) return;
    // Keep the start of a completed answer visible above long lists of room cards.
    const target = latestReplyRef.current ?? messagesEndRef.current;
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [messages, isOpen, thinkingStep, streamingText]);

  const sendTurn = async (turn: PendingTurn) => {
    if (busy.current || restoring || restoreError) return;
    busy.current = true;
    setLoading(true);
    setStreamingText('');
    setMessages(prev => prev.map(message => message.client_request_id === turn.id ? { ...message, error: undefined } : message));
    setThinkingStep('Đang tìm phòng phù hợp...');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const res = await api.sendAiChat(turn.message, turn.sessionId, undefined, turn.pageRoomId, turn.action, turn.id, abort.signal, {
        onDelta: text => { if (mounted.current && !abort.signal.aborted) setStreamingText(previous => previous + text); },
        onReset: () => { if (mounted.current && !abort.signal.aborted) setStreamingText(''); },
      });
      if (!mounted.current) return;
      persist({ sessionId: res.session_id, pending: undefined });
      setSessionId(res.session_id);
      if (res.replayed) {
        const history = await api.getAiChat(res.session_id, abort.signal);
        if (mounted.current) setMessages(history.messages);
      } else {
        setMessages(prev => [...prev.map(message => message.client_request_id === turn.id ? {
          ...message, id: res.user_message_id, error: undefined,
        } : message), {
          id: res.bot_message_id, sender: 'bot', text: res.reply_text,
          structured_query: res.structured_query, rooms: res.rooms, suggest_rooms: res.suggest_rooms,
          created_at: new Date().toISOString(), actions: res.actions, total_matched: res.total_matched,
          client_request_id: turn.id,
        }]);
      }
    } catch (error) {
      if (!mounted.current || abort.signal.aborted) return;
      const errorText = error instanceof ApiError ? error.message : 'Không gửi được tin nhắn. Hãy kiểm tra kết nối rồi gửi lại.';
      const retryable = !(error instanceof ApiError) || [408, 429].includes(error.status) || error.status >= 500;
      if (saved.current.pending) persist({ pending: { ...turn, error: errorText, retryable } });
      setMessages(prev => prev.map(message => message.client_request_id === turn.id && message.sender === 'user' ? {
        ...message, error: errorText, retryable,
      } : message));
      if (!saved.current.pending) setRestoreError('Phản hồi đã lưu nhưng chưa tải được. Hãy tải lại hội thoại.');
    } finally {
      busy.current = false;
      if (mounted.current) { setLoading(false); setThinkingStep(''); setStreamingText(''); }
    }
  };
  const handleSend = async (textToSend?: string, action?: AiChatAction) => {
    const query = textToSend || input;
    if (!query.trim() || busy.current || restoring || restoreError) return;
    if (saved.current.pending) {
      showToast('Hãy gửi lại tin chưa hoàn tất hoặc làm mới hội thoại trước khi gửi tiếp.', 'info');
      return;
    }
    const turn: PendingTurn = {
      id: crypto.randomUUID(), sessionId: sessionId || crypto.randomUUID(), message: query.trim(),
      pageRoomId: roomPage?.params.id, action, created_at: new Date().toISOString(),
    };
    persist({ sessionId: turn.sessionId, pending: turn, draft: '' });
    setSessionId(turn.sessionId);
    setMessages(prev => [...prev, { ...pendingMessage(turn), error: undefined }]);
    setInput('');
    await sendTurn(turn);
  };

  const handleResetSession = async () => {
    if (busy.current || restoring) return;
    busy.current = true;
    setLoading(true);
    tts.stop(); speech.stop();
    const oldSession = sessionId;
    const newSessionId = undefined;

    try {
      const abort = new AbortController();
      controller.current = abort;
      if (oldSession) await api.clearAiChat(oldSession, abort.signal);
    } catch (error) {
      if (!mounted.current) return;
      showToast(error instanceof Error ? error.message : 'Chưa thể làm mới phiên', 'error');
      busy.current = false;
      setLoading(false);
      return;
    }
    if (!mounted.current) return;
    persist({ sessionId: undefined, pending: undefined, draft: '' });
    setInput('');
    setRestoreError('');
    busy.current = false;
    setSessionId(newSessionId);
    setLoading(false);

    setMessages([
      {
        id: `init-${Date.now()}`,
        sender: 'bot',
        text: 'Đã bắt đầu hội thoại mới. Bạn muốn tìm phòng quanh khu vực nào tại Thái Nguyên?',
        created_at: new Date().toISOString(),
      },
    ]);
    showToast('Đã làm mới ngữ cảnh hội thoại', 'info');
  };

  return (
    <>
      {/* Floating Trigger Button with Larger Multi-Animated SVG Robot */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex items-center gap-3 bg-white hover:bg-slate-50 text-slate-800 pl-2.5 pr-4 sm:pr-5 py-2 rounded-full shadow-lg hover:shadow-xl border border-slate-200 transition-all duration-300 hover:-translate-y-1 active:scale-95 group cursor-pointer animate-robot-float"
          title="Trò chuyện với trợ lý tìm phòng Thái Nguyên"
        >
          <span className="relative flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-emerald-50 border border-emerald-200 group-hover:scale-105 transition-transform duration-300 shrink-0">
            <svg
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-11 h-11 sm:w-12 sm:h-12 overflow-visible"
              aria-hidden="true"
            >
              {/* Soft ground shadow inside badge */}
              <ellipse cx="32" cy="57" rx="13" ry="2.5" fill="#10b981" fillOpacity="0.18" />

              {/* Left resting arm */}
              <path
                d="M17 41C13.5 42 12 45 13 48.5"
                stroke="#059669"
                strokeWidth="3.5"
                strokeLinecap="round"
              />

              {/* Right waving arm */}
              <g className="animate-robot-wave">
                <path
                  d="M46 40C50.5 38 53 33.5 52.5 29"
                  stroke="#059669"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <circle cx="52.5" cy="27.5" r="2.6" fill="#10b981" />
              </g>

              {/* Torso / Body */}
              <rect
                x="19"
                y="37"
                width="26"
                height="16"
                rx="7"
                fill="#ffffff"
                stroke="#059669"
                strokeWidth="2.4"
              />
              {/* Breathing Core */}
              <rect x="27" y="42.5" width="10" height="5" rx="2.5" fill="#ecfdf5" stroke="#a7f3d0" strokeWidth="1.2" />
              <circle cx="32" cy="45" r="2" fill="#10b981" className="animate-robot-core" />

              {/* Head Group (tilts gently) */}
              <g className="animate-robot-head">
                {/* Antenna with radar ring */}
                <g className="animate-robot-antenna">
                  <line x1="32" y1="15" x2="32" y2="8.5" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
                  <circle cx="32" cy="7.5" r="3" fill="#10b981" className="animate-robot-signal" />
                  <circle cx="32" cy="7.5" r="2.8" fill="#10b981" />
                </g>

                {/* Ears */}
                <rect x="11.5" y="22.5" width="4" height="8" rx="2" fill="#10b981" />
                <rect x="48.5" y="22.5" width="4" height="8" rx="2" fill="#10b981" />

                {/* Head shell */}
                <rect
                  x="16"
                  y="14.5"
                  width="32"
                  height="22"
                  rx="8.5"
                  fill="#ffffff"
                  stroke="#059669"
                  strokeWidth="2.4"
                />

                {/* Visor */}
                <rect x="20.5" y="19.5" width="23" height="10.5" rx="5" fill="#ecfdf5" />

                {/* Eyes: glance left/right + blink */}
                <g className="animate-robot-look">
                  <g className="animate-robot-blink">
                    <circle cx="26.5" cy="24.8" r="2.5" fill="#059669" />
                    <circle cx="27.3" cy="24" r="0.8" fill="#ffffff" />
                    <circle cx="37.5" cy="24.8" r="2.5" fill="#059669" />
                    <circle cx="38.3" cy="24" r="0.8" fill="#ffffff" />
                  </g>
                </g>

                {/* Friendly Smile */}
                <path
                  d="M28.5 32.5C30 34 34 34 35.5 32.5"
                  stroke="#059669"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </g>
            </svg>
          </span>

          <div className="text-left leading-tight">
            <span className="block font-bold text-sm text-stone-900 tracking-tight">Hỗ trợ tìm phòng</span>
            <span className="block text-[11px] text-emerald-700 font-medium">Tư vấn nhanh 24/7</span>
          </div>
        </button>
      )}

      {/* Floating Chat Window */}
      {isOpen && (
        <div role="region" aria-labelledby="floating-ai-chat-title" className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[430px] h-[620px] max-h-[86vh] bg-white rounded-2xl shadow-xl border border-stone-200 flex flex-col overflow-hidden panel-enter">
          {/* Header */}
          <div className="bg-white border-b border-slate-200 px-4 py-3.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 36 36" fill="none" className="w-6 h-6" aria-hidden="true">
                  <line x1="18" y1="8" x2="18" y2="4.5" stroke="#059669" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="18" cy="4" r="1.8" fill="#10b981" />
                  <rect x="7" y="9" width="22" height="19" rx="6.5" fill="#ffffff" stroke="#059669" strokeWidth="2" />
                  <rect x="10.5" y="13.5" width="15" height="9" rx="4" fill="#ecfdf5" />
                  <circle cx="14.5" cy="18" r="1.8" fill="#059669" />
                  <circle cx="21.5" cy="18" r="1.8" fill="#059669" />
                  <path d="M15 24.5C16 25.5 20 25.5 21 24.5" stroke="#059669" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </div>
              <div className="min-w-0">
                <h3 id="floating-ai-chat-title" className="font-bold text-sm leading-tight text-slate-900 truncate">
                  Trợ lý Phòng trọ Thái Nguyên
                </h3>
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  <span className="truncate">Sẵn sàng hỗ trợ tìm phòng</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleResetSession}
                disabled={loading || restoring}
                title="Làm mới cuộc trò chuyện"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100 disabled:opacity-40 transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  tts.stop(); speech.stop();
                  setIsOpen(false);
                }}
                title="Đóng khung chat"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-50/80">
            {restoring && (
              <div
                role="status"
                className="mx-auto w-fit px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs text-slate-500 font-medium flex items-center gap-2"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Đang tải hội thoại...</span>
              </div>
            )}

            {restoreError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2"
              >
                <span className="leading-snug">{restoreError}</span>
                <button
                  type="button"
                  onClick={() => void restore()}
                  className="px-2.5 py-1 bg-white border border-rose-200 hover:bg-rose-100 text-rose-700 font-semibold rounded-lg shrink-0 transition cursor-pointer"
                >
                  Tải lại
                </button>
              </div>
            )}

            {messages.map((msg, index) => (
              <div
                key={msg.id}
                ref={index === messages.length - 1 && msg.sender === 'bot' ? latestReplyRef : undefined}
                className={`flex scroll-mt-3 gap-2.5 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.sender === 'bot' && (
                  <div className="w-7 h-7 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0 text-[11px] font-bold mt-0.5">
                    AI
                  </div>
                )}

                <div className="min-w-0 max-w-[86%] space-y-2">
                  <div
                    className={`px-3.5 py-3 rounded-2xl text-xs sm:text-[13px] leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-emerald-700 text-white rounded-tr-xs'
                        : 'bg-white text-stone-800 border border-stone-200 rounded-tl-xs'
                    }`}
                  >
                    {msg.sender === 'bot' ? (
                      <AiMarkdownRenderer content={msg.text} />
                    ) : (
                      <div className="whitespace-pre-line text-white">{msg.text}</div>
                    )}

                    {msg.error && (
                      <div
                        role="alert"
                        className="mt-2.5 pt-2 border-t border-white/20 text-[11px] flex flex-col gap-1.5"
                      >
                        <p className="text-emerald-50">{msg.error}</p>
                        {msg.retryable ? (
                          <button
                            type="button"
                            disabled={loading || restoring}
                            className="w-fit px-2.5 py-1 bg-white/15 hover:bg-white/25 text-white font-semibold rounded-lg transition cursor-pointer disabled:opacity-50"
                            onClick={() => saved.current.pending && void sendTurn(saved.current.pending)}
                          >
                            Gửi lại tin nhắn
                          </button>
                        ) : (
                          <p className="text-emerald-100">Hãy làm mới hội thoại để tiếp tục.</p>
                        )}
                      </div>
                    )}

                    {msg.sender === 'bot' && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <button
                          type="button"
                          onClick={() => speakText(msg.text)}
                          className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-emerald-700 transition cursor-pointer"
                          title="Nghe đọc phản hồi"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{isSpeaking ? 'Dừng' : 'Nghe đọc'}</span>
                        </button>

                        <span className="min-w-0 text-right text-[10px] text-slate-500 font-medium">
                          {msg.structured_query?.near_location
                            ? `Gần ${landmarkLabel(msg.structured_query.near_location)}`
                            : 'Thái Nguyên'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Matched room cards */}
                  {msg.rooms && msg.rooms.length > 0 && (
                    <div className="space-y-2 pt-0.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 px-0.5">
                        <span className="text-slate-700">Phòng phù hợp</span>
                        <Link
                          to={aiRoomsUrl(msg.structured_query)}
                          onClick={() => setIsOpen(false)}
                          className="text-emerald-700 hover:text-emerald-800 hover:underline"
                        >
                          Xem tất cả ({msg.total_matched ?? msg.rooms.length}) →
                        </Link>
                      </div>

                      {msg.rooms.slice(0, 3).map((r) => (
                        <div
                          key={r.id}
                          className="bg-white p-2.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:shadow-xs transition flex items-center gap-3 group"
                        >
                          <img
                            src={r.images[0]}
                            alt={r.title}
                            loading="lazy"
                            className="w-15 h-15 rounded-lg object-cover shrink-0 bg-slate-100"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1.5 mb-0.5">
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${
                                  (r.match_score || 0) >= 90
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {r.match_score !== undefined ? `${r.match_score}% phù hợp` : 'Gợi ý'}
                              </span>
                              <span className="font-bold text-xs text-emerald-700 whitespace-nowrap">
                                {formatPriceVND(r.price)}
                              </span>
                            </div>
                            <Link
                              to={`/rooms/${r.id}`}
                              onClick={() => setIsOpen(false)}
                              className="block font-semibold text-xs text-slate-900 group-hover:text-emerald-700 truncate transition"
                            >
                              {r.title}
                            </Link>
                            {(r.unmet_criteria?.length ? r.unmet_criteria : r.match_reasons)?.slice(0, 1).map(reason => (
                              <p key={reason} className="text-[11px] text-slate-500 truncate mt-0.5">{reason}</p>
                            ))}
                            <p className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              {r.distance_km !== undefined
                                ? distanceToLandmark(r.distance_km, msg.structured_query?.near_location)
                                : `${r.ward}, ${r.district}`}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1 shrink-0">
                            <Link
                              to={`/rooms/${r.id}`}
                              onClick={() => setIsOpen(false)}
                              className="p-1.5 bg-slate-100 hover:bg-emerald-600 text-slate-600 hover:text-white rounded-lg transition"
                              title="Xem chi tiết phòng"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                            <a
                              href={`tel:${r.owner_phone}`}
                              className="p-1.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-lg transition"
                              title="Gọi chủ trọ"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Suggested alternative room cards when matched rooms is 0 */}
                  {(!msg.rooms || msg.rooms.length === 0) && msg.suggest_rooms && msg.suggest_rooms.length > 0 && (
                    <div className="space-y-2 pt-0.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200">
                        <span>Phương án gần tiêu chí nhất</span>
                        <Link
                          to={aiRoomsUrl(msg.structured_query)}
                          onClick={() => setIsOpen(false)}
                          className="text-emerald-700 hover:underline text-[11px]"
                        >
                          Xem tất cả →
                        </Link>
                      </div>

                      {msg.suggest_rooms.slice(0, 3).map((r) => (
                        <div
                          key={r.id}
                          className="bg-white p-2.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:shadow-xs transition flex items-center gap-3 group"
                        >
                          <img
                            src={r.images[0]}
                            alt={r.title}
                            loading="lazy"
                            className="w-15 h-15 rounded-lg object-cover shrink-0 bg-slate-100"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1.5 mb-0.5">
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                                Tham khảo
                              </span>
                              <span className="font-bold text-xs text-emerald-700 whitespace-nowrap">
                                {formatPriceVND(r.price)}
                              </span>
                            </div>
                            <Link
                              to={`/rooms/${r.id}`}
                              onClick={() => setIsOpen(false)}
                              className="block font-semibold text-xs text-slate-900 group-hover:text-emerald-700 truncate transition"
                            >
                              {r.title}
                            </Link>
                            {(r.unmet_criteria?.length ? r.unmet_criteria : r.match_reasons)?.slice(0, 1).map(reason => (
                              <p key={reason} className="text-[11px] text-slate-500 truncate mt-0.5">{reason}</p>
                            ))}
                            <p className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              {r.distance_km !== undefined
                                ? distanceToLandmark(r.distance_km, msg.structured_query?.near_location)
                                : `${r.ward}, ${r.district}`}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1 shrink-0">
                            <Link
                              to={`/rooms/${r.id}`}
                              onClick={() => setIsOpen(false)}
                              className="p-1.5 bg-slate-100 hover:bg-emerald-600 text-slate-600 hover:text-white rounded-lg transition"
                              title="Xem chi tiết phòng"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                            <a
                              href={`tel:${r.owner_phone}`}
                              className="p-1.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-lg transition"
                              title="Gọi chủ trọ"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Dynamic Follow-up Chips under bot response */}
                  {msg.sender === 'bot' && msg.actions && msg.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {msg.actions.map(suggestion => (
                        <button
                          key={suggestion.id}
                          type="button"
                          disabled={loading || restoring || !!restoreError}
                          onClick={() => handleSend(suggestion.label, suggestion.action)}
                          className="px-2.5 py-1 bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 text-[11px] font-medium rounded-full border border-slate-200 hover:border-emerald-200 transition text-left cursor-pointer disabled:opacity-50"
                        >
                          {suggestion.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {msg.sender === 'user' && (
                  <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>
            ))}

            {/* Quick starter suggestions when only greeting is shown */}
            {messages.length === 1 && !loading && !restoring && !restoreError && (
              <div className="pl-9 flex flex-wrap gap-1.5">
                {[
                  'Gần ICTU dưới 2,5 triệu có điều hòa',
                  'Gần ĐH Y Dược dưới 3 triệu',
                  'Phòng giá rẻ dưới 1,5 triệu',
                  'Tư vấn khu trọ đường Z115',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    className="px-2.5 py-1 bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 text-[11px] font-medium rounded-full border border-slate-200 hover:border-emerald-200 transition cursor-pointer text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {loading && streamingText && (
              <div role="status" aria-label="AI đang trả lời" className="p-3.5 bg-white border border-slate-200 rounded-2xl text-sm leading-relaxed">
                <AiMarkdownRenderer content={streamingText} />
                <span className="inline-block w-1.5 h-4 bg-emerald-500 animate-pulse" aria-hidden="true" />
              </div>
            )}
            {loading && !streamingText && (
              <div className="flex items-center gap-2.5 text-xs text-slate-600 font-medium bg-white px-3.5 py-2.5 rounded-2xl border border-slate-200 w-fit">
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                </span>
                <span>{thinkingStep || 'Đang tìm phòng phù hợp...'}</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Footer - Unified clean bar */}
          <div className="p-3 bg-white border-t border-slate-200 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-end gap-1.5 bg-slate-50 border border-slate-200 rounded-2xl p-1.5 focus-within:bg-white focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition"
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                rows={1}
                aria-label="Nhập nhu cầu tìm phòng"
                placeholder={
                  isListening
                    ? 'Đang lắng nghe giọng nói...'
                    : 'Nhập nhu cầu tìm phòng...'
                }
                className="flex-1 py-2 px-2.5 bg-transparent text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden resize-none max-h-24 leading-normal"
              />
              <button
                type="button"
                onClick={startVoiceInput}
                className={`p-2 rounded-xl transition shrink-0 cursor-pointer ${
                  isListening
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-500 hover:bg-slate-200/80 hover:text-slate-800'
                }`}
                title="Nói bằng giọng nói tiếng Việt"
              >
                <Mic className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={loading || restoring || !!restoreError || !input.trim()}
                className="p-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white rounded-lg transition shrink-0 cursor-pointer"
                title="Gửi tin nhắn (Enter)"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
