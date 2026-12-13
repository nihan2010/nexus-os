import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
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
} from 'lucide-react';
import { toast } from 'sonner';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { parseCommandWithAI } from '@/services/ai-actions/parser';
import { executeNexusAction } from '@/services/ai-actions/executor';
import { NexusActionSchema, type ParsedActionResult } from '@/services/ai-actions/schemas';
import { cn } from '@/lib/utils';
import { LIQUID_SPRING } from '@/lib/motion';

type IslandState = 'idle' | 'listening' | 'processing' | 'confirm' | 'error';

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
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

  const [expanded, setExpanded] = useState(false);
  const [islandState, setIslandState] = useState<IslandState>('idle');
  const [input, setInput] = useState('');
  const [muted, setMuted] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [followup, setFollowup] = useState<ParsedActionResult | null>(null);
  const [lastUndo, setLastUndo] = useState<(() => Promise<void>) | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const speakReadback = (text: string) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis errors
    }
  };

  // Keyboard shortcut: Ctrl+Space / Cmd+Space (or Alt+Space), keeping Ctrl+K for Global Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrMetaSpace = (e.ctrlKey || e.metaKey) && e.code === 'Space';
      const isAltSpace = e.altKey && e.code === 'Space';
      if (isCtrlOrMetaSpace || isAltSpace) {
        e.preventDefault();
        setExpanded((prev) => {
          const next = !prev;
          if (next) setTimeout(() => inputRef.current?.focus(), 60);
          return next;
        });
      } else if (e.key === 'Escape' && expanded) {
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const stopVoice = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    if (islandState === 'listening') setIslandState('idle');
  };

  const startVoice = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setExpanded(true);
      setIslandState('error');
      setStatusMessage('Voice recognition unavailable in this browser. Type your command below.');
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
        let transcript = '';
        for (let i = 0; i < e.results.length; i++) {
          transcript += e.results[i][0].transcript;
        }
        setInput(transcript);
      };
      rec.onerror = (e) => {
        setIslandState('error');
        setStatusMessage(`Voice error: ${e.error}. Use text input instead.`);
      };
      rec.onend = () => {
        setIslandState((curr) => (curr === 'listening' ? 'idle' : curr));
      };
      recognitionRef.current = rec;
      setExpanded(true);
      setStatusMessage(null);
      setIslandState('listening');
      rec.start();
    } catch {
      setIslandState('error');
      setStatusMessage('Could not start microphone. Use text input below.');
    }
  };

  const runCommand = async (rawText: string) => {
    if (!user || !rawText.trim() || islandState === 'processing') return;
    setIslandState('processing');
    setStatusMessage('Thinking...');
    setLastUndo(null);

    try {
      if (followup?.status === 'needs_followup' && followup.partialDraft && followup.missingField) {
        const draft = { ...followup.partialDraft };
        if (followup.missingField === 'amount') {
          const num = parseFloat(rawText.replace(/[^\d.]/g, ''));
          if (!Number.isFinite(num) || num <= 0) {
            setIslandState('error');
            setStatusMessage('Please enter a valid positive number for the amount.');
            return;
          }
          draft.amount = num;
        } else {
          draft[followup.missingField] = rawText.trim();
        }

        const validated = NexusActionSchema.safeParse(draft);
        if (validated.success) {
          const exec = await executeNexusAction({
            action: validated.data,
            userId: user.id,
            navigate,
          });
          setFollowup(null);
          setInput('');
          setIslandState('confirm');
          setStatusMessage(exec.message);
          setLastUndo(() => exec.undo || null);
          speakReadback(exec.message);
          toast.success(exec.message, {
            action: exec.undo
              ? { label: 'Undo', onClick: () => void exec.undo?.() }
              : undefined,
          });
          return;
        }
      }

      const parsed = await parseCommandWithAI({
        input: rawText,
        ollamaUrl: settings?.ollama_url,
        ollamaModel: settings?.ollama_model,
        contextHints: {
          accounts: accounts.filter((a) => !a.is_archived).map((a) => a.name),
          projects: projects.map((p) => p.name),
        },
      });

      if (parsed.status === 'needs_followup') {
        setFollowup(parsed);
        setInput('');
        setIslandState('idle');
        setStatusMessage(parsed.followupPrompt || 'Please provide the missing detail.');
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
        setInput('');
        setIslandState('confirm');
        setStatusMessage(`${exec.message} (${parsed.engine})`);
        setLastUndo(() => exec.undo || null);
        speakReadback(exec.message);
        toast.success(exec.message, {
          action: exec.undo
            ? { label: 'Undo', onClick: () => void exec.undo?.() }
            : undefined,
        });
        return;
      }

      setIslandState('error');
      setStatusMessage('Try: "Spent 450 on Swiggy", "Received 15000 salary", "Add task Buy ESP32", or "Open Finance".');
    } catch (err) {
      setIslandState('error');
      setStatusMessage(err instanceof Error ? err.message : 'Command failed');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (islandState === 'listening') stopVoice();
    void runCommand(input);
  };

  return (
    <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-lg pointer-events-none flex justify-center">
      <motion.div
        layout
        transition={LIQUID_SPRING}
        className={cn(
          'pointer-events-auto nexus-glass overflow-hidden',
          expanded ? 'w-full rounded-3xl p-4' : 'px-3.5 py-1.5 rounded-full'
        )}
      >
        {!expanded ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                setTimeout(() => inputRef.current?.focus(), 60);
              }}
              className="flex items-center gap-2 text-xs font-medium text-[var(--nx-text)] hover:text-[#C084FC] transition-colors cursor-pointer px-1"
              aria-label="Open AI Island"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#A855F7] to-[#8B5CF6] text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span>AI Island</span>
              <kbd className="hidden sm:inline rounded border border-[#292932] px-1.5 py-0.5 text-[10px] text-[#92929D]">
                Ctrl+Space
              </kbd>
            </button>
            <div className="h-4 w-px bg-[#292932]" />
            <button
              type="button"
              onClick={startVoice}
              className="rounded-full p-1.5 text-[#92929D] hover:bg-[#A855F7]/15 hover:text-[#A855F7] transition-colors cursor-pointer"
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
              className="space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#C084FC]">
                  <Sparkles className="h-3.5 w-3.5 text-[#A855F7]" />
                  <span>NEXUS AI Island</span>
                  <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase text-[#92929D]">
                    {islandState}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="rounded-lg p-1 text-[#92929D] hover:text-[var(--nx-text)] cursor-pointer"
                    title={muted ? 'Unmute voice readback' : 'Mute voice readback'}
                    aria-label="Toggle voice readback"
                  >
                    {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-[#A855F7]" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopVoice();
                      setExpanded(false);
                      setFollowup(null);
                      setIslandState('idle');
                    }}
                    className="rounded-lg p-1 text-[#92929D] hover:text-[var(--nx-text)] cursor-pointer"
                    aria-label="Close AI Island"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {statusMessage && (
                <div
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs border',
                    islandState === 'confirm'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                      : islandState === 'error'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                        : 'bg-[#A855F7]/10 border-[#A855F7]/30 text-[#C084FC]'
                  )}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {islandState === 'confirm' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{statusMessage}</span>
                  </div>
                  {islandState === 'confirm' && lastUndo && (
                    <button
                      type="button"
                      onClick={() => {
                        void lastUndo().then(() => {
                          setStatusMessage('Action undone.');
                          setLastUndo(null);
                          setIslandState('idle');
                          toast.info('Action undone');
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 px-2 py-0.5 text-[10px] font-semibold hover:bg-emerald-500/20 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="h-3 w-3" /> Undo
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    followup?.followupPrompt ||
                    'Type or speak a command (e.g., "Spent 350 on Uber")...'
                  }
                  disabled={islandState === 'processing'}
                  className="h-9 flex-1 rounded-xl border border-[#292932] bg-[#09090B]/90 px-3 text-xs text-[#F5F5F5] placeholder:text-[#92929D] focus:outline-none focus:ring-2 focus:ring-[#A855F7]/60"
                />
                <button
                  type="button"
                  onClick={startVoice}
                  className={cn(
                    'h-9 w-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer',
                    islandState === 'listening'
                      ? 'border-rose-500/50 bg-rose-500/20 text-rose-400 animate-pulse'
                      : 'border-[#292932] bg-[#17171D] text-[#92929D] hover:text-[#A855F7]'
                  )}
                  title={islandState === 'listening' ? 'Stop listening' : 'Speak command'}
                  aria-label="Toggle voice input"
                >
                  {islandState === 'listening' ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <button
                  type="submit"
                  disabled={islandState === 'processing' || !input.trim()}
                  className="h-9 px-3 rounded-xl bg-[#A855F7] hover:bg-[#9333EA] text-white text-xs font-medium disabled:opacity-50 cursor-pointer flex items-center gap-1"
                  aria-label="Run AI command"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>

              {!followup && (
                <div className="flex flex-wrap gap-1.5">
                  {['Spent 450 on Swiggy', 'Received 15000 salary', 'Add task Review PCB', 'Open Finance'].map(
                    (sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => void runCommand(sample)}
                        className="rounded-full border border-[#292932] bg-[#17171D]/80 px-2.5 py-0.5 text-[10px] text-[#92929D] hover:border-[#A855F7]/60 hover:text-[#F5F5F5] cursor-pointer"
                      >
                        {sample}
                      </button>
                    )
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </motion.div>
    </div>
  );
}
