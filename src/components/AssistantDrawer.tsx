import React, { useState } from 'react';
import { toast } from 'sonner';
import { Icons } from './Icons';
import { useI18n } from '../context/I18nContext';
import { api } from '../services/api';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: string;
  toolsCalled?: Array<{ toolName: string; resultSummary: string }>;
  pendingClaimDraft?: {
    title: string;
    category: 'WEATHER' | 'TRAFFIC' | 'HEALTH' | 'ACCIDENT';
    disruptionHours: number;
  };
  draftConfirmed?: boolean;
}

export const AssistantDrawer: React.FC = () => {
  const { language, setLanguage } = useI18n();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! Ask me about your active policy, shift cover, wallet balance, or live weather — or say "File a rain claim" to prepare a manual claim card.',
    },
  ]);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis errors
    }
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;
    setInput('');

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await api.chatAssistant(text, language);
      const replyMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        source: res.source,
        toolsCalled: res.toolsCalled,
        pendingClaimDraft: res.pendingClaimDraft,
      };
      setMessages((prev) => [...prev, replyMsg]);
      if (autoSpeak) {
        speakText(res.reply);
      }
    } catch (err) {
      toast.error((err as Error).message || 'Assistant failed');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDraft = async (msgId: string, draft: NonNullable<ChatMessage['pendingClaimDraft']>) => {
    try {
      const res = await api.createClaim({
        title: draft.title,
        category: draft.category,
        disruptionHours: draft.disruptionHours,
        triggerSource: 'MANUAL',
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, draftConfirmed: true } : m))
      );
      toast.success(`Manual claim ${res.claim?.claimNumber || ''} filed!`);
    } catch (err) {
      toast.error((err as Error).message || 'Failed to submit claim');
    }
  };

  const handleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.info('Voice recognition is not supported in this browser.');
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);

    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput(transcript);
        handleSend(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  return (
    <>
      {/* Floating Assistant Trigger */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open InsparX Assistant"
        className="fixed bottom-20 md:bottom-6 right-5 z-40 luminous-gradient text-white px-4 py-3 rounded-full shadow-xl flex items-center gap-2 font-headline font-bold text-xs hover:scale-105 active:scale-95 transition-transform"
      >
        <Icons.MessageSquare className="w-4 h-4" />
        <span className="hidden sm:inline">Assistant</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
          <div className="w-full max-w-md bg-surface-container-lowest h-full flex flex-col shadow-2xl border-l border-outline-variant/40">
            {/* Header */}
            <div className="p-4 border-b border-outline-variant/40 flex items-center justify-between gap-2 bg-primary/5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl luminous-gradient text-white flex items-center justify-center">
                  <Icons.Brain className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-headline font-bold text-sm text-on-surface">InsparX Assistant</h3>
                  <p className="text-[11px] text-secondary">Scoped to your policy, wallet & live weather</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAutoSpeak((v) => !v)}
                  title={autoSpeak ? 'Mute auto-read' : 'Read replies aloud'}
                  className={`p-2 rounded-lg text-xs ${
                    autoSpeak ? 'bg-primary text-white' : 'text-secondary hover:bg-surface-container-low'
                  }`}
                >
                  <Icons.Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Assistant"
                  className="p-2 rounded-lg text-secondary hover:bg-surface-container-low"
                >
                  <Icons.X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Language Bar */}
            <div className="px-4 py-2 border-b border-outline-variant/30 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-secondary">Language:</span>
              <div className="flex gap-1">
                {(
                  [
                    { code: 'en', label: 'EN' },
                    { code: 'hi', label: 'हिन्दी' },
                    { code: 'te', label: 'తెలుగు' },
                  ] as const
                ).map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setLanguage(l.code)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                      language === l.code ? 'bg-primary text-white' : 'bg-surface-container-low text-secondary'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((m) => (
                <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-primary text-white rounded-br-xs'
                        : 'bg-surface-container-low text-on-surface rounded-bl-xs'
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.role === 'assistant' && (
                      <div className="flex items-center gap-2 mt-1.5">
                        <button
                          type="button"
                          onClick={() => speakText(m.text)}
                          className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1"
                        >
                          <Icons.Volume2 className="w-3 h-3" /> Read aloud
                        </button>
                        {m.toolsCalled && m.toolsCalled.length > 0 && (
                          <span className="text-[10px] text-secondary">
                            Tools: {m.toolsCalled.map((t) => t.toolName).join(', ')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {m.pendingClaimDraft && (
                    <div className="mt-2 w-[88%] p-3.5 rounded-2xl border border-primary/30 bg-primary/5 space-y-2">
                      <p className="text-xs font-extrabold text-primary uppercase tracking-wider">
                        Claim Confirmation Card
                      </p>
                      <p className="text-sm font-bold text-on-surface">{m.pendingClaimDraft.title}</p>
                      <p className="text-xs text-secondary">
                        Category: {m.pendingClaimDraft.category} • Disrupted: {m.pendingClaimDraft.disruptionHours} hrs
                      </p>
                      {m.draftConfirmed ? (
                        <span className="inline-block text-xs font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 px-3 py-1 rounded-full">
                          Submitted by you
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleConfirmDraft(m.id, m.pendingClaimDraft!)}
                          className="w-full py-2 rounded-xl bg-primary text-white text-xs font-bold"
                        >
                          Confirm & File Claim
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 text-xs text-secondary">
                  <Icons.Loader2 className="w-4 h-4 animate-spin" /> Checking your account data...
                </div>
              )}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3 border-t border-outline-variant/40 flex items-center gap-2"
            >
              <button
                type="button"
                onClick={handleVoiceInput}
                aria-label="Voice input"
                className={`p-2.5 rounded-xl min-h-[44px] min-w-[44px] flex items-center justify-center ${
                  listening ? 'bg-red-500 text-white animate-pulse' : 'bg-surface-container-low text-secondary'
                }`}
              >
                {listening ? <Icons.MicOff className="w-4 h-4" /> : <Icons.Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about policy, wallet, weather..."
                className="flex-1 bg-surface-container-low rounded-xl px-3.5 py-2.5 text-sm text-on-surface"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="p-2.5 rounded-xl bg-primary text-white min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-50"
              >
                <Icons.Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
