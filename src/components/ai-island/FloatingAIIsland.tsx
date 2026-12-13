import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Sparkles,
  Mic,
  MicOff,
  Send,
  X,
  CheckCircle2,
  AlertCircle,
  Volume2,
  VolumeX,
  RotateCcw,
  Copy,
  Trash2,
  ArrowUpRight,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { db } from '@/lib/db';
import { upsertRecord } from '@/lib/sync';
import { useAuth } from '@/contexts/AuthContext';
import { parseCommandWithAI } from '@/services/ai-actions/parser';
import { executeNexusAction } from '@/services/ai-actions/executor';
import { NexusActionSchema, type ParsedActionResult } from '@/services/ai-actions/schemas';
import { getNvidiaConfig, streamNvidiaChat } from '@/services/nvidia/client';
import { generateRuleBasedResponse, retrievePersonalContext } from '@/lib/ai';
import { cn, generateId, nowISO } from '@/lib/utils';
import { LIQUID_SPRING } from '@/lib/motion';

type IslandState = 'collapsed' | 'listening' | 'thinking' | 'streaming' | 'result';

interface IslandTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  kind?: 'action' | 'chat' | 'error' | 'followup';
  engine?: string;
  undo?: () => Promise<void>;
  undone?: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string; isFinal?: boolean }> & { isFinal: boolean }>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function FloatingAIIsland() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id || '';

  const settings = useLiveQuery(
    () => (userId ? db.settings.where('user_id').equals(userId).first() : undefined),
    [userId]
  );
  const accounts = useLiveQuery(
    () => (userId ? db.accounts.where('user_id').equals(userId).toArray() : []),
    [userId]
  ) || [];
  const projects = useLiveQuery(
    () => (userId ? db.projects.where('user_id').equals(userId).toArray() : []),
    [userId]
  ) || [];

  const [islandState, setIslandState] = useState<IslandState>('collapsed');
  const [input, setInput] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [muted, setMuted] = useState(true);
  const [turns, setTurns] = useState<IslandTurn[]>([]);
  const [followup, setFollowup] = useState<ParsedActionResult | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const expanded = islandState !== 'collapsed';
  const nvidiaCfg = getNvidiaConfig();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, islandState]);

  const speakReadback = (text: string) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const plain = text.replace(/[#*_`>]/g, '').slice(0, 240);
      const utter = new SpeechSynthesisUtterance(plain);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis errors
    }
  };

  // Keyboard shortcut: Ctrl+Space / Cmd+Space (or Alt+Space), preserving Ctrl+K for Global Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrMetaSpace = (e.ctrlKey || e.metaKey) && e.code === 'Space';
      const isAltSpace = e.altKey && e.code === 'Space';
      if (isCtrlOrMetaSpace || isAltSpace) {
        e.preventDefault();
        setIslandState((prev) => {
          if (prev === 'collapsed') {
            setTimeout(() => inputRef.current?.focus(), 60);
            return 'result';
          }
          return 'collapsed';
        });
      } else if (e.key === 'Escape' && expanded) {
        setIslandState('collapsed');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const stopVoice = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setInterimTranscript('');
    setIslandState((curr) => (curr === 'listening' ? 'result' : curr));
  };

  const startVoice = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setIslandState('result');
      setVoiceError('Speech recognition is unavailable in this browser. Type your message below.');
      setTimeout(() => inputRef.current?.focus(), 50);
      return;
    }

    if (islandState === 'listening') {
      stopVoice();
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = 'en-IN';
      rec.onresult = (e) => {
        let finalStr = '';
        let interimStr = '';
        for (let i = 0; i < e.results.length; i++) {
          const piece = e.results[i][0].transcript;
          if (e.results[i].isFinal) finalStr += piece;
          else interimStr += piece;
        }
        if (finalStr) setInput(finalStr);
        setInterimTranscript(interimStr);
      };
      rec.onerror = (e) => {
        setInterimTranscript('');
        setIslandState('result');
        setVoiceError(`Microphone error (${e.error}). Type your command instead.`);
      };
      rec.onend = () => {
        setInterimTranscript('');
        setIslandState((curr) => (curr === 'listening' ? 'result' : curr));
      };
      recognitionRef.current = rec;
      setVoiceError(null);
      setIslandState('listening');
      rec.start();
    } catch {
      setIslandState('result');
      setVoiceError('Could not access microphone. Use text input below.');
    }
  };

  const handleUndoTurn = async (turnId: string, undoFn: () => Promise<void>) => {
    await undoFn();
    setTurns((prev) =>
      prev.map((t) => (t.id === turnId ? { ...t, undone: true, content: `${t.content} *(Undone)*` } : t))
    );
    toast.info('Action undone');
  };

  const continueInMainAI = async () => {
    if (!user || turns.length === 0) {
      setIslandState('collapsed');
      navigate('/intelligence');
      return;
    }
    const now = nowISO();
    const convId = generateId();
    await upsertRecord('ai_conversations', {
      id: convId,
      user_id: user.id,
      title: turns[0].content.slice(0, 42),
      model: nvidiaCfg.model,
      use_personal_context: Boolean(settings?.ai_context_consent),
      created_at: now,
      updated_at: now,
    });
    for (const t of turns) {
      const tNow = nowISO();
      await upsertRecord('ai_messages', {
        id: generateId(),
        user_id: user.id,
        conversation_id: convId,
        role: t.role,
        content: t.content,
        sources: [],
        engine: 'rule-based',
        created_at: tNow,
        updated_at: tNow,
      });
    }
    setIslandState('collapsed');
    navigate('/intelligence');
    toast.success('Conversation moved to Nexus AI');
  };

  const runCommand = async (rawText: string) => {
    if (!user || !rawText.trim() || islandState === 'thinking' || islandState === 'streaming') return;
    const text = rawText.trim();
    setInput('');
    setVoiceError(null);

    const userTurn: IslandTurn = { id: generateId(), role: 'user', content: text };
    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);
    setIslandState('thinking');

    try {
      // 1. Complete pending missing-field follow-up if active
      if (followup?.status === 'needs_followup' && followup.partialDraft && followup.missingField) {
        const draft = { ...followup.partialDraft };
        if (followup.missingField === 'amount') {
          const num = parseFloat(text.replace(/[^\d.]/g, ''));
          if (!Number.isFinite(num) || num <= 0) {
            setTurns((prev) => [
              ...prev,
              {
                id: generateId(),
                role: 'assistant',
                content: 'Please enter a valid positive number for the amount.',
                kind: 'error',
              },
            ]);
            setIslandState('result');
            return;
          }
          draft.amount = num;
        } else {
          draft[followup.missingField] = text;
        }

        const validated = NexusActionSchema.safeParse(draft);
        if (validated.success) {
          const exec = await executeNexusAction({
            action: validated.data,
            userId: user.id,
            navigate,
          });
          setFollowup(null);
          const aiTurn: IslandTurn = {
            id: generateId(),
            role: 'assistant',
            content: exec.message,
            kind: 'action',
            engine: 'action',
            undo: exec.undo,
          };
          setTurns((prev) => [...prev, aiTurn]);
          setIslandState('result');
          speakReadback(exec.message);
          toast.success(exec.message, {
            action: exec.undo ? { label: 'Undo', onClick: () => void exec.undo?.() } : undefined,
          });
          return;
        }
      }

      // 2. Check if message is an App Action intent
      const parsed = await parseCommandWithAI({
        input: text,
        contextHints: {
          accounts: accounts.filter((a) => !a.is_archived).map((a) => a.name),
          projects: projects.map((p) => p.name),
        },
      });

      if (parsed.status === 'needs_followup') {
        setFollowup(parsed);
        setTurns((prev) => [
          ...prev,
          {
            id: generateId(),
            role: 'assistant',
            content: parsed.followupPrompt || 'Please provide the missing detail.',
            kind: 'followup',
            engine: parsed.engine,
          },
        ]);
        setIslandState('result');
        speakReadback(parsed.followupPrompt || 'Please provide the missing detail.');
        return;
      }

      if (parsed.status === 'ready' && parsed.action) {
        const exec = await executeNexusAction({
          action: parsed.action,
          userId: user.id,
          navigate,
        });
        setFollowup(null);
        setTurns((prev) => [
          ...prev,
          {
            id: generateId(),
            role: 'assistant',
            content: exec.message,
            kind: 'action',
            engine: parsed.engine,
            undo: exec.undo,
          },
        ]);
        setIslandState('result');
        speakReadback(exec.message);
        toast.success(exec.message, {
          action: exec.undo ? { label: 'Undo', onClick: () => void exec.undo?.() } : undefined,
        });
        return;
      }

      // 3. Conversational Multi-Turn Chat via NVIDIA Streaming (with Rule-Based fallback)
      const streamId = generateId();
      if (nvidiaCfg.apiKey) {
        let systemPrompt =
          'You are NEXUS AI Island, a concise, helpful personal assistant inside NEXUS OS. Keep answers crisp and well-formatted in Markdown.';
        if (settings?.ai_context_consent) {
          const ctx = await retrievePersonalContext(user.id, text);
          if (ctx.contextText) {
            systemPrompt += `\n\nUser Personal Context (retrieved with consent):\n${ctx.contextText}`;
          }
        }

        const chatHistory = nextHistory.slice(-6).map((t) => ({
          role: t.role,
          content: t.content,
        }));

        setTurns((prev) => [
          ...prev,
          { id: streamId, role: 'assistant', content: '', kind: 'chat', engine: 'nvidia' },
        ]);
        setIslandState('streaming');

        const res = await streamNvidiaChat({
          messages: [{ role: 'system', content: systemPrompt }, ...chatHistory],
          onToken: (accumulated) => {
            setTurns((prev) =>
              prev.map((t) => (t.id === streamId ? { ...t, content: accumulated } : t))
            );
          },
        });

        if (res.ok && res.data) {
          setIslandState('result');
          speakReadback(res.data);
          return;
        }

        // Remove empty stream bubble on error and fall back cleanly
        const fallback = await generateRuleBasedResponse(
          user.id,
          text,
          Boolean(settings?.ai_context_consent)
        );
        const reply = `${res.error ? `> _${res.error}_\n\n` : ''}${fallback.content}`;
        setTurns((prev) =>
          prev.map((t) =>
            t.id === streamId ? { ...t, content: reply, engine: 'rule-based' } : t
          )
        );
        setIslandState('result');
        return;
      }

      // Offline / unconfigured deterministic rule-based fallback
      const fallback = await generateRuleBasedResponse(
        user.id,
        text,
        Boolean(settings?.ai_context_consent)
      );
      setTurns((prev) => [
        ...prev,
        {
          id: generateId(),
          role: 'assistant',
          content: fallback.content,
          kind: 'chat',
          engine: 'rule-based',
        },
      ]);
      setIslandState('result');
      speakReadback(fallback.content);
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: generateId(),
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Something went wrong.',
          kind: 'error',
        },
      ]);
      setIslandState('result');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (islandState === 'listening') stopVoice();
    void runCommand(input || interimTranscript);
  };

  const lastTurn = turns[turns.length - 1];
  const quickReplies =
    lastTurn?.role === 'assistant' && lastTurn.kind === 'chat'
      ? ['Give me a shorter version', 'Save memory ' + lastTurn.content.slice(0, 40), 'Open Finance']
      : ['Spent 450 on Swiggy', 'Add task Review PCB', 'What are my open tasks?'];

  return (
    <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-xl pointer-events-none flex justify-center">
      <motion.div
        layout
        transition={LIQUID_SPRING}
        className={cn(
          'pointer-events-auto nexus-glass overflow-hidden',
          expanded ? 'w-full rounded-3xl p-4' : 'px-3.5 py-1.5 rounded-full'
        )}
      >
        {islandState === 'collapsed' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIslandState('result');
                setTimeout(() => inputRef.current?.focus(), 60);
              }}
              className="flex items-center gap-2 text-xs font-medium text-[var(--nx-text)] hover:text-[#C084FC] transition-colors cursor-pointer px-1"
              aria-label="Open AI Island"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#A855F7] to-[#8B5CF6] text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span>AI Island</span>
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  nvidiaCfg.apiKey ? 'bg-emerald-400' : 'bg-amber-400'
                )}
                title={nvidiaCfg.apiKey ? 'NVIDIA AI Ready' : 'Rule-Based Mode'}
              />
              <kbd className="hidden sm:inline rounded border border-[var(--nx-border)] px-1.5 py-0.5 text-[10px] text-[var(--nx-text-muted)]">
                Ctrl+Space
              </kbd>
            </button>
            <div className="h-4 w-px bg-[var(--nx-border)]" />
            <button
              type="button"
              onClick={startVoice}
              className="rounded-full p-1.5 text-[var(--nx-text-muted)] hover:bg-[#A855F7]/15 hover:text-[#A855F7] transition-colors cursor-pointer"
              title="Voice command"
              aria-label="Start voice command"
            >
              <Mic className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <AnimatePresence>
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="space-y-3"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#C084FC]">
                  <Sparkles className="h-3.5 w-3.5 text-[#A855F7]" />
                  <span>NEXUS AI Island</span>
                  <span className="rounded-full border border-[var(--nx-border)] px-2 py-0.5 text-[10px] uppercase text-[var(--nx-text-muted)]">
                    {islandState}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {turns.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => void continueInMainAI()}
                        className="rounded-lg px-2 py-1 text-[10px] text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
                        title="Continue in Nexus AI"
                      >
                        <ArrowUpRight className="h-3 w-3" /> Expand
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTurns([]);
                          setFollowup(null);
                          setVoiceError(null);
                        }}
                        className="rounded-lg p-1 text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
                        title="Clear thread"
                        aria-label="Clear thread"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="rounded-lg p-1 text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
                    title={muted ? 'Unmute voice readback' : 'Mute voice readback'}
                    aria-label="Toggle voice readback"
                  >
                    {muted ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-[#A855F7]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopVoice();
                      setIslandState('collapsed');
                    }}
                    className="rounded-lg p-1 text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
                    aria-label="Collapse AI Island"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Listening Indicator */}
              {islandState === 'listening' && (
                <div className="flex items-center justify-between rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex items-end gap-0.5 h-3.5">
                      <span className="w-0.5 h-2 bg-rose-400 animate-pulse rounded-full" />
                      <span className="w-0.5 h-3.5 bg-rose-400 animate-bounce rounded-full" />
                      <span className="w-0.5 h-2.5 bg-rose-400 animate-pulse rounded-full" />
                    </span>
                    <span className="truncate">
                      {interimTranscript || input || 'Listening... speak your command or question'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={stopVoice}
                    className="text-[10px] font-semibold underline cursor-pointer shrink-0 ml-2"
                  >
                    Stop
                  </button>
                </div>
              )}

              {voiceError && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{voiceError}</span>
                </div>
              )}

              {/* Multi-turn Thread */}
              {turns.length > 0 && (
                <div
                  ref={scrollRef}
                  className="max-h-60 overflow-y-auto space-y-2 pr-1 nexus-scrollbar"
                >
                  {turns.map((t) => (
                    <div
                      key={t.id}
                      className={cn('flex flex-col', t.role === 'user' ? 'items-end' : 'items-start')}
                    >
                      <div
                        className={cn(
                          'max-w-[90%] rounded-2xl px-3 py-2 text-xs',
                          t.role === 'user'
                            ? 'bg-[#A855F7] text-white'
                            : t.kind === 'action'
                              ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : t.kind === 'error'
                                ? 'border border-rose-500/30 bg-rose-500/10 text-rose-400'
                                : 'border border-[var(--nx-border)] bg-[var(--nx-bg)]/80 text-[var(--nx-text)]'
                        )}
                      >
                        {t.kind === 'action' ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              {t.content}
                            </span>
                            {t.undo && !t.undone && (
                              <button
                                type="button"
                                onClick={() => void handleUndoTurn(t.id, t.undo!)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 px-2 py-0.5 text-[10px] font-semibold hover:bg-emerald-500/20 cursor-pointer shrink-0"
                              >
                                <RotateCcw className="h-3 w-3" /> Undo
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="prose prose-invert prose-xs max-w-none">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {t.content || '...'}
                            </ReactMarkdown>
                          </div>
                        )}
                      </div>
                      {t.role === 'assistant' && t.kind === 'chat' && t.content && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(t.content);
                            toast.success('Copied');
                          }}
                          className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
                        >
                          <Copy className="h-2.5 w-2.5" /> Copy ({t.engine || 'ai'})
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {islandState === 'thinking' && (
                <div className="flex items-center gap-2 text-xs text-[#C084FC] px-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Thinking...</span>
                </div>
              )}

              {/* Input Row */}
              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    followup?.followupPrompt ||
                    'Ask anything or command (e.g., "Spent 350 on Uber")...'
                  }
                  disabled={islandState === 'thinking' || islandState === 'streaming'}
                  className="h-9 flex-1 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]/90 px-3 text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-text-muted)] focus:outline-none focus:ring-2 focus:ring-[#A855F7]/60"
                />
                <button
                  type="button"
                  onClick={startVoice}
                  className={cn(
                    'h-9 w-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0',
                    islandState === 'listening'
                      ? 'border-rose-500/50 bg-rose-500/20 text-rose-400 animate-pulse'
                      : 'border-[var(--nx-border)] bg-[var(--nx-card)] text-[var(--nx-text-muted)] hover:text-[#A855F7]'
                  )}
                  title={islandState === 'listening' ? 'Stop listening' : 'Speak command'}
                  aria-label="Toggle voice input"
                >
                  {islandState === 'listening' ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <button
                  type="submit"
                  disabled={
                    islandState === 'thinking' ||
                    islandState === 'streaming' ||
                    !(input || interimTranscript).trim()
                  }
                  className="h-9 px-3 rounded-xl bg-[#A855F7] hover:bg-[#9333EA] text-white text-xs font-medium disabled:opacity-50 cursor-pointer flex items-center gap-1 shrink-0"
                  aria-label="Run AI command"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>

              {/* Quick-reply / Follow-up Chips */}
              {!followup && (
                <div className="flex flex-wrap gap-1.5">
                  {quickReplies.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void runCommand(sample)}
                      className="rounded-full border border-[var(--nx-border)] bg-[var(--nx-card)]/80 px-2.5 py-0.5 text-[10px] text-[var(--nx-text-muted)] hover:border-[#A855F7]/60 hover:text-[var(--nx-text)] cursor-pointer truncate max-w-[200px]"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </motion.div>
    </div>
  );
}
