import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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

const EASE_DRAWER: [number, number, number, number] = [0.32, 0.72, 0, 1];
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export const AssistantDrawer: React.FC = () => {
  const { language, setLanguage } = useI18n();
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! Ask about your active policy, shift cover, wallet balance, or live weather, or say “File a rain claim” to prepare a manual claim card.',
    },
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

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
      toast.success(`Manual claim ${res.claim?.claimNumber || ''} filed`);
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open InsparX Assistant"
        className="fixed bottom-20 md:bottom-6 right-5 z-30 bg-accent hover:bg-accent-hover text-accent-ink px-4 py-2.5 rounded-full shadow-md flex items-center gap-2 font-headline font-semibold text-xs min-h-[44px]"
      >
        <Icons.MessageSquare className="w-4 h-4" />
        <span className="hidden sm:inline">Assistant</span>
      </button>

      <AnimatePresence>
        {open && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="InsparX Assistant"
            className="fixed inset-0 z-50 flex justify-end"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_OUT } }}
              exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } }}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-scrim"
            />
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : { x: '100%' }}
              animate={
                prefersReduced
                  ? { opacity: 1, transition: { duration: 0.12 } }
                  : { x: 0, transition: { duration: 0.28, ease: EASE_DRAWER } }
              }
              exit={
                prefersReduced
                  ? { opacity: 0, transition: { duration: 0.1 } }
                  : { x: '100%', transition: { duration: 0.2, ease: EASE_OUT } }
              }
              className="relative z-10 w-full max-w-md bg-surface h-full flex flex-col border-l border-rule shadow-lg"
            >
              {/* Header */}
              <div className="p-4 border-b border-rule flex items-center justify-between gap-2 bg-paper-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-accent text-accent-ink flex items-center justify-center">
                    <Icons.Brain className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-headline font-bold text-sm text-ink">InsparX Assistant</h3>
                    <p className="text-xs text-ink-2">Policy, wallet &amp; live weather</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setAutoSpeak((v) => !v)}
                    title={autoSpeak ? 'Mute auto-read' : 'Read replies aloud'}
                    className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-xs ${
                      autoSpeak ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:bg-paper-3'
                    }`}
                  >
                    <Icons.Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close Assistant"
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-ink-2 hover:bg-paper-3"
                  >
                    <Icons.X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Language Bar */}
              <div className="px-4 py-2 border-b border-rule flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-2">Language</span>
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
                      className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                        language === l.code ? 'bg-accent text-accent-ink' : 'bg-paper-2 text-ink-2 hover:text-ink'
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
                      className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-accent text-accent-ink'
                          : 'bg-paper-2 text-ink border border-rule'
                      }`}
                    >
                      <p>{m.text}</p>
                      {m.role === 'assistant' && (
                        <div className="flex items-center gap-3 mt-1.5">
                          <button
                            type="button"
                            onClick={() => speakText(m.text)}
                            className="text-xs font-semibold text-accent-text hover:underline flex items-center gap-1"
                          >
                            <Icons.Volume2 className="w-3 h-3" /> Read aloud
                          </button>
                          {m.toolsCalled && m.toolsCalled.length > 0 && (
                            <span className="text-xs text-ink-2">
                              Tools: {m.toolsCalled.map((t) => t.toolName).join(', ')}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {m.pendingClaimDraft && (
                      <div className="mt-2 w-[88%] p-3.5 rounded-xl border border-rule bg-paper-2 space-y-2">
                        <p className="text-xs font-semibold text-accent-text">
                          Claim Confirmation Card
                        </p>
                        <p className="text-sm font-bold text-ink">{m.pendingClaimDraft.title}</p>
                        <p className="text-xs text-ink-2">
                          Category: {m.pendingClaimDraft.category}, Disrupted: {m.pendingClaimDraft.disruptionHours} hrs
                        </p>
                        {m.draftConfirmed ? (
                          <span className="inline-block text-xs font-semibold text-success-ink bg-success-soft px-3 py-1 rounded-md">
                            Submitted by you
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleConfirmDraft(m.id, m.pendingClaimDraft!)}
                            className="w-full min-h-[40px] py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink text-xs font-semibold"
                          >
                            Confirm &amp; File Claim
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {sending && (
                  <div className="flex items-center gap-2 text-xs text-ink-2">
                    <Icons.Loader2 className="w-4 h-4 animate-spin" /> Checking your account data…
                  </div>
                )}
              </div>

              {/* Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="p-3 border-t border-rule flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={handleVoiceInput}
                  aria-label="Voice input"
                  className={`p-2.5 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center ${
                    listening ? 'bg-error text-accent-ink' : 'bg-paper-2 text-ink-2 hover:text-ink border border-rule'
                  }`}
                >
                  {listening ? <Icons.MicOff className="w-4 h-4" /> : <Icons.Mic className="w-4 h-4" />}
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about policy, wallet, weather…"
                  className="flex-1 insparx-input px-3.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  aria-label="Send message"
                  className="p-2.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-ink min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-55"
                >
                  <Icons.Send className="w-4 h-4" />
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
