import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Brain,
  Plus,
  Pin,
  Archive,
  Search,
  Trash2,
  Paperclip,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lightbulb,
  Link2,
} from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { deleteRecord, logActivity, upsertRecord } from '@/lib/sync';
import { getAttachmentPreviewUrl, removeAttachment, uploadAttachment } from '@/lib/storage';
import { formatBytes, formatDate, generateId, nowISO } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import type { Attachment, Memory, MemoryType } from '@/types/nexus';
import { toast } from 'sonner';

const MEMORY_TYPES: MemoryType[] = ['note', 'idea', 'link', 'image', 'pdf', 'document'];

export function MemoryVaultPage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const memories = useLiveQuery(() => db.memories.where('user_id').equals(userId).toArray(), [userId]) || [];
  const attachments = useLiveQuery(() => db.attachments.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Memory | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [memoryType, setMemoryType] = useState<MemoryType>('note');
  const [category, setCategory] = useState('General');
  const [tagsInput, setTagsInput] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const [selectedMemory, setSelectedMemory] = useState<Memory | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setMemoryType('note');
    setCategory('General');
    setTagsInput('');
    setSourceUrl('');
    setPendingFiles([]);
    setUploadProgress(0);
    setModalOpen(true);
  };

  const openEdit = (m: Memory) => {
    setEditing(m);
    setTitle(m.title);
    setContent(m.content);
    setMemoryType(m.memory_type);
    setCategory(m.category);
    setTagsInput(m.tags.join(', '));
    setSourceUrl(m.source_url || '');
    setPendingFiles([]);
    setUploadProgress(0);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;

    const now = nowISO();
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const record: Memory = editing
      ? {
          ...editing,
          title: title.trim(),
          content,
          memory_type: memoryType,
          category: category.trim() || 'General',
          tags,
          source_url: sourceUrl.trim() || null,
          updated_at: now,
        }
      : {
          id: generateId(),
          user_id: user.id,
          title: title.trim(),
          content,
          memory_type: memoryType,
          category: category.trim() || 'General',
          tags,
          source_url: sourceUrl.trim() || null,
          is_pinned: false,
          is_archived: false,
          metadata: {},
          created_at: now,
          updated_at: now,
        };

    await upsertRecord('memories', record);

    for (const file of pendingFiles) {
      await uploadAttachment({
        file,
        userId: user.id,
        bucket: 'memory-attachments',
        entityType: 'memory',
        entityId: record.id,
        onProgress: setUploadProgress,
      });
    }

    await logActivity(user.id, 'memories', editing ? 'update' : 'create', `${editing ? 'Updated' : 'Saved'} memory "${record.title}"`, 'memory', record.id);
    toast.success(editing ? 'Memory updated' : 'Memory saved to vault');
    setModalOpen(false);
  };

  const togglePin = async (m: Memory) => {
    await upsertRecord('memories', { ...m, is_pinned: !m.is_pinned });
  };

  const toggleArchive = async (m: Memory) => {
    await upsertRecord('memories', { ...m, is_archived: !m.is_archived });
    toast.success(m.is_archived ? 'Restored from archive' : 'Archived memory');
  };

  const handleDelete = async (m: Memory) => {
    const linked = attachments.filter((a) => a.entity_id === m.id);
    for (const a of linked) {
      await removeAttachment(a);
    }
    await deleteRecord('memories', m.id, userId);
    if (selectedMemory?.id === m.id) setSelectedMemory(null);
    toast.success('Memory deleted');
  };

  const handleOpenAttachment = async (att: Attachment) => {
    const url = await getAttachmentPreviewUrl(att);
    if (!url) {
      toast.error('Attachment preview unavailable offline.');
      return;
    }
    setPreviewUrl(url);
  };

  const filtered = memories
    .filter((m) => m.is_archived === showArchived)
    .filter((m) => filterType === 'all' || m.memory_type === filterType)
    .filter((m) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return `${m.title} ${m.content} ${m.category} ${m.tags.join(' ')}`.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      return b.updated_at.localeCompare(a.updated_at);
    });

  const relatedFor = (mem: Memory) =>
    memories
      .filter((other) => other.id !== mem.id && !other.is_archived)
      .filter((other) => other.tags.some((t) => mem.tags.includes(t)) || other.category === mem.category)
      .slice(0, 4);

  const iconForType = (t: MemoryType) => {
    switch (t) {
      case 'idea':
        return <Lightbulb className="h-4 w-4 text-amber-400" />;
      case 'link':
        return <Link2 className="h-4 w-4 text-sky-400" />;
      case 'image':
        return <ImageIcon className="h-4 w-4 text-pink-400" />;
      default:
        return <FileText className="h-4 w-4 text-[#A855F7]" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--nx-text-muted)]" />
            <Input
              placeholder="Full-text search notes, ideas, tags..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select className="w-36" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
            <option value="all">All Types</option>
            {MEMORY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.toUpperCase()}
              </option>
            ))}
          </Select>
          <Button
            variant={showArchived ? 'secondary' : 'outline'}
            size="md"
            onClick={() => setShowArchived((s) => !s)}
          >
            <Archive className="h-4 w-4" />
            <span className="hidden sm:inline">{showArchived ? 'Archived' : 'Archive'}</span>
          </Button>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> New Memory
        </Button>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Brain className="h-6 w-6" />}
          title="No memories found"
          description="Store notes, ideas, links, PDFs, and documents in your personal second brain."
          action={
            <Button onClick={openCreate} size="sm">
              <Plus className="h-4 w-4" /> Create First Memory
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((m) => {
            const memAttachments = attachments.filter((a) => a.entity_id === m.id);
            return (
              <Card
                key={m.id}
                className="flex flex-col justify-between gap-3 hover:border-[#A855F7]/50 cursor-pointer"
                onClick={() => setSelectedMemory(m)}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {iconForType(m.memory_type)}
                      <h3 className="truncate text-sm font-semibold">{m.title}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => void togglePin(m)}
                        className={`rounded-lg p-1 cursor-pointer ${
                          m.is_pinned ? 'text-[#A855F7]' : 'text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]'
                        }`}
                        title="Pin"
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => void toggleArchive(m)}
                        className="rounded-lg p-1 text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] cursor-pointer"
                        title="Archive"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => void handleDelete(m)}
                        className="rounded-lg p-1 text-[var(--nx-text-muted)] hover:text-red-400 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="line-clamp-3 text-xs text-[var(--nx-text-muted)] whitespace-pre-wrap">
                    {m.content || 'No content'}
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--nx-border)]/60">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="accent">{m.category}</Badge>
                    {m.tags.slice(0, 3).map((tag) => (
                      <Badge key={tag}>#{tag}</Badge>
                    ))}
                    {memAttachments.length > 0 && (
                      <Badge>
                        <Paperclip className="h-3 w-3" /> {memAttachments.length}
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--nx-text-muted)]">
                    Updated {formatDate(m.updated_at)}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(selectedMemory)}
        onClose={() => {
          setSelectedMemory(null);
          setPreviewUrl(null);
        }}
        title={selectedMemory?.title || ''}
        maxWidth="max-w-2xl"
      >
        {selectedMemory && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">{selectedMemory.memory_type.toUpperCase()}</Badge>
              <Badge>{selectedMemory.category}</Badge>
              {selectedMemory.tags.map((t) => (
                <Badge key={t}>#{t}</Badge>
              ))}
            </div>

            {selectedMemory.source_url && (
              <a
                href={selectedMemory.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-[#A855F7] hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" /> {selectedMemory.source_url}
              </a>
            )}

            <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-4 text-sm whitespace-pre-wrap">
              {selectedMemory.content}
            </div>

            {/* Attachments */}
            {attachments.filter((a) => a.entity_id === selectedMemory.id).length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--nx-text-muted)]">Attachments</div>
                {attachments
                  .filter((a) => a.entity_id === selectedMemory.id)
                  .map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 py-2 text-xs"
                    >
                      <span className="truncate">
                        {att.file_name} ({formatBytes(att.file_size)})
                      </span>
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="secondary" onClick={() => void handleOpenAttachment(att)}>
                          Preview
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void removeAttachment(att)}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {previewUrl && (
              <div className="rounded-xl border border-[var(--nx-border)] p-2 bg-[var(--nx-bg)]">
                {previewUrl.startsWith('data:image') || /\.(png|jpe?g|webp|gif)/i.test(previewUrl) ? (
                  <img src={previewUrl} alt="Attachment preview" className="max-h-72 mx-auto rounded-lg" />
                ) : (
                  <a href={previewUrl} target="_blank" rel="noreferrer" className="text-xs text-[#A855F7] underline">
                    Open Attachment in New Tab
                  </a>
                )}
              </div>
            )}

            {/* Related Memories */}
            {relatedFor(selectedMemory).length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--nx-border)]">
                <div className="text-xs font-semibold text-[var(--nx-text-muted)]">Related Memories</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {relatedFor(selectedMemory).map((rel) => (
                    <button
                      key={rel.id}
                      onClick={() => setSelectedMemory(rel)}
                      className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 py-2 text-left text-xs hover:border-[#A855F7]/50 cursor-pointer"
                    >
                      <div className="font-medium truncate">{rel.title}</div>
                      <div className="text-[10px] text-[var(--nx-text-muted)]">{rel.category}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  const m = selectedMemory;
                  setSelectedMemory(null);
                  openEdit(m);
                }}
              >
                Edit Memory
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Memory' : 'New Memory'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs text-[var(--nx-text-muted)]">Title</label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ESP32 Pinout Notes" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[var(--nx-text-muted)]">Type</label>
              <Select value={memoryType} onChange={(e) => setMemoryType(e.target.value as MemoryType)}>
                {MEMORY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.toUpperCase()}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[var(--nx-text-muted)]">Category</label>
              <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Engineering" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-[var(--nx-text-muted)]">Content</label>
            <Textarea
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your note, idea, or summary..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[var(--nx-text-muted)]">Tags (comma-separated)</label>
              <Input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="esp32, iot, reference" />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[var(--nx-text-muted)]">Source URL (optional)</label>
              <Input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-[var(--nx-text-muted)]">Attach Files (Images, PDFs, Docs)</label>
            <Input
              type="file"
              multiple
              onChange={(e) => setPendingFiles(Array.from(e.target.files || []))}
            />
            {uploadProgress > 0 && uploadProgress < 100 && (
              <div className="text-xs text-[#A855F7]">Uploading: {uploadProgress}%</div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Memory</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
