import { useEffect, useRef, useState } from 'react';
let activeStop: (() => void) | null = null;
export function useTextToSpeech() {
  const [isSpeaking, setSpeaking] = useState(false);
  const owned = useRef<SpeechSynthesisUtterance | null>(null);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const stop = () => {
    const utterance = owned.current;
    if (!utterance) return;
    owned.current = null; utterance.onend = null; utterance.onerror = null;
    window.speechSynthesis.cancel(); setSpeaking(false);
    if (activeStop === stop) activeStop = null;
  };
  const speak = (text: string) => {
    if (!supported) return;
    activeStop?.();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[*#•_`]/g, '').replace(/https?:\/\/\S+/g, '').trim());
    utterance.lang = 'vi-VN'; utterance.rate = 1.05;
    owned.current = utterance; activeStop = stop;
    const finish = () => { if (owned.current === utterance) { owned.current = null; setSpeaking(false); if (activeStop === stop) activeStop = null; } };
    utterance.onend = finish; utterance.onerror = finish;
    setSpeaking(true); window.speechSynthesis.speak(utterance);
  };
  useEffect(() => stop, []);
  return { speak, stop, isSpeaking, supported };
}
export function useSpeechInput(onTranscript: (text: string) => void) {
  const [isListening, setListening] = useState(false);
  const owned = useRef<any>(null), callback = useRef(onTranscript);
  callback.current = onTranscript;
  const Recognition = typeof window === 'undefined' ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const stop = () => {
    const recognition = owned.current;
    if (!recognition) return;
    owned.current = null; recognition.onresult = null; recognition.onend = null; recognition.onerror = null; recognition.onstart = null;
    recognition.abort(); setListening(false);
    if (activeStop === stop) activeStop = null;
  };
  const start = () => {
    if (!Recognition) return;
    activeStop?.();
    const recognition = new Recognition();
    owned.current = recognition; activeStop = stop;
    recognition.lang = 'vi-VN'; recognition.interimResults = false;
    recognition.onstart = () => { if (owned.current === recognition) setListening(true); };
    recognition.onresult = (event: any) => {
      if (owned.current !== recognition) return;
      const transcript = event.results[0][0].transcript;
      stop(); callback.current(transcript);
    };
    recognition.onend = recognition.onerror = () => { if (owned.current === recognition) stop(); };
    try { recognition.start(); } catch { stop(); }
  };
  useEffect(() => stop, []);
  return { start, stop, isListening, supported: Boolean(Recognition) };
}
