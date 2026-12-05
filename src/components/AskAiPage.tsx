import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Trash2, Volume2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  localizeDynamicText,
  localizeState,
  t,
  type LanguageCode,
} from '../lib/i18n.ts';
import { ConfirmModal, type UserProfile } from './SharedUI.tsx';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  agreementId: string | null;
  createdAt: string;
}

interface SimpleAgreement {
  id: string;
  name: string;
  state: string;
}

function pcmFloat32ToBase64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64Pcm16ToAudioBuffer(
  ctx: AudioContext,
  base64: string,
  sampleRate = 24000,
): AudioBuffer {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const samples = bytes.byteLength / 2;
  const audioBuffer = ctx.createBuffer(1, samples, sampleRate);
  const channel = audioBuffer.getChannelData(0);
  for (let i = 0; i < samples; i++) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }
  return audioBuffer;
}

export function AskAiPage({
  profile,
  language,
  onToast,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onToast: (msg: string) => void;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [agreements, setAgreements] = useState<SimpleAgreement[]>([]);
  const [selectedAgreementId, setSelectedAgreementId] = useState<string>('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [clearConfirm, setClearConfirm] = useState(false);

  // Live Voice (gemini-4-live) state
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string>('');
  const [liveTranscripts, setLiveTranscripts] = useState<
    Array<{ who: 'user' | 'assistant'; text: string }>
  >([]);
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        const [chatRes, agrRes] = await Promise.all([
          apiFetch<{ messages: ChatMsg[] }>('/api/chat'),
          apiFetch<{ agreements: SimpleAgreement[] }>('/api/agreements'),
        ]);
        setMessages(chatRes.messages);
        setAgreements(agrRes.agreements);
        if (agrRes.agreements.length > 0) {
          setSelectedAgreementId(agrRes.agreements[0].id);
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Could not load chat history.');
      } finally {
        setLoading(false);
      }
    };
    init();
    return () => {
      stopVoiceSession();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (textToSend?: string) => {
    const q = (textToSend ?? input).trim();
    if (!q || sending) return;
    setSending(true);
    setInput('');
    try {
      const res = await apiFetch<{ userMessage: ChatMsg; assistantMessage: ChatMsg }>(
        '/api/chat',
        {
          method: 'POST',
          body: {
            message: q,
            agreementId: selectedAgreementId || null,
          },
        },
      );
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    try {
      await apiFetch('/api/chat', { method: 'DELETE' });
      setMessages([]);
      setClearConfirm(false);
      onToast(t(language, 'clearHistory'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not clear history.');
    }
  };

  const stopVoiceSession = () => {
    try {
      wsRef.current?.close();
    } catch {}
    wsRef.current = null;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    try {
      inputCtxRef.current?.close();
      outputCtxRef.current?.close();
    } catch {}
    inputCtxRef.current = null;
    outputCtxRef.current = null;
    nextStartTimeRef.current = 0;
    setVoiceActive(false);
    setVoiceStatus('');
  };

  const startVoiceSession = async () => {
    setVoiceStatus(t(language, 'voiceConnecting'));
    setLiveTranscripts([]);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/ws/live?lang=${encodeURIComponent(language)}&state=${encodeURIComponent(profile.state)}`,
      );
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.ready) {
          setVoiceActive(true);
          setVoiceStatus(t(language, 'voiceListening'));
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          source.connect(processor);
          processor.connect(inputCtx.destination);
          processor.onaudioprocess = (ev) => {
            if (ws.readyState === WebSocket.OPEN) {
              const base64 = pcmFloat32ToBase64(ev.inputBuffer.getChannelData(0));
              ws.send(JSON.stringify({ audio: base64 }));
            }
          };
        } else if (msg.audio && outputCtxRef.current) {
          const buffer = base64Pcm16ToAudioBuffer(outputCtxRef.current, msg.audio, 24000);
          const src = outputCtxRef.current.createBufferSource();
          src.buffer = buffer;
          src.connect(outputCtxRef.current.destination);
          const startAt = Math.max(
            outputCtxRef.current.currentTime,
            nextStartTimeRef.current,
          );
          src.start(startAt);
          nextStartTimeRef.current = startAt + buffer.duration;
        } else if (msg.interrupted && outputCtxRef.current) {
          nextStartTimeRef.current = outputCtxRef.current.currentTime;
        } else if (msg.inputTranscript) {
          setLiveTranscripts((prev) => [
            ...prev,
            { who: 'user', text: msg.inputTranscript },
          ]);
        } else if (msg.outputTranscript) {
          setLiveTranscripts((prev) => [
            ...prev,
            { who: 'assistant', text: msg.outputTranscript },
          ]);
        } else if (msg.error) {
          setVoiceStatus(msg.error);
          stopVoiceSession();
        }
      };

      ws.onerror = () => {
        setVoiceStatus(t(language, 'voiceError'));
        stopVoiceSession();
      };
      ws.onclose = () => {
        setVoiceActive(false);
      };
    } catch {
      setVoiceStatus(t(language, 'voiceMicDenied'));
      stopVoiceSession();
    }
  };

  const suggestedPrompts = [
    t(language, 'prompt1'),
    t(language, 'prompt2'),
    t(language, 'prompt3'),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#0B2545]">
            {t(language, 'navAskAi')}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'askAiSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={voiceActive ? stopVoiceSession : startVoiceSession}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
              voiceActive
                ? 'bg-[#C0392B] text-white'
                : 'border border-[#0B2545] bg-white text-[#0B2545] hover:bg-[#F3F6F9]'
            }`}
          >
            {voiceActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[#0FA3A3]" />}
            <span>
              {voiceActive ? t(language, 'endLiveVoice') : t(language, 'startLiveVoice')}
            </span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setClearConfirm(true)}
              className="min-h-[44px] px-3.5 rounded-lg border border-[#D9E2EC] bg-white text-sm font-medium text-[#52637A] hover:text-[#C0392B] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{t(language, 'clearHistory')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Voice Panel */}
      {(voiceActive || voiceStatus || liveTranscripts.length > 0) && (
        <section className="rounded-xl border border-[#0FA3A3]/40 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Volume2 className="w-5 h-5 text-[#0FA3A3]" />
              <h3 className="text-base font-semibold text-[#0B2545]">
                {t(language, 'liveVoiceAssistant')}
              </h3>
            </div>
            <span className="text-sm text-[#52637A]">{voiceStatus}</span>
          </div>
          {liveTranscripts.length > 0 && (
            <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-lg bg-[#F3F6F9] p-3 text-sm">
              {liveTranscripts.map((line, i) => (
                <p key={i}>
                  <span className="font-semibold text-[#0B2545]">
                    {line.who === 'user' ? t(language, 'youLabel') : t(language, 'brandName')}:{' '}
                  </span>
                  <span className="text-[#52637A]">{line.text}</span>
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Context Selector */}
      <div className="rounded-xl border border-[#D9E2EC] bg-white p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <label htmlFor="ask-context" className="text-sm font-semibold text-[#0B2545] whitespace-nowrap">
          {t(language, 'useContextFrom')}:
        </label>
        <select
          id="ask-context"
          value={selectedAgreementId}
          onChange={(e) => setSelectedAgreementId(e.target.value)}
          className="flex-1 min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
        >
          <option value="">{t(language, 'noneGeneralContext')}</option>
          {agreements.map((a) => (
            <option key={a.id} value={a.id}>
              {localizeDynamicText(language, a.name)} ({localizeState(language, a.state)})
            </option>
          ))}
        </select>
      </div>

      {/* Chat Thread */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white flex flex-col min-h-[420px]">
        <div className="flex-1 p-5 space-y-4 max-h-[480px] overflow-y-auto">
          {loading ? (
            <p className="text-base text-[#52637A]">{t(language, 'loadingConversation')}</p>
          ) : messages.length === 0 ? (
            <div className="py-6 space-y-4">
              <p className="text-base text-[#52637A]">
                {t(language, 'askEmptyPrompt')}
              </p>
              <div className="flex flex-wrap gap-2">
                {suggestedPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] text-sm font-medium text-[#0B2545] hover:border-[#0FA3A3] cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-base leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0B2545] text-white'
                      : 'bg-[#F3F6F9] border border-[#D9E2EC] text-[#0B2545]'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="rounded-xl bg-[#F3F6F9] border border-[#D9E2EC] px-4 py-3 text-sm text-[#52637A] max-w-xs">
              {t(language, 'checkingAgreementRefs')}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-4 border-t border-[#D9E2EC] flex gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t(language, 'askInputPlaceholder')}
            aria-label={t(language, 'navAskAi')}
            className="flex-1 min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            <span>{t(language, 'askBtn')}</span>
          </button>
        </form>
      </section>

      <ConfirmModal
        open={clearConfirm}
        title={t(language, 'clearChatTitle')}
        message={t(language, 'clearChatMsg')}
        confirmLabel={t(language, 'clearHistory')}
        cancelLabel={t(language, 'cancel')}
        busyLabel={t(language, 'working')}
        destructive
        onConfirm={handleClear}
        onCancel={() => setClearConfirm(false)}
      />
    </div>
  );
}
