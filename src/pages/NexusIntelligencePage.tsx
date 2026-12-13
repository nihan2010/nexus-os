import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Sparkles,
  Plus,
  Trash2,
  Send,
  Copy,
  Search,
  Bot,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { deleteRecord, upsertRecord } from '@/lib/sync';
import {
  checkOllamaStatus,
  generateRuleBasedResponse,
  queryOllamaChat,
  retrievePersonalContext,
  type OllamaStatus,
} from '@/lib/ai';
import { generateGeminiText, getGeminiConfig } from '@/services/gemini/client';
import { generateId, nowISO } from '@/lib/utils';
import { Badge, Button, Card, Input } from '@/components/ui/Primitives';
import type { AIConversation, AIMessage } from '@/types/nexus';
import { toast } from 'sonner';

export function NexusIntelligencePage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const settings = useLiveQuery(() => db.settings.where('user_id').equals(userId).first(), [userId]);
  const conversations =
    useLiveQuery(() => db.ai_conversations.where('user_id').equals(userId).toArray(), [userId]) || [];
  const allMessages =
    useLiveQuery(() => db.ai_messages.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [searchConv, setSearchConv] = useState('');
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus>({ connected: false, models: [] });
  const [useContext, setUseContext] = useState(false);

  const ollamaUrl = settings?.ollama_url || 'http://localhost:11434';
  const activeModel = settings?.ollama_model || 'llama3.2';

  const refreshOllama = async () => {
    const status = await checkOllamaStatus(ollamaUrl);
    setOllamaStatus(status);
  };

  useEffect(() => {
    void refreshOllama();
  }, [ollamaUrl]);

  useEffect(() => {
    if (settings) {
      setUseContext(settings.ai_context_consent);
    }
  }, [settings]);

  const sortedConvs = conversations
    .filter((c) => !searchConv || c.title.toLowerCase().includes(searchConv.toLowerCase()))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  const activeConv = sortedConvs.find((c) => c.id === activeConvId) || sortedConvs[0] || null;
  const messages = activeConv
    ? allMessages
        .filter((m) => m.conversation_id === activeConv.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
    : [];

  const createConversation = async () => {
    if (!user) return null;
    const now = nowISO();
    const conv: AIConversation = {
      id: generateId(),
      user_id: user.id,
      title: 'New Conversation',
      model: activeModel,
      use_personal_context: useContext,
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('ai_conversations', conv);
    setActiveConvId(conv.id);
    return conv;
  };

  const renameConversation = async (conv: AIConversation) => {
    const nextTitle = window.prompt('Rename conversation:', conv.title);
    if (nextTitle && nextTitle.trim()) {
      await upsertRecord('ai_conversations', { ...conv, title: nextTitle.trim() });
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !prompt.trim() || sending) return;

    const text = prompt.trim();
    setPrompt('');
    setSending(true);

    try {
      const conv = activeConv ?? (await createConversation());
      if (!conv) return;

      if (conv.title === 'New Conversation') {
        await upsertRecord('ai_conversations', { ...conv, title: text.slice(0, 42) });
      }

      const now = nowISO();
      const userMsg: AIMessage = {
        id: generateId(),
        user_id: user.id,
        conversation_id: conv.id,
        role: 'user',
        content: text,
        sources: [],
        engine: ollamaStatus.connected ? 'ollama' : 'rule-based',
        created_at: now,
        updated_at: now,
      };
      await upsertRecord('ai_messages', userMsg);

      let replyContent = '';
      let sources: AIMessage['sources'] = [];
      let engine: 'ollama' | 'rule-based' = 'rule-based';

      const geminiCfg = getGeminiConfig();

      if (ollamaStatus.connected) {
        try {
          const history = messages.slice(-8).map((m) => ({
            role: m.role,
            content: m.content,
          }));
          let systemPrompt =
            'You are NEXUS Intelligence, a concise, accurate personal operating system assistant.';
          if (useContext) {
            const ctx = await retrievePersonalContext(user.id, text);
            sources = ctx.sources;
            if (ctx.contextText) {
              systemPrompt += `\n\nUser Personal Context (retrieved with consent):\n${ctx.contextText}`;
            }
          }
          replyContent = await queryOllamaChat({
            baseUrl: ollamaUrl,
            model: ollamaStatus.models.includes(activeModel) ? activeModel : ollamaStatus.models[0] || activeModel,
            messages: [{ role: 'system', content: systemPrompt }, ...history, { role: 'user', content: text }],
          });
          engine = 'ollama';
        } catch {
          const fallback = await generateRuleBasedResponse(user.id, text, useContext);
          replyContent = fallback.content;
          sources = fallback.sources;
          engine = 'rule-based';
        }
      } else if (geminiCfg.apiKey) {
        let systemPrompt =
          'You are NEXUS Intelligence, a concise, accurate personal operating system assistant. Format replies cleanly in Markdown.';
        if (useContext) {
          const ctx = await retrievePersonalContext(user.id, text);
          sources = ctx.sources;
          if (ctx.contextText) {
            systemPrompt += `\n\nUser Personal Context (retrieved with consent):\n${ctx.contextText}`;
          }
        }
        const gemRes = await generateGeminiText({
          prompt: text,
          systemInstruction: systemPrompt,
        });
        if (gemRes.ok && gemRes.data) {
          replyContent = gemRes.data;
          engine = 'rule-based'; // stored under allowed DB engine enum; badge/copy still works
        } else {
          const fallback = await generateRuleBasedResponse(user.id, text, useContext);
          replyContent = `${gemRes.error ? `> _${gemRes.error}_\n\n` : ''}${fallback.content}`;
          sources = fallback.sources;
        }
      } else {
        const fallback = await generateRuleBasedResponse(user.id, text, useContext);
        replyContent = fallback.content;
        sources = fallback.sources;
        engine = 'rule-based';
      }

      const aiNow = nowISO();
      await upsertRecord('ai_messages', {
        id: generateId(),
        user_id: user.id,
        conversation_id: conv.id,
        role: 'assistant',
        content: replyContent,
        sources,
        engine,
        created_at: aiNow,
        updated_at: aiNow,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-8.5rem)] min-h-[520px]">
      {/* Sidebar History */}
      <Card className="lg:col-span-3 flex flex-col gap-3 p-4 overflow-hidden">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text-muted)]">
            Conversations
          </span>
          <Button size="sm" onClick={() => void createConversation()}>
            <Plus className="h-3.5 w-3.5" /> New
          </Button>
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--nx-text-muted)]" />
          <Input
            placeholder="Search chats..."
            className="pl-8 h-8 text-xs"
            value={searchConv}
            onChange={(e) => setSearchConv(e.target.value)}
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 nexus-scrollbar">
          {sortedConvs.map((c) => (
            <div
              key={c.id}
              onClick={() => setActiveConvId(c.id)}
              onDoubleClick={() => void renameConversation(c)}
              className={`group flex items-center justify-between rounded-xl px-3 py-2 text-xs cursor-pointer transition-colors ${
                activeConv?.id === c.id
                  ? 'bg-[#A855F7]/15 text-[#C084FC] border border-[#A855F7]/30'
                  : 'hover:bg-[var(--nx-border)]/40 text-[var(--nx-text)]'
              }`}
            >
              <span className="truncate">{c.title}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void deleteRecord('ai_conversations', c.id, userId);
                }}
                className="opacity-0 group-hover:opacity-100 text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      {/* Main Chat Panel */}
      <Card className="lg:col-span-9 flex flex-col p-0 overflow-hidden">
        {/* Status Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nx-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[#A855F7]" />
            <span className="text-sm font-semibold">NEXUS Intelligence</span>
            {ollamaStatus.connected ? (
              <Badge variant="success">Ollama Connected ({activeModel})</Badge>
            ) : (
              <Badge variant="warning">Ollama Offline • Rule-Based Mode</Badge>
            )}
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-[var(--nx-text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={useContext}
                onChange={(e) => setUseContext(e.target.checked)}
                className="accent-[#A855F7]"
              />
              Personal Context Consent
            </label>
            <Button size="icon" variant="ghost" onClick={() => void refreshOllama()} title="Check Ollama">
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 nexus-scrollbar">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-2 max-w-md mx-auto">
              <Sparkles className="h-8 w-8 text-[#A855F7]" />
              <h3 className="text-sm font-semibold">Ask NEXUS Intelligence</h3>
              <p className="text-xs text-[var(--nx-text-muted)]">
                Connect local Ollama for private LLM reasoning, or enable Personal Context Consent to query your tasks, finances, and projects using deterministic rule-based intelligence.
              </p>
              {!ollamaStatus.connected && (
                <div className="flex items-center gap-1.5 text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-1.5">
                  <ShieldAlert className="h-3.5 w-3.5" /> Ollama not detected at {ollamaUrl}
                </div>
              )}
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                    m.role === 'user'
                      ? 'bg-[#A855F7] text-white'
                      : 'border border-[var(--nx-border)] bg-[var(--nx-bg)] text-[var(--nx-text)]'
                  }`}
                >
                  <div className="prose prose-invert prose-sm max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  </div>
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-[var(--nx-border)] flex flex-wrap gap-1.5">
                      {m.sources.map((s) => (
                        <Badge key={`${s.entity_type}-${s.entity_id}`} variant="accent">
                          {s.entity_type}: {s.title}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                {m.role === 'assistant' && (
                  <button
                    onClick={() => {
                      void navigator.clipboard.writeText(m.content);
                      toast.success('Response copied');
                    }}
                    className="mt-1 flex items-center gap-1 text-[10px] text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
                  >
                    <Copy className="h-3 w-3" /> Copy ({m.engine})
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* Input */}
        <form onSubmit={handleSend} className="border-t border-[var(--nx-border)] p-3 flex gap-2">
          <Input
            placeholder="Ask about your tasks, spending, projects, or anything..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={sending}
          />
          <Button type="submit" disabled={sending || !prompt.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </Card>
    </div>
  );
}
